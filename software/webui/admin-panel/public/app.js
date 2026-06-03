const state = {
  data: null,
  selectedDeviceId: null,
  ws: null,
  sent: [],
};

const PRESET_DEFINITIONS = {
  requestStatus: { label: 'Status anfordern', params: {}, commandId: 'REQUEST_STATUS' },
  setTestProfile: { label: 'TEST Profil', params: { profile: 'TEST' }, commandId: 'SET_PROFILE' },
  setProductionProfile: { label: 'PRODUCTION Profil', params: { profile: 'PRODUCTION' }, commandId: 'SET_PROFILE' },
  triggerLost: { label: 'LOST triggern', params: { state: 'LOST' }, commandId: 'TRIGGER_STATE' },
  triggerGps: { label: 'GPS triggern', params: { durationSec: 60 }, commandId: 'TRIGGER_GPS' },
  triggerRecovery: { label: 'RECOVERY triggern', params: { state: 'RECOVERY' }, commandId: 'TRIGGER_STATE' },
  forceLorawanJoin: { label: 'LoRaWAN Join', params: {}, commandId: 'FORCE_LORAWAN_JOIN' },
  setWakeInterval: { label: 'Wake-Intervall', params: { seconds: 30 }, commandId: 'SET_WAKE_INTERVAL' },
  setWifi: { label: 'Wi-Fi setzen', params: { ssid: '', password: '' }, commandId: 'SET_WIFI_CREDENTIALS' },
  reboot: { label: 'Reboot', params: {}, commandId: 'REBOOT_DEVICE' },
};

function qs(id) { return document.getElementById(id); }
function fmt(value) { return value == null || value === '' ? '—' : value; }
function toJson(value) { return JSON.stringify(value, null, 2); }
function isAlertState(s) { return ['WARNING', 'LOST', 'PRECISION'].includes(String(s || '').toUpperCase()); }
function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

async function api(url, options) {
  const res = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...options });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function getDevices() {
  return [...(state.data?.devices || [])].sort((a, b) => a.deviceId.localeCompare(b.deviceId));
}

function getSelectedDevice() {
  return getDevices().find((d) => d.deviceId === state.selectedDeviceId) || null;
}

function tsMs(value) {
  const n = Date.parse(value || '');
  return Number.isFinite(n) ? n : 0;
}

function isOnline(device) {
  const last = tsMs(device?.lastSeen);
  if (!last) return false;
  return (Date.now() - last) < 10 * 60 * 1000;
}

function statusClass(device) {
  if (isAlertState(device?.state)) return 'alert';
  return isOnline(device) ? 'online' : 'offline';
}

function statusLabel(device) {
  if (isAlertState(device?.state)) return String(device.state || 'warn').toLowerCase();
  return isOnline(device) ? 'online' : 'offline';
}

function radioLine(title, radio = {}) {
  return `${title}: RSSI ${fmt(radio.rssi)} / SNR ${fmt(radio.snr)} / Freq ${fmt(radio.freq)}`;
}

function setActiveView(name) {
  document.querySelectorAll('.nav-btn').forEach((btn) => btn.classList.toggle('active', btn.dataset.view === name));
  document.querySelectorAll('.view').forEach((view) => view.classList.toggle('active', view.id === `view-${name}`));
}

function selectDevice(deviceId, jump = false) {
  state.selectedDeviceId = deviceId;
  qs('selectedDeviceMini').textContent = deviceId || 'Kein Gerät gewählt';
  if (qs('presetDevice')) qs('presetDevice').value = deviceId || '';
  if (state.data) {
    renderDeviceCards(state.data);
    renderDeviceTable(state.data);
  }
  renderDeviceDetail();
  updateCommandPreview();
  if (jump) setActiveView('control');
}

function renderBroker(broker) {
  const el = qs('brokerStatus');
  el.textContent = broker.connected ? 'verbunden' : 'getrennt';
  el.className = `status-pill ${broker.connected ? 'ok' : 'err'}`;
  qs('brokerMeta').textContent = `${broker.url}\nclientId=${broker.clientId}`;
}

function renderStats(data) {
  qs('statDevices').textContent = data.devices.length;
  qs('statGateways').textContent = data.gateways.length;
  qs('statAlerts').textContent = data.devices.filter((d) => isAlertState(d.state)).length;
  qs('statRaw').textContent = data.rawMessages.length;
}

function getFilteredDevices(data) {
  const filter = String(qs('deviceFilter').value || '').toLowerCase().trim();
  return data.devices.filter((d) => !filter || [d.deviceId, d.state, d.profile, d.lastGateway, d.lastEvent, d.kind].join(' ').toLowerCase().includes(filter));
}

function renderDeviceCards(data) {
  const container = qs('deviceCardGrid');
  const devices = getFilteredDevices(data);
  container.innerHTML = devices.map((d) => `
    <article class="device-overview-card ${statusClass(d)} ${state.selectedDeviceId === d.deviceId ? 'selected' : ''}" data-device-id="${escapeHtml(d.deviceId)}">
      <div class="device-card-top">
        <div class="device-card-id mono">${escapeHtml(d.deviceId)}</div>
        <div class="status-dot ${statusClass(d)}">${escapeHtml(statusLabel(d))}</div>
      </div>
      <div class="device-card-meta">
        <div class="device-card-kv"><div class="label">Zuletzt</div><div class="value">${escapeHtml(fmt(d.lastSeen))}</div></div>
        <div class="device-card-kv"><div class="label">Batterie</div><div class="value">${escapeHtml(fmt(d.battery))}</div></div>
      </div>
      <div class="device-card-bottom">
        <div class="device-card-kv"><div class="label">Modus</div><div class="value">${escapeHtml(fmt(d.state))}</div></div>
        <div class="device-card-kv"><div class="label">Event</div><div class="value">${escapeHtml(fmt(d.lastEvent))}</div></div>
        <div class="device-card-kv"><div class="label">Gateway</div><div class="value">${escapeHtml(fmt(d.lastGateway))}</div></div>
        <div class="device-card-kv"><div class="label">Profil</div><div class="value">${escapeHtml(fmt(d.profile))}</div></div>
      </div>
    </article>
  `).join('') || '<div class="empty-card-grid">Noch keine Geräte sichtbar.</div>';
  container.querySelectorAll('[data-device-id]').forEach((card) => {
    card.addEventListener('click', () => selectDevice(card.dataset.deviceId));
    card.addEventListener('dblclick', () => selectDevice(card.dataset.deviceId, true));
  });
}

function renderDeviceTable(data) {
  const tbody = qs('deviceTable');
  const rows = getFilteredDevices(data)
    .map((d) => `
      <tr data-device-id="${escapeHtml(d.deviceId)}">
        <td class="mono">${escapeHtml(d.deviceId)}</td>
        <td><span class="badge ${statusClass(d) === 'offline' ? 'danger' : statusClass(d) === 'alert' ? 'warn' : 'ok'}">${escapeHtml(fmt(d.state))}</span></td>
        <td>${escapeHtml(fmt(d.battery))}</td>
        <td>${escapeHtml(fmt(d.lastGateway))}</td>
        <td>${escapeHtml(fmt(d.lastSeen))}</td>
      </tr>
    `)
    .join('');

  tbody.innerHTML = rows || '<tr><td colspan="5" class="muted">Keine Geräte.</td></tr>';
  tbody.querySelectorAll('tr[data-device-id]').forEach((tr) => {
    tr.addEventListener('click', () => selectDevice(tr.dataset.deviceId));
  });
}

function renderDeviceDetail() {
  const device = getSelectedDevice();
  if (!device) {
    qs('deviceDetail').innerHTML = 'Bitte Gerät auswählen.';
    return;
  }
  qs('deviceDetail').innerHTML = `
    <div class="detail-grid">
      <div><strong>ID:</strong> <span class="mono">${escapeHtml(device.deviceId)}</span></div>
      <div><strong>State:</strong> ${escapeHtml(fmt(device.state))}</div>
      <div><strong>Batterie:</strong> ${escapeHtml(fmt(device.battery))}</div>
      <div><strong>Profil:</strong> ${escapeHtml(fmt(device.profile))}</div>
      <div><strong>Gateway:</strong> ${escapeHtml(fmt(device.lastGateway))}</div>
      <div><strong>Pfad:</strong> ${escapeHtml(fmt(device.lastKnownPath))}</div>
      <div><strong>Wi-Fi bekannt:</strong> ${escapeHtml(fmt(device.wifiKnown))}</div>
      <div><strong>BLE gesehen:</strong> ${escapeHtml(fmt(device.bleSeen))}</div>
      <div><strong>LoRa 433:</strong> ${escapeHtml(radioLine('433', device.radioStats?.band433 || {}))}</div>
      <div><strong>LoRa 868:</strong> ${escapeHtml(radioLine('868', device.radioStats?.band868 || {}))}</div>
      <div><strong>Fallback Funk:</strong> ${escapeHtml(radioLine('Any', device.radioStats?.any || {}))}</div>
      <div><strong>Letzte Position:</strong> ${device.location ? `${escapeHtml(device.location.lat)}, ${escapeHtml(device.location.lon)} (${escapeHtml(device.location.source || 'unknown')})` : '—'}</div>
      <div class="detail-span"><strong>Letzter Status:</strong><pre class="mono">${escapeHtml(toJson(device.status || {}))}</pre></div>
    </div>
  `;
}

function renderSelects() {
  const html = getDevices().map((d) => `<option value="${escapeHtml(d.deviceId)}">${escapeHtml(d.deviceId)}</option>`).join('');
  qs('presetDevice').innerHTML = html || '<option value="">Kein Gerät</option>';
  if (!state.selectedDeviceId && getDevices()[0]) state.selectedDeviceId = getDevices()[0].deviceId;
  if (state.selectedDeviceId) qs('presetDevice').value = state.selectedDeviceId;
  qs('selectedDeviceMini').textContent = state.selectedDeviceId || 'Kein Gerät gewählt';
  updateCommandPreview();
}

function renderCommandButtons() {
  qs('commandButtons').innerHTML = Object.entries(PRESET_DEFINITIONS).map(([key, value]) => `
    <button class="ghost-btn cmd-btn" data-preset="${key}">${escapeHtml(value.label)}</button>
  `).join('');
  document.querySelectorAll('.cmd-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      qs('presetSelect').value = btn.dataset.preset;
      loadPresetDefaults();
    });
  });
}

function getDefaultParams(preset) {
  return structuredClone(PRESET_DEFINITIONS[preset]?.params || {});
}

function buildManualPayload(preset, deviceId) {
  const def = PRESET_DEFINITIONS[preset] || PRESET_DEFINITIONS.requestStatus;
  return {
    protocolVersion: 'v1',
    messageId: `manual-${Date.now()}`,
    timestamp: new Date().toISOString(),
    source: 'admin-panel',
    target: deviceId,
    requiresAck: true,
    priority: 'normal',
    ttl: 60,
    commandId: def.commandId,
    params: getDefaultParams(preset),
  };
}

function loadPresetDefaults() {
  const preset = qs('presetSelect').value;
  qs('presetParams').value = toJson(getDefaultParams(preset));
  const deviceId = qs('presetDevice').value || '<deviceId>';
  qs('rawTopic').value = `dogytag/${deviceId}/cmd`;
  qs('rawPayload').value = toJson(buildManualPayload(preset, deviceId));
  updateCommandPreview();
}

function renderLogs() {
  const allAcks = getDevices().flatMap((d) => (d.acks || []).map((ack) => ({ deviceId: d.deviceId, ...ack })))
    .sort((a, b) => String(b.at).localeCompare(String(a.at)));
  qs('ackList').innerHTML = allAcks.slice(0, 60).map((item) => `
    <div class="log-item">
      <div><strong class="mono">${escapeHtml(item.deviceId)}</strong> · ${escapeHtml(item.at)}</div>
      <pre class="mono">${escapeHtml(toJson(item.payload))}</pre>
    </div>
  `).join('') || '<div class="muted">Noch keine ACKs.</div>';

  const allEvents = getDevices().flatMap((d) => [
    ...(d.events || []).map((event) => ({ type: 'event', deviceId: d.deviceId, ...event })),
    ...(d.logs || []).map((log) => ({ type: 'log', deviceId: d.deviceId, ...log })),
  ]).sort((a, b) => String(b.at).localeCompare(String(a.at)));

  qs('eventList').innerHTML = allEvents.slice(0, 60).map((item) => `
    <div class="log-item">
      <div><strong class="mono">${escapeHtml(item.deviceId)}</strong> · ${escapeHtml(item.type)} · ${escapeHtml(item.at)}</div>
      <pre class="mono">${escapeHtml(toJson(item.payload))}</pre>
    </div>
  `).join('') || '<div class="muted">Noch keine Events / Logs.</div>';

  qs('sentList').innerHTML = state.sent.slice(0, 60).map((item) => `
    <div class="log-item">
      <div>${escapeHtml(item.at)} · <strong class="mono">${escapeHtml(item.topic)}</strong></div>
      <pre class="mono">${escapeHtml(toJson(item.payload))}</pre>
    </div>
  `).join('') || '<div class="muted">Noch keine gesendeten Kommandos.</div>';
}

function renderGateways(data) {
  qs('gatewayCards').innerHTML = data.gateways.map((g) => `
    <div class="detail-card">
      <div><strong class="mono">${escapeHtml(g.gatewayId)}</strong> <span class="badge ${g.online ? 'ok' : 'danger'}">${g.online ? 'online' : 'offline'}</span></div>
      <div><strong>Last seen:</strong> ${escapeHtml(fmt(g.lastSeen))}</div>
      <div><strong>Status:</strong><pre class="mono">${escapeHtml(toJson(g.status || {}))}</pre></div>
      <div><strong>Forwarded:</strong><pre class="mono">${escapeHtml(toJson((g.forwarded || []).slice(0, 8)))}</pre></div>
    </div>
  `).join('') || '<div class="muted">Keine Gateways sichtbar.</div>';
}

function renderRaw(data) {
  qs('rawList').innerHTML = data.rawMessages.slice(0, 120).map((m) => `
    <div class="log-item">
      <div>${escapeHtml(m.at)} · <strong class="mono">${escapeHtml(m.topic)}</strong></div>
      <pre class="mono">${escapeHtml(toJson(m.payload))}</pre>
    </div>
  `).join('') || '<div class="muted">Noch keine Roh-MQTT-Nachrichten.</div>';
}

function renderUiLinks(data) {
  qs('linkDashboard').href = data.uiLinks.dashboard;
  qs('linkMap').href = data.uiLinks.map;
  qs('linkEvents').href = data.uiLinks.events;
  qs('linkRaw').href = data.uiLinks.raw;
}

function updateCommandPreview() {
  const deviceId = qs('presetDevice')?.value || state.selectedDeviceId || '<deviceId>';
  qs('commandTopicPreview').textContent = `dogytag/${deviceId}/cmd`;
}

function renderAll(data) {
  state.data = data;
  renderBroker(data.broker);
  renderStats(data);
  renderDeviceCards(data);
  renderDeviceTable(data);
  renderSelects();
  renderCommandButtons();
  renderDeviceDetail();
  renderLogs();
  renderGateways(data);
  renderRaw(data);
  renderUiLinks(data);
}

async function loadState() {
  const data = await api('/api/state');
  renderAll(data);
  if (!qs('presetParams').value.trim()) loadPresetDefaults();
}

function connectWs() {
  const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
  state.ws = new WebSocket(`${protocol}://${location.host}`);
  state.ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.type === 'state') renderAll(msg.payload);
    if (msg.type === 'raw' && state.data) {
      state.data.rawMessages.unshift(msg.payload);
      state.data.rawMessages = state.data.rawMessages.slice(0, 150);
      renderRaw(state.data);
      qs('statRaw').textContent = state.data.rawMessages.length;
    }
    if (msg.type === 'sent') {
      state.sent.unshift(msg.payload);
      state.sent = state.sent.slice(0, 150);
      renderLogs();
    }
  };
  state.ws.onclose = () => setTimeout(connectWs, 1500);
}

async function sendPreset() {
  const deviceId = qs('presetDevice').value;
  const preset = qs('presetSelect').value;
  const params = JSON.parse(qs('presetParams').value || '{}');
  const result = await api('/api/command/preset', {
    method: 'POST',
    body: JSON.stringify({ deviceId, preset, params }),
  });
  state.sent.unshift(result.sent);
  state.sent = state.sent.slice(0, 150);
  renderLogs();
}

async function sendRaw() {
  const topic = qs('rawTopic').value.trim();
  const payload = JSON.parse(qs('rawPayload').value || '{}');
  const qos = Number(qs('rawQos').value || 0);
  const retain = qs('rawRetain').checked;
  const result = await api('/api/command', {
    method: 'POST',
    body: JSON.stringify({ topic, payload, qos, retain }),
  });
  state.sent.unshift(result.sent);
  state.sent = state.sent.slice(0, 150);
  renderLogs();
}

async function sendQuickPreset(preset) {
  const deviceId = state.selectedDeviceId || qs('presetDevice').value;
  if (!deviceId) {
    alert('Bitte zuerst ein Gerät auswählen.');
    return;
  }
  qs('presetDevice').value = deviceId;
  qs('presetSelect').value = preset;
  loadPresetDefaults();
  await sendPreset();
}

function bindUi() {
  document.querySelectorAll('.nav-btn').forEach((btn) => btn.addEventListener('click', () => setActiveView(btn.dataset.view)));
  qs('refreshBtn').addEventListener('click', loadState);
  qs('jumpControlBtn').addEventListener('click', () => setActiveView('control'));
  qs('jumpControlBtn2')?.addEventListener('click', () => setActiveView('control'));
  qs('sendPresetBtn').addEventListener('click', async () => { try { await sendPreset(); } catch (err) { alert(err.message); } });
  qs('sendRawBtn').addEventListener('click', async () => { try { await sendRaw(); } catch (err) { alert(err.message); } });
  qs('loadDefaultsBtn').addEventListener('click', loadPresetDefaults);
  qs('deviceFilter').addEventListener('input', () => state.data && renderDeviceTable(state.data));
  qs('presetDevice').addEventListener('change', (e) => selectDevice(e.target.value));
  qs('presetSelect').addEventListener('change', loadPresetDefaults);
  document.querySelectorAll('.quick-action').forEach((btn) => btn.addEventListener('click', async () => {
    try { await sendQuickPreset(btn.dataset.preset); } catch (err) { alert(err.message); }
  }));
}

bindUi();
loadState().catch((err) => console.error(err));
connectWs();
