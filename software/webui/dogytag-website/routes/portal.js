'use strict';
const express = require('express');
const router = express.Router();
const { getDb, prepare } = require('../db/schema');

async function requireToken(req, res, next) {
  await getDb();
  const owner = prepare('SELECT * FROM owners WHERE access_token = ?').get(req.params.token);
  if (!owner) return res.status(403).render('404', { message: 'Ungültiger oder abgelaufener Link.' });
  req.owner = owner;
  req.device = prepare('SELECT * FROM devices WHERE device_id = ?').get(owner.device_id);
  next();
}

router.get('/:token', requireToken, (req, res) => {
  const { owner, device } = req;
  const events = prepare('SELECT * FROM finder_events WHERE device_id = ? ORDER BY event_at DESC LIMIT 20').all(device.device_id);
  const locations = prepare('SELECT * FROM device_locations WHERE device_id = ? ORDER BY ts DESC LIMIT 50').all(device.device_id);
  const formCfg = prepare('SELECT * FROM finder_form_config WHERE device_id = ?').get(device.device_id);
  res.render('portal', { owner, device, events, locations, formCfg });
});

router.post('/:token/update', requireToken, (req, res) => {
  const { owner } = req;
  const { dog_name, dog_breed, phone, whatsapp, email, privacy_level, message_relay, reward_text, display_name } = req.body;
  prepare(`UPDATE owners SET dog_name=?, dog_breed=?, phone=?, whatsapp=?, email=?, privacy_level=?, message_relay=?, reward_text=?, display_name=?, updated_at=datetime('now') WHERE id=?`)
    .run(dog_name || null, dog_breed || null, phone || null, whatsapp || null,
         email, privacy_level || 'P1', message_relay ? 1 : 0, reward_text || null, display_name || null, owner.id);
  res.redirect(`/portal/${req.params.token}?saved=1`);
});

router.post('/:token/mode', requireToken, (req, res) => {
  const { device } = req;
  const { mode } = req.body;
  const allowed = ['NORMAL', 'LOST_MODE', 'RECOVERY'];
  if (!allowed.includes(mode)) return res.status(400).json({ error: 'Ungültiger Modus' });
  const statusMap = { NORMAL: 'active', LOST_MODE: 'lost', RECOVERY: 'active' };
  prepare('UPDATE devices SET status=? WHERE device_id=?').run(statusMap[mode], device.device_id);
  console.log(`[portal] Mode ${device.device_id} → ${mode}`);
  res.json({ ok: true, mode });
});

router.get('/:token/qr', requireToken, async (req, res) => {
  const QRCode = require('qrcode');
  const { device } = req;
  const finderUrl = `${req.protocol}://${req.get('host')}/find/${device.device_id}`;
  const png = await QRCode.toBuffer(finderUrl, { width: 400, margin: 2 });
  res.set('Content-Type', 'image/png');
  res.send(png);
});

module.exports = router;
