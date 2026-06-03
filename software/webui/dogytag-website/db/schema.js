'use strict';
const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, 'dogytag.db');
let db = null;
let saveTimer = null;

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const data = db.export();
    fs.writeFileSync(DB_PATH, Buffer.from(data));
  }, 500);
}

async function initDb() {
  if (db) return db;
  const SQL = await initSqlJs();
  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
  }
  db.run('PRAGMA foreign_keys = ON;');
  db.run(`
    CREATE TABLE IF NOT EXISTS devices (
      device_id     TEXT PRIMARY KEY,
      ttn_dev_id    TEXT,
      ttn_dev_eui   TEXT,
      ttn_app_key   TEXT,
      created_at    TEXT NOT NULL DEFAULT (datetime('now')),
      status        TEXT NOT NULL DEFAULT 'pending',
      display_name  TEXT,
      notes         TEXT
    );
    CREATE TABLE IF NOT EXISTS owners (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id       TEXT NOT NULL,
      access_token    TEXT NOT NULL UNIQUE,
      privacy_level   TEXT NOT NULL DEFAULT 'P1',
      dog_name        TEXT,
      dog_breed       TEXT,
      dog_photo_url   TEXT,
      display_name    TEXT,
      phone           TEXT,
      email           TEXT NOT NULL,
      whatsapp        TEXT,
      alternate_contact TEXT,
      language        TEXT NOT NULL DEFAULT 'de',
      message_relay   INTEGER NOT NULL DEFAULT 1,
      reward_text     TEXT,
      created_at      TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS finder_form_config (
      device_id           TEXT PRIMARY KEY,
      enable_location     INTEGER NOT NULL DEFAULT 1,
      enable_message      INTEGER NOT NULL DEFAULT 1,
      enable_photo        INTEGER NOT NULL DEFAULT 0,
      captcha_on_submit   INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS finder_events (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id       TEXT NOT NULL,
      event_at        TEXT NOT NULL DEFAULT (datetime('now')),
      finder_ip_hash  TEXT,
      finder_region   TEXT,
      message         TEXT,
      lat             REAL,
      lon             REAL,
      photo_url       TEXT,
      notified_owner  INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS device_locations (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id TEXT NOT NULL,
      ts        TEXT NOT NULL DEFAULT (datetime('now')),
      lat       REAL NOT NULL,
      lon       REAL NOT NULL,
      accuracy  REAL,
      source    TEXT
    );
  `);
  scheduleSave();
  return db;
}

// Synchrone Helper-API (initialisiert beim ersten Aufruf)
// Alle Datenbankoperationen müssen async sein
const dbPromise = initDb();

async function getDb() {
  return dbPromise;
}

// Synchrone Wrapper für Express-Routes (sql.js ist eigentlich sync nach init)
function prepare(sql) {
  if (!db) throw new Error('DB not initialized — call await getDb() first');
  return {
    get: (...params) => {
      const stmt = db.prepare(sql);
      stmt.bind(params.flat());
      const row = stmt.step() ? stmt.getAsObject() : null;
      stmt.free();
      return row;
    },
    all: (...params) => {
      const results = [];
      const stmt = db.prepare(sql);
      stmt.bind(params.flat());
      while (stmt.step()) results.push(stmt.getAsObject());
      stmt.free();
      return results;
    },
    run: (...params) => {
      db.run(sql, params.flat());
      scheduleSave();
      return { changes: db.getRowsModified() };
    }
  };
}

module.exports = { getDb, prepare };
