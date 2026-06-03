// ============================================================
// SmartTag Prototyp — Unified Server
// Port 8080 — MQTT + HTTP REST + WebSocket
// Ersetzt Flask (8088) + AdminPanel (3099)
// ============================================================
'use strict';

const http    = require('http');
const express = require('express');
const path    = require('path');

const db      = require('./db/schema');
const mqttSvc = require('./services/mqtt-service');
const wsSvc   = require('./services/ws-service');

const routeDevices = require('./routes/api-devices');
const routeCommand = require('./routes/api-command');
const routeMonitor = require('./routes/api-monitor');

const PORT = parseInt(process.env.PORT) || 8080;

async function main() {
  // ---- DB (sql.js ist async beim Laden) ----
  await db.open();

  // ---- Express ----
  const app = express();
  app.use(express.json());
  app.use(express.static(path.join(__dirname, 'public')));

  // ---- API Routes ----
  app.use('/api/devices',  routeDevices);
  app.use('/api/command',  routeCommand);
  app.use('/api',          routeMonitor);

  // ---- SPA Fallback ----
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
  });

  // ---- HTTP + WebSocket Server ----
  const httpServer = http.createServer(app);
  wsSvc.init(httpServer);

  // State-Snapshot an neue WS-Clients senden (nach MQTT-Start)
  wsSvc.setOnNewClient((sendFn) => {
    mqttSvc.broadcastState
      ? sendFn({ type: 'state', mqttConnected: mqttSvc.isConnected(),
                 broker: process.env.MQTT_BROKER || 'mqtt://YOUR_MQTT_BROKER:1883',
                 devices: Array.from((mqttSvc.getDeviceMap?.() || new Map()).values()),
                 rawMessages: (mqttSvc.getRawMessages?.() || []).slice(0, 150),
                 ts: Date.now() })
      : null;
  });

  // ---- MQTT ----
  mqttSvc.start();

  // ---- Listen ----
  httpServer.listen(PORT, () => {
    console.log(`╔══════════════════════════════════════╗`);
    console.log(`║  DogyTag Unified Server              ║`);
    console.log(`║  http://localhost:${PORT}               ║`);
    console.log(`╚══════════════════════════════════════╝`);
  });
}

main().catch(err => {
  console.error('[FATAL]', err);
  process.exit(1);
});
