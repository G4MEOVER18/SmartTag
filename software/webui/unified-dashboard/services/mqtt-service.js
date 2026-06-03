// ============================================================
// SmartTag Prototyp — MQTT Service (erweitert mit In-Memory State)
// ============================================================
'use strict';

const mqtt   = require('mqtt');
const db     = require('../db/schema');
const { broadcast } = require('./ws-service');

// MQTT-Verbindungsparameter via Umgebungsvariablen konfigurieren:
//   MQTT_BROKER=mqtt://your-broker:1883
//   MQTT_USER=your-user
//   MQTT_PASS=your-password
const BROKER    = process.env.MQTT_BROKER || 'mqtt://YOUR_MQTT_BROKER:1883';
const MQTT_USER = process.env.MQTT_USER   || '';
const MQTT_PASS = process.env.MQTT_PASS   || '';
const TOPIC_ROOT = 'dogytag';

// Bekannte Geräte-IDs — alle anderen werden ignoriert
const KNOWN_DEVICES = new Set(['ST-P01','ST-001','ST-002','ST-003','AB02A-3','AB02A-4']);

// ---- In-Memory State (wie AdminPanel server.js) ----
const deviceMap  = new Map();   // deviceId → device object
const rawMessages = [];         // Circular buffer, max 400
const MAX_RAW = 400;
const MAX_HISTORY = 120;        // Telemetrie/Events/Acks pro Gerät

let client;
let connected = false;

// Legt ein leeres Device-Objekt an oder gibt bestehendes zurück
function getDevice(deviceId) {
  if (!deviceMap.has(deviceId)) {
    deviceMap.set(deviceId, {
      deviceId,
      kind:       'tracker',
      online:     false,
      state:      null,
      battery:    null,
      profile:    null,
      lastSeen:   null,
      location:   null,
      wifiRssi:   null,
      rawStatus:  null,
      rawGps:     null,
      raw433:     null,
      raw868:     null,
      rawPower:   null,
      rawWifi:    null,
      radioStats: {
        r433: null,  // { rssi, snr, freq, beacons, rxCount }
        r868: null,  // { mode, ttnJoined, joinAttempts, uplinksSent, rawSent }
      },
      telemetry: [],   // letzte MAX_HISTORY Einträge
      events:    [],
      acks:      [],
      fwVersion: null,
      uptimeS:   null,
      heapFree:  null,
    });
  }
  return deviceMap.get(deviceId);
}

function pushCapped(arr, item) {
  arr.unshift(item);
  if (arr.length > MAX_HISTORY) arr.length = MAX_HISTORY;
}

function start() {
  client = mqtt.connect(BROKER, {
    username: MQTT_USER,
    password: MQTT_PASS,
    clientId: `dogytag-unified-${Date.now()}`,
    clean: true,
    reconnectPeriod: 5000,
  });

  client.on('connect', () => {
    connected = true;
    console.log(`[MQTT] Verbunden: ${BROKER}`);
    client.subscribe(`${TOPIC_ROOT}/#`, { qos: 0 }, (err) => {
      if (err) console.error('[MQTT] Subscribe-Fehler:', err.message);
      else console.log(`[MQTT] Subscribed: ${TOPIC_ROOT}/#`);
    });
    broadcastState();
  });

  client.on('error',      (e) => console.error('[MQTT] Error:', e.message));
  client.on('disconnect', ()  => { connected = false; console.warn('[MQTT] Getrennt'); broadcastState(); });
  client.on('reconnect',  ()  => console.log('[MQTT] Reconnect...'));
  client.on('message',    (topic, buf) => handleMessage(topic, buf.toString()));
}

function handleMessage(topic, payload) {
  const parts = topic.split('/');
  if (parts.length < 3 || parts[0] !== TOPIC_ROOT) return;

  const deviceId = parts[1];
  const suffix   = parts.slice(2).join('/');
  const now      = Math.floor(Date.now() / 1000);

  // Unbekannte Geräte ignorieren
  if (!KNOWN_DEVICES.has(deviceId)) return;

  // DB persistieren
  db.run(
    `INSERT INTO messages (ts, device_id, topic, suffix, payload) VALUES (?,?,?,?,?)`,
    [now, deviceId, topic, suffix, payload]
  );

  updateDeviceState(deviceId, suffix, payload, now);
  updateDeviceStateDB(deviceId, suffix, payload, now);

  // Raw messages buffer
  const jsonPayload = tryJson(payload);
  rawMessages.unshift({ id: Date.now(), ts: now, deviceId, topic, suffix, payload: jsonPayload || payload });
  if (rawMessages.length > MAX_RAW) rawMessages.length = MAX_RAW;

  // Events speichern
  if (suffix === 'event') {
    const dev = getDevice(deviceId);
    const evt = { ts: now, type: 'mqtt_event', payload: jsonPayload || payload };
    pushCapped(dev.events, evt);
    db.run(`INSERT INTO events (ts, device_id, type, payload) VALUES (?,?,?,?)`,
      [now, deviceId, 'mqtt_event', payload]);
  }

  // ACK tracking
  if (suffix === 'ack') {
    const dev = getDevice(deviceId);
    pushCapped(dev.acks, { ts: now, payload: jsonPayload || payload });
    const cmd = db.getOne(
      `SELECT id FROM commands WHERE device_id=? AND ack=0 ORDER BY id DESC LIMIT 1`,
      [deviceId]
    );
    if (cmd) {
      db.run(`UPDATE commands SET ack=1, ack_ts=? WHERE id=?`, [now, cmd.id]);
    }
  }

  // Broadcast: einzelne Nachricht + State-Snapshot
  broadcast({
    type: 'mqtt', deviceId, topic, suffix,
    payload: jsonPayload,
    ts: Date.now(),
  });
  broadcastState();
}

function updateDeviceState(deviceId, suffix, payload, now) {
  const json = tryJson(payload);
  const dev  = getDevice(deviceId);

  dev.lastSeen = now;
  dev.online   = true;

  if (!json) return;

  switch (suffix) {
    case 'status':
      dev.rawStatus = json;
      dev.fwVersion = json.fw_version ?? json.fw ?? dev.fwVersion;
      dev.uptimeS   = json.uptime_s   ?? dev.uptimeS;
      dev.heapFree  = json.heap_free  ?? json.heap ?? dev.heapFree;
      dev.state     = json.state      ?? dev.state;
      dev.battery   = json.bat_pct    ?? json.bat  ?? dev.battery;
      if (json.bat_mv != null) dev.battMv = json.bat_mv;
      if (json.mode === 'GATEWAY') dev.kind = 'gateway';
      else if (json.mode === 'TRACKER' || json.mode === 'TAG') dev.kind = 'tracker';
      if (json.online === false) {
        dev.online = false;
        pushCapped(dev.events, { ts: now, type: 'offline', payload: json });
      }
      // GPS direkt im Status (ST-003 sendet lat/lon in status)
      if (json.lat != null && json.lon != null) {
        dev.location = { lat: json.lat, lon: json.lon, ts: now, source: 'status' };
      }
      // WiFi-RSSI aus Status (wenn kein separates /wifi Topic)
      if (json.wifi_rssi != null && dev.wifiRssi == null) dev.wifiRssi = json.wifi_rssi;
      // Radio-Stats aus Status: last433_rssi (ST-001 Gateway)
      if (json.last433_rssi != null) {
        dev.radioStats.r433 = {
          rssi:    json.last433_rssi,
          snr:     json.last433_snr  ?? null,
          freq:    json.lora433_freq ?? null,
          rxCount: json.rx433_count  ?? null,
          sf:      json.lora433_sf   ?? null,
          beacons: json.tx433_count  ?? null,
        };
      }
      // Beacons-Zähler (ST-002 Mesh sendet rawStatus.beacons = 433MHz TX-Zähler)
      if (json.beacons != null) {
        dev.radioStats.r433 = dev.radioStats.r433 || {};
        if (dev.radioStats.r433.beacons == null) dev.radioStats.r433.beacons = json.beacons;
      }
      // gw_rssi: TTN-Gerät → r868; Mesh-Gerät (gw_in_range) → r433
      if (json.gw_rssi != null) {
        const hasTtn  = json.ttn_joined != null;
        const hasMesh = json.joined != null;   // 'joined' = Mesh-FW (ST-002), 'ttn_joined' = LoRaWAN-FW
        if (hasTtn) {
          dev.radioStats.r868 = { ...(dev.radioStats.r868 || {}), rssi: json.gw_rssi !== 0 ? json.gw_rssi : null, ttnJoined: json.ttn_joined ?? false };
        }
        if (hasMesh && !hasTtn) {
          dev.radioStats.r433 = dev.radioStats.r433 || {};
          if (!dev.radioStats.r433.rssi || dev.radioStats.r433.rssi === 0) dev.radioStats.r433.rssi = json.gw_rssi !== 0 ? json.gw_rssi : null;
        }
      }
      // LoRaWAN-Join-Status (joined = v2.0.0-mesh, ttn_joined = neue FW)
      const ttnJ = json.ttn_joined ?? json.joined ?? null;
      if (ttnJ != null) dev.radioStats.r868 = { ...(dev.radioStats.r868 || {}), ttnJoined: ttnJ };
      break;

    case 'gps':
      dev.rawGps = json;
      if (json.fix) {
        dev.location = { lat: json.lat, lon: json.lon, ts: now, source: 'gps' };
      }
      pushCapped(dev.telemetry, { ts: now, suffix: 'gps', data: json });
      break;

    case 'telemetry':
      if (json.lat && json.lon) {
        dev.location = { lat: json.lat, lon: json.lon, ts: now, source: 'telemetry' };
      }
      // RSSI aus Telemetrie (gw_rssi = letztes empfangenes ACK vom Gateway)
      if (json.gw_rssi != null) {
        dev.radioStats.r868 = { ...(dev.radioStats.r868 || {}), rssi: json.gw_rssi };
      }
      pushCapped(dev.telemetry, { ts: now, suffix: 'telemetry', data: json });
      break;

    case '433':
      dev.raw433 = json;
      dev.radioStats.r433 = {
        rssi:     (json.last_rssi && json.last_rssi !== 0) ? json.last_rssi : (dev.radioStats.r433?.rssi ?? null),
        snr:      json.last_snr     ?? null,
        freq:     json.freq_mhz     ?? null,
        beacons:  json.beacons_sent ?? json.tx_count ?? dev.radioStats.r433?.beacons ?? null,
        rxCount:  json.rx_count     ?? null,
        sf:       json.sf           ?? null,
        beaconS:  json.beacon_s     ?? null,
      };
      break;

    case '868':
      dev.raw868 = json;
      dev.radioStats.r868 = {
        mode:         json.mode          ?? null,
        ttnJoined:    json.ttn_joined    ?? false,
        joinAttempts: json.join_attempts ?? null,
        ttnUplinks:   json.ttn_uplinks   ?? null,
        rawSent:      json.raw_sent      ?? null,
      };
      break;

    case 'power':
      dev.rawPower = json;
      dev.profile  = json.profile ?? dev.profile;
      break;

    case 'battery':
      dev.rawBattery = json;
      dev.battery    = json.percent ?? null;
      break;

    case 'wifi':
      dev.rawWifi  = json;
      dev.wifiRssi = json.rssi_dbm ?? null;
      break;

    case 'event':
      pushCapped(dev.events, { ts: now, type: json.type ?? 'event', payload: json });
      break;

    case 'ack':
      pushCapped(dev.acks, { ts: now, payload: json });
      break;
  }
}

function updateDeviceStateDB(deviceId, suffix, payload, now) {
  const json = tryJson(payload);

  const exists = db.getOne(`SELECT device_id FROM device_state WHERE device_id=?`, [deviceId]);
  if (!exists) {
    db.run(`INSERT INTO device_state (device_id, last_seen, online) VALUES (?,?,1)`, [deviceId, now]);
  } else {
    db.run(`UPDATE device_state SET last_seen=?, online=1 WHERE device_id=?`, [now, deviceId]);
  }

  if (!json) return;

  switch (suffix) {
    case 'status':
      db.run(`UPDATE device_state SET fw_version=?, uptime_s=?, heap_free=?, online=?, raw_status=?, state=? WHERE device_id=?`,
        [json.fw_version ?? json.fw ?? null,
         json.uptime_s ?? null,
         json.heap_free ?? json.heap ?? null,
         json.online === false ? 0 : 1,
         payload,
         json.state ?? null,
         deviceId]);
      // GPS aus Status-Payload (ST-003 sendet lat/lon direkt im status)
      if (json.lat != null && json.lon != null) {
        db.run(`UPDATE device_state SET lat=?, lon=?, alt_m=?, sats=?, fix=?, gps_ts=? WHERE device_id=?`,
          [json.lat, json.lon, json.alt ?? null, json.sats ?? null, 1, now, deviceId]);
      }
      // 433MHz RSSI aus Status (ST-001 Gateway sendet last433_rssi)
      if (json.last433_rssi != null) {
        db.run(`UPDATE device_state SET lora433_rssi=? WHERE device_id=?`,
          [json.last433_rssi, deviceId]);
      }
      break;
    case 'gps':
      db.run(`UPDATE device_state SET lat=?, lon=?, alt_m=?, speed_kmh=?, sats=?, fix=?, gps_ts=?, raw_gps=? WHERE device_id=?`,
        [json.fix ? json.lat : null, json.fix ? json.lon : null,
         json.alt_m ?? null, json.speed_kmh ?? null, json.sats ?? null,
         json.fix ? 1 : 0, now, payload, deviceId]);
      break;
    case '433':
      db.run(`UPDATE device_state SET lora433_rssi=?, raw_433=? WHERE device_id=?`,
        [json.last_rssi ?? null, payload, deviceId]);
      break;
    case '868':
      db.run(`UPDATE device_state SET lora868_mode=?, raw_868=? WHERE device_id=?`,
        [json.mode ?? null, payload, deviceId]);
      break;
    case 'power':
      db.run(`UPDATE device_state SET power_source=?, raw_power=? WHERE device_id=?`,
        [json.source ?? null, payload, deviceId]);
      break;
    case 'wifi':
      db.run(`UPDATE device_state SET wifi_rssi=?, raw_wifi=? WHERE device_id=?`,
        [json.rssi_dbm ?? null, payload, deviceId]);
      break;
  }
}

function broadcastState() {
  const devices = Array.from(deviceMap.values()).map(d => ({
    ...d,
    telemetry: d.telemetry.slice(0, 50),
    events:    d.events.slice(0, 50),
    acks:      d.acks.slice(0, 50),
  }));
  broadcast({
    type: 'state',
    mqttConnected: connected,
    broker: BROKER,
    devices,
    rawMessages: rawMessages.slice(0, 150),
    ts: Date.now(),
  });
}

function publish(deviceId, command) {
  if (!client || !connected) return false;
  client.publish(`${TOPIC_ROOT}/${deviceId}/cmd`, command, { qos: 0 });
  const now = Math.floor(Date.now() / 1000);
  db.run(`INSERT INTO commands (device_id, command) VALUES (?,?)`, [deviceId, command]);
  return true;
}

function tryJson(str) {
  try { return JSON.parse(str); } catch { return null; }
}

function isConnected()  { return connected; }
function getDeviceMap() { return deviceMap; }
function getRawMessages() { return rawMessages; }

module.exports = { start, publish, isConnected, getDeviceMap, getRawMessages, broadcastState };
