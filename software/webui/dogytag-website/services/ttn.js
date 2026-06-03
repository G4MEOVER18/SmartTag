'use strict';
const fetch = require('node-fetch');

// TTN-Konfiguration über Umgebungsvariablen:
//   TTN_SERVER=eu1.cloud.thethings.network
//   TTN_APP_ID=dogytag-v1
//   TTN_API_KEY=YOUR_TTN_API_KEY
const BASE = `https://${process.env.TTN_SERVER}/api/v3`;
const APP_ID = process.env.TTN_APP_ID || 'dogytag-v1';

function headers() {
  return {
    'Authorization': `Bearer ${process.env.TTN_API_KEY}`,
    'Content-Type': 'application/json'
  };
}

async function ttnRequest(method, path, body) {
  const url = `${BASE}${path}`;
  const opts = { method, headers: headers() };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(url, opts);
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = { raw: text }; }
  if (!res.ok) {
    const err = new Error(`TTN ${method} ${path} → ${res.status}: ${text}`);
    err.status = res.status;
    err.ttn = json;
    throw err;
  }
  return json;
}

/**
 * Gerät in TTN registrieren (OTAA)
 * @param {object} p - { deviceId, devEui, appEui, appKey, name }
 */
async function registerDevice({ deviceId, devEui, appEui = '0000000000000000', appKey, name }) {
  const devId = deviceId.toLowerCase().replace(/[^a-z0-9-]/g, '-');

  // Identity Server
  await ttnRequest('POST', `/applications/${APP_ID}/devices`, {
    end_device: {
      ids: {
        device_id: devId,
        dev_eui: devEui.toUpperCase().replace(/:/g, ''),
        join_eui: appEui.toUpperCase().replace(/:/g, '')
      },
      name: name || deviceId,
      lorawan_version: 'MAC_V1_0_3',
      lorawan_phy_version: 'PHY_V1_0_3_REV_A',
      frequency_plan_id: 'EU_863_870_TTN',
      supports_join: true
    },
    field_mask: {
      paths: ['name', 'lorawan_version', 'lorawan_phy_version', 'frequency_plan_id', 'supports_join']
    }
  });

  // Network Server
  await ttnRequest('PUT', `/ns/applications/${APP_ID}/devices/${devId}`, {
    end_device: {
      ids: { device_id: devId, dev_eui: devEui.toUpperCase(), join_eui: appEui.toUpperCase() },
      lorawan_version: 'MAC_V1_0_3',
      lorawan_phy_version: 'PHY_V1_0_3_REV_A',
      frequency_plan_id: 'EU_863_870_TTN',
      supports_join: true,
      mac_settings: { rx2_data_rate_index: 3 }  // SF9
    },
    field_mask: { paths: ['lorawan_version', 'lorawan_phy_version', 'frequency_plan_id', 'supports_join', 'mac_settings'] }
  });

  // Join Server (AppKey)
  await ttnRequest('PUT', `/js/applications/${APP_ID}/devices/${devId}`, {
    end_device: {
      ids: { device_id: devId, dev_eui: devEui.toUpperCase(), join_eui: appEui.toUpperCase() },
      network_server_address: process.env.TTN_SERVER,
      application_server_address: process.env.TTN_SERVER,
      root_keys: {
        app_key: { key: appKey.toUpperCase().replace(/:/g, '') }
      }
    },
    field_mask: { paths: ['network_server_address', 'application_server_address', 'root_keys'] }
  });

  // Application Server
  await ttnRequest('PUT', `/as/applications/${APP_ID}/devices/${devId}`, {
    end_device: {
      ids: { device_id: devId, dev_eui: devEui.toUpperCase(), join_eui: appEui.toUpperCase() }
    },
    field_mask: { paths: ['ids'] }
  });

  return { ok: true, ttn_dev_id: devId };
}

async function getDevice(devId) {
  return ttnRequest('GET', `/applications/${APP_ID}/devices/${devId}`);
}

async function deleteDevice(devId) {
  // Delete from all servers
  for (const srv of ['as', 'js', 'ns']) {
    try { await ttnRequest('DELETE', `/${srv}/applications/${APP_ID}/devices/${devId}`); } catch {}
  }
  await ttnRequest('DELETE', `/applications/${APP_ID}/devices/${devId}`);
  return { ok: true };
}

async function resetSession(devId) {
  return ttnRequest('DELETE', `/ns/applications/${APP_ID}/devices/${devId}/session`);
}

module.exports = { registerDevice, getDevice, deleteDevice, resetSession };
