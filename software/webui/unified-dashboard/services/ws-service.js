// ============================================================
// SmartTag Prototyp — WebSocket Service
// ============================================================
'use strict';

const { WebSocketServer } = require('ws');

let wss;
let onNewClient = null;  // Callback: (sendFn) → void  (injiziert von server.js)

function init(httpServer) {
  wss = new WebSocketServer({ server: httpServer });

  wss.on('connection', (ws) => {
    console.log('[WS] Client verbunden. Gesamt:', wss.clients.size);
    // State-Snapshot an neuen Client senden
    if (onNewClient) {
      onNewClient((data) => {
        if (ws.readyState === 1) ws.send(JSON.stringify(data));
      });
    }
    ws.on('close', () => {
      console.log('[WS] Client getrennt. Gesamt:', wss.clients.size);
    });
    ws.on('error', (e) => console.error('[WS] Fehler:', e.message));
  });

  console.log('[WS] WebSocket-Server bereit');
}

function broadcast(data) {
  if (!wss) return;
  const msg = JSON.stringify(data);
  wss.clients.forEach((client) => {
    if (client.readyState === 1) client.send(msg);
  });
}

function setOnNewClient(cb) { onNewClient = cb; }
function clientCount()      { return wss ? wss.clients.size : 0; }

module.exports = { init, broadcast, setOnNewClient, clientCount };
