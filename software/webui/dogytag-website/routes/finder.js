'use strict';
const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { getDb, prepare } = require('../db/schema');
const rateLimit = require('express-rate-limit');
const mailer = require('../services/mailer');

const submitLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 5 });

router.get('/:deviceId', async (req, res) => {
  await getDb();
  const { deviceId } = req.params;
  const device = prepare('SELECT * FROM devices WHERE device_id = ?').get(deviceId);
  if (!device || device.status === 'disabled') {
    return res.status(404).render('404', { message: 'Dieses Tag ist nicht registriert.' });
  }
  const owner = prepare('SELECT * FROM owners WHERE device_id = ?').get(deviceId);
  const formCfg = prepare('SELECT * FROM finder_form_config WHERE device_id = ?').get(deviceId);
  const lastLoc = prepare('SELECT * FROM device_locations WHERE device_id = ? ORDER BY ts DESC LIMIT 1').get(deviceId);

  const privacy = owner?.privacy_level || 'P1';
  let contact = {};
  if (privacy === 'P2') {
    contact = { phone: owner?.phone, whatsapp: owner?.whatsapp, email: owner?.email, display_name: owner?.display_name };
  } else if (privacy === 'P1') {
    contact = { has_phone: !!owner?.phone, has_whatsapp: !!owner?.whatsapp, has_email: !!owner?.email,
                phone: owner?.phone, whatsapp: owner?.whatsapp, email: owner?.email };
  }

  res.render('finder', {
    device, owner, contact, privacy,
    formCfg: formCfg || { enable_location: 1, enable_message: 1, enable_photo: 0, captcha_on_submit: 1 },
    lastLoc,
    lang: req.query.lang || (owner?.language?.split(',')[0]) || 'de'
  });
});

router.post('/:deviceId/contact', submitLimiter, async (req, res) => {
  await getDb();
  const { deviceId } = req.params;
  const { message, lat, lon } = req.body;
  const device = prepare('SELECT * FROM devices WHERE device_id = ?').get(deviceId);
  if (!device) return res.status(404).json({ error: 'Not found' });

  // IP-Salt wird über Umgebungsvariable IP_SALT konfiguriert
  const ipHash = crypto.createHash('sha256')
    .update(req.ip + (process.env.IP_SALT || '')).digest('hex').slice(0, 16);
  const region = req.get('CF-IPCountry') || req.get('X-Country') || null;

  prepare('INSERT INTO finder_events (device_id, finder_ip_hash, finder_region, message, lat, lon) VALUES (?, ?, ?, ?, ?, ?)')
    .run(deviceId, ipHash, region, message || null, lat ? parseFloat(lat) : null, lon ? parseFloat(lon) : null);

  console.log(`[finder] Event ${deviceId}: msg="${message}" lat=${lat} lon=${lon}`);

  // E-Mail-Benachrichtigung (fire-and-forget)
  const owner = prepare('SELECT email, dog_name FROM owners WHERE device_id = ?').get(deviceId);
  if (owner?.email) {
    mailer.sendFinderAlert(owner.email, deviceId, owner.dog_name, message, lat, lon);
  }

  res.json({ ok: true, message: 'Nachricht an Besitzer übermittelt.' });
});

module.exports = router;
