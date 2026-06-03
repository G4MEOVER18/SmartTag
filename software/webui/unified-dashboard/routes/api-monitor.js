// ============================================================
// SmartTag Prototyp — API: Monitor
// ============================================================
'use strict';

const express = require('express');
const db      = require('../db/schema');
const mqttSvc = require('../services/mqtt-service');
const wsSvc   = require('../services/ws-service');
const router  = express.Router();

router.get('/messages', (req, res) => {
  const limit    = Math.min(parseInt(req.query.limit) || 100, 1000);
  const deviceId = req.query.device || null;
  const suffix   = req.query.suffix || null;

  let sql    = `SELECT id, ts, device_id, topic, suffix, payload FROM messages`;
  let where  = [];
  let params = [];

  if (deviceId) { where.push('device_id=?'); params.push(deviceId); }
  if (suffix)   { where.push('suffix=?');    params.push(suffix); }
  if (where.length) sql += ` WHERE ${where.join(' AND ')}`;
  sql += ` ORDER BY ts DESC LIMIT ?`;
  params.push(limit);

  res.json(db.all(sql, params));
});

router.get('/events', (req, res) => {
  const limit    = Math.min(parseInt(req.query.limit) || 50, 500);
  const deviceId = req.query.device || null;
  const rows = deviceId
    ? db.all(`SELECT * FROM events WHERE device_id=? ORDER BY ts DESC LIMIT ?`, [deviceId, limit])
    : db.all(`SELECT * FROM events ORDER BY ts DESC LIMIT ?`, [limit]);
  res.json(rows);
});

router.get('/stats', (req, res) => {
  const msgCount = db.getOne('SELECT COUNT(*) as n FROM messages').n;
  const devCount = db.getOne('SELECT COUNT(*) as n FROM device_state').n;
  const evtCount = db.getOne('SELECT COUNT(*) as n FROM events').n;
  const cmdCount = db.getOne('SELECT COUNT(*) as n FROM commands').n;

  res.json({
    mqtt_connected: mqttSvc.isConnected(),
    ws_clients:     wsSvc.clientCount(),
    messages_total: msgCount,
    devices_total:  devCount,
    events_total:   evtCount,
    commands_total: cmdCount,
    uptime_s:       Math.floor(process.uptime()),
    ts:             Date.now(),
  });
});

module.exports = router;
