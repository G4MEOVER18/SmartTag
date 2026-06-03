'use strict';
const express = require('express');
const router = express.Router();
const { getDb, prepare } = require('../db/schema');
const { registerDevice } = require('../services/ttn');

// Admin-Passwort über Umgebungsvariable ADMIN_PASS setzen (kein Default-Wert aus Sicherheitsgründen)
const ADMIN_PASS = process.env.ADMIN_PASS || '';

// ── Session-Auth Middleware ──────────────────────────────────────────────────
function requireAdmin(req, res, next) {
  if (req.session && req.session.adminLoggedIn) return next();
  res.redirect('/admin/login');
}

// ── Login GET ────────────────────────────────────────────────────────────────
router.get('/login', (req, res) => {
  if (req.session && req.session.adminLoggedIn) return res.redirect('/admin');
  res.render('admin-login', { error: null });
});

// ── Login POST ───────────────────────────────────────────────────────────────
router.post('/login', (req, res) => {
  const { password } = req.body;
  if (ADMIN_PASS && password === ADMIN_PASS) {
    req.session.adminLoggedIn = true;
    return res.redirect('/admin');
  }
  res.render('admin-login', { error: 'Falsches Passwort.' });
});

// ── Logout ───────────────────────────────────────────────────────────────────
router.get('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/admin/login'));
});

// ── Alle weiteren Routen benötigen Login ─────────────────────────────────────
router.use(requireAdmin);

router.get('/', async (req, res) => {
  await getDb();
  const devices = prepare(`
    SELECT d.*, o.dog_name, o.email, o.privacy_level,
           (SELECT COUNT(*) FROM finder_events fe WHERE fe.device_id = d.device_id) AS finder_hits
    FROM devices d LEFT JOIN owners o ON o.device_id = d.device_id
    ORDER BY d.created_at DESC
  `).all();
  const stats = {
    total: devices.length,
    active: devices.filter(d => d.status === 'active').length,
    lost: devices.filter(d => d.status === 'lost').length
  };
  res.render('admin', { devices, stats });
});

router.get('/api/devices', async (req, res) => {
  await getDb();
  res.json(prepare('SELECT * FROM devices ORDER BY created_at DESC').all());
});

router.post('/api/ttn/register', express.json(), async (req, res) => {
  const { deviceId, devEui, appKey } = req.body;
  try {
    const result = await registerDevice({ deviceId, devEui, appKey, name: `DogyTag ${deviceId}` });
    prepare('UPDATE devices SET ttn_dev_id=? WHERE device_id=?').run(result.ttn_dev_id, deviceId);
    res.json({ ok: true, ttn_dev_id: result.ttn_dev_id });
  } catch (err) { res.status(500).json({ ok: false, error: err.message }); }
});

router.post('/api/device/status', express.json(), async (req, res) => {
  const { deviceId, status } = req.body;
  if (!['pending','active','lost','disabled'].includes(status)) return res.status(400).json({ error: 'Ungültig' });
  await getDb();
  prepare('UPDATE devices SET status=? WHERE device_id=?').run(status, deviceId);
  res.json({ ok: true });
});

router.delete('/api/device/:id', async (req, res) => {
  await getDb();
  const device = prepare('SELECT * FROM devices WHERE device_id=?').get(req.params.id);
  if (!device) return res.status(404).json({ error: 'Not found' });
  if (device.ttn_dev_id) {
    const { deleteDevice } = require('../services/ttn');
    try { await deleteDevice(device.ttn_dev_id); } catch (e) { console.warn('[admin] TTN delete:', e.message); }
  }
  for (const tbl of ['finder_events','finder_form_config','device_locations','owners','devices']) {
    prepare(`DELETE FROM ${tbl} WHERE device_id=?`).run(device.device_id);
  }
  res.json({ ok: true });
});

module.exports = router;
