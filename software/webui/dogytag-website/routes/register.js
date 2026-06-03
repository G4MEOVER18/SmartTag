'use strict';
const express = require('express');
const router = express.Router();
const QRCode = require('qrcode');
const { getDb, prepare } = require('../db/schema');
const { registerDevice } = require('../services/ttn');
const { generateDeviceId, generateAccessToken } = require('../services/deviceId');
const mailer = require('../services/mailer');

router.get('/', (req, res) => {
  res.render('register', { error: null, result: null });
});

router.post('/', async (req, res) => {
  const { dev_eui, app_key, dog_name, dog_breed, owner_email, owner_phone, whatsapp, privacy_level, language } = req.body;

  if (!dev_eui || !owner_email) {
    return res.render('register', { error: 'DevEUI und E-Mail sind Pflichtfelder.', result: null });
  }
  const cleanEui = dev_eui.trim().toUpperCase().replace(/[^A-F0-9]/g, '');
  if (cleanEui.length !== 16) {
    return res.render('register', { error: 'DevEUI muss 16 Hex-Zeichen haben (z.B. 1CDBD4FFFEA70334).', result: null });
  }

  await getDb(); // sicherstellen dass DB bereit ist
  const deviceId = generateDeviceId();
  const accessToken = generateAccessToken();
  const finderUrl = `${req.protocol}://${req.get('host')}/find/${deviceId}`;
  const ownerUrl = `${req.protocol}://${req.get('host')}/portal/${accessToken}`;

  try {
    let ttnDevId = null;
    if (app_key && app_key.trim().length >= 32) {
      const cleanKey = app_key.trim().toUpperCase().replace(/[^A-F0-9]/g, '');
      if (cleanKey.length === 32) {
        try {
          const r = await registerDevice({ deviceId, devEui: cleanEui, appKey: cleanKey, name: `DogyTag ${deviceId}` });
          ttnDevId = r.ttn_dev_id;
        } catch (e) { console.warn('[TTN] Registrierung fehlgeschlagen:', e.message); }
      }
    }

    prepare('INSERT INTO devices (device_id, ttn_dev_id, ttn_dev_eui, ttn_app_key, status, display_name) VALUES (?, ?, ?, ?, ?, ?)')
      .run(deviceId, ttnDevId, cleanEui, app_key || null, 'active', dog_name ? `${dog_name}'s Tag` : deviceId);

    prepare('INSERT INTO owners (device_id, access_token, privacy_level, dog_name, dog_breed, email, phone, whatsapp, language) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(deviceId, accessToken, privacy_level || 'P1', dog_name || null, dog_breed || null, owner_email, owner_phone || null, whatsapp || null, language || 'de');

    prepare('INSERT INTO finder_form_config (device_id) VALUES (?)').run(deviceId);

    const qrDataUrl = await QRCode.toDataURL(finderUrl, { width: 300, margin: 2, color: { dark: '#1a1a2e', light: '#ffffff' } });

    // Bestätigungs-E-Mail (fire-and-forget)
    mailer.sendRegistrationConfirmation(owner_email, dog_name, deviceId, finderUrl, ownerUrl);

    res.render('register', { error: null, result: { deviceId, finderUrl, ownerUrl, qrDataUrl, ttnDevId, devEui: cleanEui } });
  } catch (err) {
    console.error('[register] Fehler:', err);
    res.render('register', { error: 'Interner Fehler: ' + err.message, result: null });
  }
});

module.exports = router;
