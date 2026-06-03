// ============================================================
// SmartTag Prototyp — SQLite DB (sql.js, pure WASM)
// Kein nativer Build nötig — funktioniert auf allen Plattformen
// ============================================================
'use strict';

const fs   = require('fs');
const path = require('path');

const DB_PATH   = path.join(__dirname, 'dogytag.db');
const SAVE_INTERVAL_MS = 10000;  // alle 10s auf Disk schreiben

let SQL, db;

async function open() {
  const initSqlJs = require('sql.js');
  SQL = await initSqlJs();

  // Existierende DB von Disk laden, sonst neu erstellen
  if (fs.existsSync(DB_PATH)) {
    const buf = fs.readFileSync(DB_PATH);
    db = new SQL.Database(buf);
    console.log(`[DB] Geladen: ${DB_PATH}`);
  } else {
    db = new SQL.Database();
    console.log('[DB] Neue Datenbank erstellt');
  }

  migrate();

  // Periodisch auf Disk schreiben (WAL-Äquivalent für sql.js)
  setInterval(save, SAVE_INTERVAL_MS);
  process.on('exit', save);
  process.on('SIGINT', () => { save(); process.exit(0); });

  return db;
}

function save() {
  if (!db) return;
  try {
    const data = db.export();
    fs.writeFileSync(DB_PATH, data);
  } catch(e) {
    console.error('[DB] Speicherfehler:', e.message);
  }
}

function get() {
  if (!db) throw new Error('DB nicht initialisiert — await open() zuerst');
  return db;
}

// sql.js hat keine native Prepared-Statement-API wie better-sqlite3.
// Wir wrappen exec/run/get/all mit Bindings.

function run(sql, params = []) {
  db.run(sql, params);
}

function getOne(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    return row;
  }
  stmt.free();
  return null;
}

function all(sql, params = []) {
  const rows = [];
  const stmt = db.prepare(sql);
  stmt.bind(params);
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

function migrate() {
  db.run(`
    CREATE TABLE IF NOT EXISTS messages (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      ts          INTEGER NOT NULL DEFAULT (strftime('%s','now')),
      device_id   TEXT    NOT NULL,
      topic       TEXT    NOT NULL,
      suffix      TEXT    NOT NULL,
      payload     TEXT    NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_messages_device ON messages(device_id);
    CREATE INDEX IF NOT EXISTS idx_messages_ts     ON messages(ts);

    CREATE TABLE IF NOT EXISTS device_state (
      device_id     TEXT PRIMARY KEY,
      last_seen     INTEGER NOT NULL DEFAULT (strftime('%s','now')),
      online        INTEGER NOT NULL DEFAULT 0,
      lat           REAL,
      lon           REAL,
      alt_m         REAL,
      speed_kmh     REAL,
      sats          INTEGER,
      fix           INTEGER NOT NULL DEFAULT 0,
      gps_ts        INTEGER,
      fw_version    TEXT,
      uptime_s      INTEGER,
      heap_free     INTEGER,
      lora433_rssi  INTEGER,
      lora868_mode  TEXT,
      power_source  TEXT,
      wifi_rssi     INTEGER,
      raw_status    TEXT,
      raw_gps       TEXT,
      raw_433       TEXT,
      raw_868       TEXT,
      raw_power     TEXT,
      raw_wifi      TEXT,
      state         TEXT
    );

    CREATE TABLE IF NOT EXISTS events (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      ts          INTEGER NOT NULL DEFAULT (strftime('%s','now')),
      device_id   TEXT    NOT NULL,
      type        TEXT    NOT NULL,
      payload     TEXT
    );

    CREATE TABLE IF NOT EXISTS commands (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      ts          INTEGER NOT NULL DEFAULT (strftime('%s','now')),
      device_id   TEXT    NOT NULL,
      command     TEXT    NOT NULL,
      ack         INTEGER NOT NULL DEFAULT 0,
      ack_ts      INTEGER
    );
  `);
  // Migration: state-Spalte zu existierenden DBs hinzufügen
  try { db.run(`ALTER TABLE device_state ADD COLUMN state TEXT`); } catch (_) {}
  console.log('[DB] Schema OK');
}

module.exports = { open, get, save, run, getOne, all };
