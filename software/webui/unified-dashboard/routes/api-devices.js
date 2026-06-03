// ============================================================
// SmartTag Prototyp — API: Geräte & State
// ============================================================
'use strict';

const express = require('express');
const db      = require('../db/schema');
const router  = express.Router();

router.get('/', (req, res) => {
  res.json(db.all(`SELECT * FROM device_state ORDER BY last_seen DESC`));
});

router.get('/:id', (req, res) => {
  const row = db.getOne(`SELECT * FROM device_state WHERE device_id=?`, [req.params.id]);
  if (!row) return res.status(404).json({ error: 'Gerät nicht gefunden' });
  res.json(row);
});

router.get('/:id/history', (req, res) => {
  const limit  = Math.min(parseInt(req.query.limit) || 100, 1000);
  const suffix = req.query.suffix || null;
  const rows   = suffix
    ? db.all(`SELECT * FROM messages WHERE device_id=? AND suffix=? ORDER BY ts DESC LIMIT ?`,
             [req.params.id, suffix, limit])
    : db.all(`SELECT * FROM messages WHERE device_id=? ORDER BY ts DESC LIMIT ?`,
             [req.params.id, limit]);
  res.json(rows);
});

router.get('/:id/track', (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 500, 5000);
  const rows  = db.all(
    `SELECT ts, payload FROM messages WHERE device_id=? AND suffix='gps' ORDER BY ts DESC LIMIT ?`,
    [req.params.id, limit]
  );
  const points = rows
    .map(r => { try { return { ...JSON.parse(r.payload), ts: r.ts }; } catch { return null; } })
    .filter(p => p && p.fix && p.lat && p.lon)
    .map(p => ({ lat: p.lat, lon: p.lon, ts: p.ts }));
  res.json(points);
});

router.get('/:id/events', (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 50, 500);
  res.json(db.all(
    `SELECT * FROM events WHERE device_id=? ORDER BY ts DESC LIMIT ?`,
    [req.params.id, limit]
  ));
});

router.delete('/:id', (req, res) => {
  const id = req.params.id;
  const exists = db.getOne(`SELECT device_id FROM device_state WHERE device_id=?`, [id]);
  if (!exists) return res.status(404).json({ error: 'Gerät nicht gefunden' });
  db.run(`DELETE FROM device_state WHERE device_id=?`, [id]);
  db.run(`DELETE FROM messages WHERE device_id=?`, [id]);
  db.run(`DELETE FROM events WHERE device_id=?`, [id]);
  db.run(`DELETE FROM commands WHERE device_id=?`, [id]);
  res.json({ ok: true, deleted: id });
});

module.exports = router;
