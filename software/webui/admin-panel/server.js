const express = require('express');
const http = require('http');
const path = require('path');
const WebSocket = require('ws');
const mqtt = require('mqtt');

const PORT = Number(process.env.PORT || 3099);
const HOST = process.env.HOST || '0.0.0.0';
// MQTT-Verbindungsparameter über Umgebungsvariablen konfigurieren:
//   MQTT_URL=mqtt://your-broker:1883
//   MQTT_USERNAME=your-user
//   MQTT_PASSWORD=your-password
const MQTT_URL = process.env.MQTT_URL || 'mqtt://YOUR_MQTT_BROKER:1883';
const MQTT_USERNAME = process.env.MQTT_USERNAME || '';
const MQTT_PASSWORD = process.env.MQTT_PASSWORD || '';
const MQTT_CLIENT_ID = process.env.MQTT_CLIENT_ID || `dogytag-admin-${Math.random().toString(16).slice(2, 8)}`;
const TOPIC_ROOT = process.env.TOPIC_ROOT || 'dogytag';
const EXISTING_WEBUI_URL = process.env.EXISTING_WEBUI_URL || 'http://127.0.0.1:8080';
const EXISTING_WEBUI_DASHBOARD = process.env.EXISTING_WEBUI_DASHBOARD || `${EXISTING_WEBUI_URL}/`;
const EXISTING_WEBUI_MAP = process.env.EXISTING_WEBUI_MAP || `${EXISTING_WEBUI_URL}/#map`;
const EXISTING_WEBUI_EVENTS = process.env.EXISTING_WEBUI_EVENTS || `${EXISTING_WEBUI_URL}/#events`;
const EXISTING_WEBUI_RAW = process.env.EXISTING_WEBUI_RAW || `${EXISTING_WEBUI_URL}/#raw`;

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const mqttOptions = {
  clientId: MQTT_CLIENT_ID,
  reconnectPeriod: 1500,
  connectTimeout: 10_000,
  clean: true,
};
if (MQTT_USERNAME) mqttOptions.username = MQTT_USERNAME;
if (MQTT_PASSWORD) mqttOptions.password = MQTT_PASSWORD;
const mqttClient = mqtt.connect(MQTT_URL, mqttOptions);

const subscriptions = [`${TOPIC_ROOT}/#`];

const state = {
  broker: {
    connected: false,
    url: MQTT_URL,
    username: MQTT_USERNAME,
    topicRoot: TOPIC_ROOT,
    clientId: MQTT_CLIENT_ID,
    lastError: null,
    lastConnectAt: null,
  },
  devices: new Map(),
  gateways: new Map(),
  rawMessages: [],
};

function nowIso() {
  return new Date().toISOString();
}

function pushLimited(list, item, max = 300) {
  list.unshift(item);
  if (list.length > max) list.length = max;
}

function parseMaybeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function normalizeTimestamp(value) {
  const num = Number(value);
  if (Number.isFinite(num)) {
    // treat 10-digit values as seconds, 13-digit as ms
    if (String(Math.trunc(num)).length <= 10) return new Date(num * 1000).toISOString();
    return new Date(num).toISOString();
  }
  return null;
}

function extractTimestamp(payload = {}) {
  return normalizeTimestamp(payload.timestamp)
    || normalizeTimestamp(payload.ts)
    || normalizeTimestamp(payload.time)
    || nowIso();
}

function inferDeviceKind(deviceId, payload = {}, type = '') {
  const raw = `${deviceId} ${payload.mode || ''} ${payload.device_type || ''} ${type}`.toLowerCase();
  if (raw.includes('gateway')) return 'gateway';
  return 'tracker';
}

function extractBattery(payload = {}) {
  return payload.battery
    ?? payload.batteryPercent
    ?? payload.battery_percent
    ?? payload.battery_mv
    ?? payload.batteryMv
    ?? payload.batt
    ?? null;
}

function rememberRawType(target, type) {
  if (!target.rawTypes.includes(type)) target.rawTypes.push(type);
  target.rawTypes.sort();
}

function ensureDevice(id, payload = {}, type = '') {
  if (!state.devices.has(id)) {
    state.devices.set(id, {
      deviceId: id,
      kind: inferDeviceKind(id, payload, type),
      online: true,
      state: 'UNKNOWN',
      battery: null,
      profile: null,
      lastSeen: null,
      lastGateway: null,
      lastKnownPath: null,
      location: null,
      wifiKnown: null,
      bleSeen: null,
      gatewaySeenAge: null,
      telemetry: [],
      events: [],
      logs: [],
      acks: [],
      status: {},
      rawTypes: [],
      radioStats: {
        any: {},
        band433: {},
        band868: {},
      },
    });
  }
  const device = state.devices.get(id);
  device.kind = inferDeviceKind(id, payload, type);
  device.online = true;
  return device;
}

function ensureGateway(id, payload = {}) {
  if (!state.gateways.has(id)) {
    state.gateways.set(id, {
      gatewayId: id,
      online: false,
      lastSeen: null,
      status: {},
      forwarded: [],
      rawTypes: [],
      meta: {},
    });
  }
  const gateway = state.gateways.get(id);
  gateway.meta.kind = 'gateway';
  return gateway;
}

function snapshot() {
  const devices = [...state.devices.values()]
    .filter((d) => d.kind !== 'gateway')
    .map((d) => ({
      ...d,
      telemetry: d.telemetry.slice(0, 50),
      events: d.events.slice(0, 50),
      logs: d.logs.slice(0, 50),
      acks: d.acks.slice(0, 50),
    }));

  return {
    broker: state.broker,
    devices,
    gateways: [...state.gateways.values()].map((g) => ({
      ...g,
      forwarded: g.forwarded.slice(0, 50),
    })),
    rawMessages: state.rawMessages.slice(0, 150),
    uiLinks: {
      dashboard: EXISTING_WEBUI_DASHBOARD,
      map: EXISTING_WEBUI_MAP,
      events: EXISTING_WEBUI_EVENTS,
      raw: EXISTING_WEBUI_RAW,
    },
  };
}

function broadcast(type, payload) {
  const msg = JSON.stringify({ type, payload });
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  });
}

function applyLocation(device, payload, source) {
  const lat = payload.lat ?? payload.latitude ?? payload.location?.lat;
  const lon = payload.lon ?? payload.lng ?? payload.longitude ?? payload.location?.lon ?? payload.location?.lng;
  if (lat != null && lon != null) {
    device.location = { lat, lon, source };
  }
}

function inferBand(payload = {}, type = '') {
  const freq = Number(payload.freq_mhz ?? payload.frequency_mhz ?? payload.mhz ?? payload.freq ?? payload.frequency);
  const bandText = String(payload.band ?? payload.radio ?? payload.path ?? type).toLowerCase();
  if (bandText.includes('433')) return '433';
  if (bandText.includes('868') || bandText.includes('lorawan')) return '868';
  if (Number.isFinite(freq)) {
    if (freq >= 400 && freq < 500) return '433';
    if (freq >= 800 && freq < 1000) return '868';
  }
  return 'any';
}

function mergeRadioStats(target, payload = {}, type = '') {
  const band = inferBand(payload, type);
  const next = {
    rssi: payload.rssi ?? target.radioStats.any.rssi ?? null,
    snr: payload.snr ?? target.radioStats.any.snr ?? null,
    counter: payload.counter ?? target.radioStats.any.counter ?? null,
    gateway: payload.gateway ?? payload.gatewayId ?? target.lastGateway ?? null,
    freq: payload.freq_mhz ?? payload.frequency_mhz ?? payload.mhz ?? payload.freq ?? payload.frequency ?? null,
    at: extractTimestamp(payload),
  };
  target.radioStats.any = {
    ...target.radioStats.any,
    ...Object.fromEntries(Object.entries(next).filter(([, v]) => v != null)),
  };
  if (band === '433') {
    target.radioStats.band433 = {
      ...target.radioStats.band433,
      ...Object.fromEntries(Object.entries(next).filter(([, v]) => v != null)),
    };
  }
  if (band === '868') {
    target.radioStats.band868 = {
      ...target.radioStats.band868,
      ...Object.fromEntries(Object.entries(next).filter(([, v]) => v != null)),
    };
  }
}

function handleDogytagTopic(topic, payload) {
  const parts = topic.split('/');
  if (parts.length < 3) return;

  const [, deviceId, type] = parts;
  const kind = inferDeviceKind(deviceId, payload, type);
  const at = extractTimestamp(payload);

  if (kind === 'gateway') {
    const gateway = ensureGateway(deviceId, payload);
    gateway.lastSeen = at;
    gateway.online = String(payload.state || '').toLowerCase() !== 'offline';
    rememberRawType(gateway, type);

    if (type === 'status') {
      gateway.status = payload;
    } else {
      pushLimited(gateway.forwarded, { at, type, payload }, 120);
    }
    return;
  }

  const device = ensureDevice(deviceId, payload, type);
  device.lastSeen = at;
  rememberRawType(device, type);

  switch (type) {
    case 'status':
      device.status = payload;
      device.state = payload.state || payload.currentState || payload.mode || device.state || 'UNKNOWN';
      device.battery = extractBattery(payload) ?? device.battery;
      device.profile = payload.profile || payload.powerProfile || device.profile;
      device.lastGateway = payload.lastGateway || payload.gatewayId || payload.gateway || device.lastGateway;
      device.lastKnownPath = payload.lastKnownPath || payload.path || device.lastKnownPath;
      device.wifiKnown = payload.wifiKnown ?? device.wifiKnown;
      device.bleSeen = payload.bleSeen ?? device.bleSeen;
      device.gatewaySeenAge = payload.lastGatewaySeenAge ?? device.gatewaySeenAge;
      applyLocation(device, payload, 'status');
      mergeRadioStats(device, payload, type);
      break;

    case 'gps':
      pushLimited(device.telemetry, { at, type, payload }, 120);
      if (device.state === 'UNKNOWN') device.state = 'GPS';
      applyLocation(device, payload, 'gps');
      break;

    case 'event':
    case 'events':
      pushLimited(device.events, { at, type, payload }, 120);
      device.lastEvent = payload.event || payload.type || payload.name || type;
      break;

    case 'lora':
    case 'telemetry':
      pushLimited(device.telemetry, { at, type, payload }, 120);
      device.battery = extractBattery(payload) ?? device.battery;
      device.lastGateway = payload.gateway || payload.gatewayId || device.lastGateway;
      mergeRadioStats(device, payload, type);
      break;

    case 'log':
    case 'logs':
    case 'debug':
      pushLimited(device.logs, { at, type, payload }, 120);
      device.battery = extractBattery(payload) ?? device.battery;
      device.lastGateway = payload.gateway || payload.gatewayId || device.lastGateway;
      mergeRadioStats(device, payload, type);
      break;

    case 'ack':
      pushLimited(device.acks, { at, type, payload }, 120);
      break;

    case 'cmd':
      pushLimited(device.logs, { at, type: 'cmd', payload }, 120);
      break;

    default:
      pushLimited(device.logs, { at, type, payload }, 120);
      if (device.state === 'UNKNOWN' && payload.mode) device.state = payload.mode;
      device.battery = extractBattery(payload) ?? device.battery;
      device.lastGateway = payload.gateway || payload.gatewayId || device.lastGateway;
      applyLocation(device, payload, type);
      mergeRadioStats(device, payload, type);
      break;
  }
}

mqttClient.on('connect', () => {
  state.broker.connected = true;
  state.broker.lastConnectAt = nowIso();
  state.broker.lastError = null;
  mqttClient.subscribe(subscriptions, { qos: 0 }, (err) => {
    if (err) state.broker.lastError = String(err.message || err);
    broadcast('state', snapshot());
  });
});

mqttClient.on('reconnect', () => {
  state.broker.connected = false;
  broadcast('state', snapshot());
});

mqttClient.on('close', () => {
  state.broker.connected = false;
  broadcast('state', snapshot());
});

mqttClient.on('error', (err) => {
  state.broker.lastError = String(err.message || err);
  broadcast('state', snapshot());
});

mqttClient.on('message', (topic, buffer) => {
  const text = buffer.toString();
  const parsed = parseMaybeJson(text) || { raw: text };
  const entry = { at: nowIso(), topic, payload: parsed };
  pushLimited(state.rawMessages, entry, 400);

  if (topic.startsWith(`${TOPIC_ROOT}/`)) {
    handleDogytagTopic(topic, parsed);
    broadcast('state', snapshot());
  }

  broadcast('raw', entry);
});

app.get('/api/state', (_req, res) => {
  res.json(snapshot());
});

app.get('/api/config', (_req, res) => {
  res.json({
    broker: state.broker,
    uiLinks: snapshot().uiLinks,
    commandTopicExamples: {
      trackerCmd: `${TOPIC_ROOT}/<deviceId>/cmd`,
      trackerAck: `${TOPIC_ROOT}/<deviceId>/ack`,
      trackerConfig: `${TOPIC_ROOT}/<deviceId>/config`,
      gatewayStatus: `${TOPIC_ROOT}/<gatewayId>/status`,
    },
  });
});

app.post('/api/command', (req, res) => {
  const body = req.body || {};
  const topic = body.topic;
  const payload = body.payload;
  if (!topic || !payload || typeof payload !== 'object') {
    return res.status(400).json({ ok: false, error: 'topic and payload object are required' });
  }
  mqttClient.publish(topic, JSON.stringify(payload), { qos: Number(body.qos || 0), retain: Boolean(body.retain) }, (err) => {
    if (err) return res.status(500).json({ ok: false, error: err.message || String(err) });
    const sent = { at: nowIso(), topic, payload };
    broadcast('sent', sent);
    return res.json({ ok: true, sent });
  });
});

app.post('/api/command/preset', (req, res) => {
  const { deviceId, preset, params = {}, source = 'admin-panel' } = req.body || {};
  if (!deviceId || !preset) {
    return res.status(400).json({ ok: false, error: 'deviceId and preset are required' });
  }

  const messageId = `msg-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
  const base = {
    protocolVersion: 'v1',
    messageId,
    timestamp: nowIso(),
    source,
    target: deviceId,
    requiresAck: true,
    priority: 'normal',
    ttl: 60,
  };

  const presets = {
    setTestProfile: {
      topic: `${TOPIC_ROOT}/${deviceId}/cmd`,
      payload: { ...base, commandId: 'SET_PROFILE', params: { profile: 'TEST', ...params } },
    },
    setProductionProfile: {
      topic: `${TOPIC_ROOT}/${deviceId}/cmd`,
      payload: { ...base, commandId: 'SET_PROFILE', params: { profile: 'PRODUCTION', ...params } },
    },
    triggerLost: {
      topic: `${TOPIC_ROOT}/${deviceId}/cmd`,
      payload: { ...base, commandId: 'TRIGGER_STATE', params: { state: 'LOST', ...params } },
    },
    triggerGps: {
      topic: `${TOPIC_ROOT}/${deviceId}/cmd`,
      payload: { ...base, commandId: 'TRIGGER_GPS', params: { durationSec: 60, ...params } },
    },
    triggerRecovery: {
      topic: `${TOPIC_ROOT}/${deviceId}/cmd`,
      payload: { ...base, commandId: 'TRIGGER_STATE', params: { state: 'RECOVERY', ...params } },
    },
    forceLorawanJoin: {
      topic: `${TOPIC_ROOT}/${deviceId}/cmd`,
      payload: { ...base, commandId: 'FORCE_LORAWAN_JOIN', params: { ...params } },
    },
    requestStatus: {
      topic: `${TOPIC_ROOT}/${deviceId}/cmd`,
      payload: { ...base, commandId: 'REQUEST_STATUS', params: { ...params } },
    },
    setWakeInterval: {
      topic: `${TOPIC_ROOT}/${deviceId}/cmd`,
      payload: { ...base, commandId: 'SET_WAKE_INTERVAL', params: { seconds: 30, ...params } },
    },
    setWifi: {
      topic: `${TOPIC_ROOT}/${deviceId}/cmd`,
      payload: { ...base, commandId: 'SET_WIFI_CREDENTIALS', params: { ssid: '', password: '', ...params } },
    },
    reboot: {
      topic: `${TOPIC_ROOT}/${deviceId}/cmd`,
      payload: { ...base, commandId: 'REBOOT_DEVICE', params: { ...params } },
    },
  };

  if (!presets[preset]) {
    return res.status(400).json({ ok: false, error: `unknown preset: ${preset}` });
  }

  const selected = presets[preset];
  mqttClient.publish(selected.topic, JSON.stringify(selected.payload), { qos: 0, retain: false }, (err) => {
    if (err) return res.status(500).json({ ok: false, error: err.message || String(err) });
    const sent = { at: nowIso(), topic: selected.topic, payload: selected.payload };
    broadcast('sent', sent);
    return res.json({ ok: true, sent });
  });
});

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'state', payload: snapshot() }));
});

server.listen(PORT, HOST, () => {
  console.log(`DogyTag Admin Panel listening on http://${HOST}:${PORT}`);
});
