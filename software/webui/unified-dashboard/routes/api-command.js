// ============================================================
// SmartTag Prototyp — API: Commands
// ============================================================
'use strict';

const express  = require('express');
const db       = require('../db/schema');
const mqttSvc  = require('../services/mqtt-service');
const router   = express.Router();

const PRESETS = {
  // Status & Control
  status:             'REQUEST_STATUS',
  reboot:             'REBOOT_DEVICE',
  factory_reset:      'FACTORY_RESET',
  // State transitions
  normal:             'TRIGGER_STATE:NORMAL',
  lost_on:            'TRIGGER_STATE:LOST',
  recovery:           'TRIGGER_STATE:RECOVERY',
  // Config
  ble_config:         'TRIGGER_BLE_CONFIG',
  // Power profiles
  set_profile_eco:    'SET_POWER_PROFILE:ECO',
  set_profile_perf:   'SET_POWER_PROFILE:PERF',
  // Radio
  force_lorawan:      'FORCE_LORAWAN_JOIN',
  // GPS
  trigger_gps:        'TRIGGER_GPS',
  // Intervals
  wake_30:            'SET_WAKE_INTERVAL:30',
  wake_60:            'SET_WAKE_INTERVAL:60',
  wake_120:           'SET_WAKE_INTERVAL:120',
  sleep_10:           'SET_SLEEP_INTERVAL:10',
  sleep_30:           'SET_SLEEP_INTERVAL:30',
  sleep_60:           'SET_SLEEP_INTERVAL:60',
};

router.post('/', (req, res) => {
  const { deviceId, command } = req.body;
  if (!deviceId || !command) return res.status(400).json({ error: 'deviceId und command erforderlich' });
  if (!mqttSvc.publish(deviceId, command)) return res.status(503).json({ error: 'MQTT nicht verbunden' });
  res.json({ ok: true, deviceId, command, ts: Date.now() });
});

router.post('/preset', (req, res) => {
  const { deviceId, preset } = req.body;
  if (!deviceId || !preset) return res.status(400).json({ error: 'deviceId und preset erforderlich' });
  const command = PRESETS[preset];
  if (!command) return res.status(400).json({ error: `Unbekanntes Preset: ${preset}`, available: Object.keys(PRESETS) });
  if (!mqttSvc.publish(deviceId, command)) return res.status(503).json({ error: 'MQTT nicht verbunden' });
  res.json({ ok: true, deviceId, preset, command, ts: Date.now() });
});

router.get('/history', (req, res) => {
  const limit    = Math.min(parseInt(req.query.limit) || 50, 500);
  const deviceId = req.query.deviceId || null;
  const rows = deviceId
    ? db.all(`SELECT * FROM commands WHERE device_id=? ORDER BY ts DESC LIMIT ?`, [deviceId, limit])
    : db.all(`SELECT * FROM commands ORDER BY ts DESC LIMIT ?`, [limit]);
  res.json(rows);
});

router.get('/presets', (req, res) => {
  res.json(Object.entries(PRESETS).map(([preset, command]) => ({ preset, command })));
});

module.exports = router;
