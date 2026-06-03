const state = {
  selectedMessageId: null,
  selectedDeviceId: "",
  messages: [],
  categories: [],
  deviceMap: new Map(),
  map: null,
  markers: new Map(),
};

function esc(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, options);
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`${response.status} ${response.statusText}: ${text}`);
  }
  return response.json();
}

function getCategoryOptionsHtml(includeEmpty = true) {
  const options = [];
  if (includeEmpty) options.push('<option value="">Keine</option>');
  for (const cat of state.categories) {
    options.push(`<option value="${cat.id}">${esc(cat.name)}</option>`);
  }
  return options.join("");
}

function statusClass(status) {
  if (status === "online") return "online";
  if (status === "stale") return "stale";
  return "offline";
}

function ensureMap() {
  if (state.map) return;
  state.map = L.map("map").setView([47.3769, 8.5417], 8);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap",
  }).addTo(state.map);
}

async function loadHealth() {
  const data = await fetchJson("/api/health");
  document.getElementById("healthBox").textContent = `OK · ${data.mqtt_host}:${data.mqtt_port} · ${data.mqtt_topic}`;
  document.getElementById("mqttEndpoint").textContent = `${data.mqtt_host}:${data.mqtt_port}`;
}

async function loadStats() {
  const data = await fetchJson("/api/stats");
  document.getElementById("totalMessages").textContent = data.total_messages;
  document.getElementById("uncategorizedMessages").textContent = data.uncategorized_messages;
}

async function loadCategories() {
  state.categories = await fetchJson("/api/categories");
  document.getElementById("categoryFilter").innerHTML =
    `<option value="">Alle</option>${state.categories.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}`;
  document.getElementById("ruleCategory").innerHTML = getCategoryOptionsHtml(false);
  document.getElementById("messageAssignCategory").innerHTML = getCategoryOptionsHtml(true);

  document.getElementById("categoryList").innerHTML = state.categories.map(cat => `
    <div class="list-item">
      <div class="list-item-main">
        <span class="color-dot" style="background:${esc(cat.color)}"></span>
        <div>
          <strong>${esc(cat.name)}</strong>
          <div class="muted">${esc(cat.description || "Keine Beschreibung")}</div>
          <div class="muted">${cat.message_count} Nachricht(en)</div>
        </div>
      </div>
      <div class="button-row compact">
        <button class="secondary" data-edit-category="${cat.id}">Bearbeiten</button>
        <button class="danger" data-delete-category="${cat.id}">Löschen</button>
      </div>
    </div>
  `).join("");
}

async function loadRules() {
  const rules = await fetchJson("/api/topic-rules");
  document.getElementById("rulesList").innerHTML = rules.map(rule => `
    <div class="list-item">
      <div class="list-item-main">
        <span class="color-dot" style="background:${esc(rule.category_color)}"></span>
        <div>
          <strong>${esc(rule.pattern)}</strong>
          <div class="muted">→ ${esc(rule.category_name)}</div>
        </div>
      </div>
      <div class="button-row compact">
        <button class="danger" data-delete-rule="${rule.id}">Löschen</button>
      </div>
    </div>
  `).join("");
}

function renderTreeNode(name, node, fullPath = "") {
  const currentPath = fullPath ? `${fullPath}/${name}` : name;
  const children = Object.entries(node || {});
  return `
    <details class="tree-node">
      <summary data-topic="${esc(currentPath)}">${esc(name)}</summary>
      ${children.length ? `<div class="tree-children">${children.map(([childName, childNode]) => renderTreeNode(childName, childNode, currentPath)).join("")}</div>` : ""}
    </details>
  `;
}

async function loadTopicTree() {
  const tree = await fetchJson("/api/topic-tree");
  document.getElementById("topicTree").innerHTML =
    Object.entries(tree).map(([name, node]) => renderTreeNode(name, node, "")).join("") ||
    '<div class="muted">Noch keine Topics vorhanden.</div>';
}

async function loadEvents() {
  const url = state.selectedDeviceId ? `/api/events?device_id=${encodeURIComponent(state.selectedDeviceId)}&limit=50` : "/api/events?limit=50";
  const events = await fetchJson(url);
  document.getElementById("eventsList").innerHTML = events.map(evt => `
    <div class="event-item ${esc((evt.severity || "info").toLowerCase())}">
      <div class="event-head">
        <strong>${esc(evt.device_id)}</strong>
        <span>${esc(evt.received_at)}</span>
      </div>
      <div class="event-body">
        <span class="event-type">${esc(evt.event_type)}</span>
        <span class="event-severity">${esc(evt.severity)}</span>
      </div>
    </div>
  `).join("") || '<div class="muted">Keine Events vorhanden.</div>';
}

async function loadDevices() {
  const devices = await fetchJson("/api/devices");
  state.deviceMap.clear();
  for (const device of devices) state.deviceMap.set(device.device_id, device);

  document.getElementById("deviceCards").innerHTML = devices.map(device => `
    <button class="device-card ${statusClass(device.online_state)} ${state.selectedDeviceId === device.device_id ? "active" : ""}" data-device="${esc(device.device_id)}">
      <div class="device-card-top">
        <strong>${esc(device.device_id)}</strong>
        <span class="state-pill ${statusClass(device.online_state)}">${esc(device.online_state)}</span>
      </div>
      <div class="device-card-grid">
        <div><span>Zuletzt</span><strong>${esc(device.last_seen || "-")}</strong></div>
        <div><span>Batterie</span><strong>${device.last_battery ?? "-"}</strong></div>
        <div><span>Modus</span><strong>${esc(device.last_mode || "-")}</strong></div>
        <div><span>Event</span><strong>${esc(device.last_event_type || "-")}</strong></div>
      </div>
    </button>
  `).join("") || '<div class="muted">Noch keine Geräte erkannt.</div>';
}

async function loadDeviceDetails() {
  if (!state.selectedDeviceId) {
    document.getElementById("selectedDeviceLabel").textContent = "Kein Gerät ausgewählt";
    document.getElementById("deviceDetails").innerHTML = '<div class="muted">Klicke oben auf eine Gerätekarte.</div>';
    return;
  }
  const data = await fetchJson(`/api/device-state?device_id=${encodeURIComponent(state.selectedDeviceId)}`);
  document.getElementById("selectedDeviceLabel").textContent = data.device_id;

  const blocks = [
    ["Status", data.last_status_json],
    ["Telemetry", data.last_telemetry_json],
    ["GPS", data.last_gps_json],
    ["Event", data.last_event_json],
    ["LoRa", data.last_lora_json],
    ["BLE", data.last_ble_json],
    ["WiFi", data.last_wifi_json],
  ];

  document.getElementById("deviceDetails").innerHTML = `
    <div class="device-summary-grid">
      <div><span>Online-State</span><strong>${esc(data.online_state)}</strong></div>
      <div><span>Last Seen</span><strong>${esc(data.last_seen || "-")}</strong></div>
      <div><span>Batterie</span><strong>${data.last_battery ?? "-"}</strong></div>
      <div><span>Modus</span><strong>${esc(data.last_mode || "-")}</strong></div>
      <div><span>Latitude</span><strong>${data.last_lat ?? "-"}</strong></div>
      <div><span>Longitude</span><strong>${data.last_lon ?? "-"}</strong></div>
      <div><span>Accuracy</span><strong>${data.last_accuracy ?? "-"}</strong></div>
      <div><span>Event</span><strong>${esc(data.last_event_type || "-")}</strong></div>
    </div>
    <div class="detail-blocks">
      ${blocks.map(([title, payload]) => `
        <div class="detail-block">
          <h3>${esc(title)}</h3>
          <pre>${esc(payload ? JSON.stringify(payload, null, 2) : "Keine Daten")}</pre>
        </div>
      `).join("")}
    </div>
  `;
}

async function loadMap() {
  ensureMap();
  const points = await fetchJson("/api/map-points");
  const bounds = [];
  const seen = new Set();

  for (const point of points) {
    seen.add(point.device_id);
    const key = point.device_id;
    const html = `
      <strong>${esc(point.device_id)}</strong><br>
      Status: ${esc(point.online_state)}<br>
      Letzter GPS-Fix: ${esc(point.last_seen || "-")}<br>
      Batterie: ${point.last_battery ?? "-"}<br>
      Modus: ${esc(point.last_mode || "-")}<br>
      Event: ${esc(point.last_event_type || "-")}
    `;
    const latlng = [point.last_lat, point.last_lon];
    bounds.push(latlng);

    if (state.markers.has(key)) {
      const marker = state.markers.get(key);
      marker.setLatLng(latlng).bindPopup(html);
    } else {
      const marker = L.marker(latlng).bindPopup(html).addTo(state.map);
      state.markers.set(key, marker);
    }
  }

  for (const [deviceId, marker] of state.markers.entries()) {
    if (!seen.has(deviceId)) {
      state.map.removeLayer(marker);
      state.markers.delete(deviceId);
    }
  }

  if (bounds.length) {
    state.map.fitBounds(bounds, { padding: [30, 30] });
  }
}

function selectedFiltersQuery() {
  const params = new URLSearchParams();
  const topic = document.getElementById("topicFilter").value.trim();
  const search = document.getElementById("searchFilter").value.trim();
  const categoryId = document.getElementById("categoryFilter").value.trim();
  const limit = document.getElementById("limitFilter").value;

  params.set("limit", limit);
  if (topic) params.set("topic", topic);
  if (search) params.set("search", search);
  if (categoryId) params.set("category_id", categoryId);
  if (state.selectedDeviceId) params.set("device", state.selectedDeviceId);
  return params.toString();
}

async function loadMessages() {
  state.messages = await fetchJson(`/api/messages?${selectedFiltersQuery()}`);
  document.getElementById("messagesList").innerHTML = state.messages.map(msg => `
    <div class="message-card ${state.selectedMessageId === msg.id ? 'active' : ''}" data-message-id="${msg.id}">
      <div class="message-head">
        <code>${esc(msg.topic)}</code>
        <span class="message-time">${esc(msg.received_at)}</span>
      </div>
      <div class="message-subhead">
        ${msg.category_name ? `<span class="category-pill" style="border-color:${esc(msg.category_color)};color:${esc(msg.category_color)}">${esc(msg.category_name)}</span>` : '<span class="category-pill uncategorized">Ohne Kategorie</span>'}
        <span class="muted">QoS ${msg.qos}</span>
        <span class="muted">${msg.retained ? "retained" : "live"}</span>
      </div>
      <div class="message-preview">${esc((msg.payload_text || "").slice(0, 260))}</div>
    </div>
  `).join("") || '<div class="muted">Keine Nachrichten passend zum Filter.</div>';

  if (state.selectedMessageId) {
    const match = state.messages.find(m => m.id === state.selectedMessageId);
    if (match) renderSelectedMessage(match);
  }
}

function renderSelectedMessage(msg) {
  if (!msg) {
    document.getElementById("messageMeta").textContent = "Noch keine Nachricht ausgewählt.";
    document.getElementById("payloadView").textContent = "";
    document.getElementById("messageAssignCategory").value = "";
    return;
  }
  document.getElementById("messageMeta").innerHTML = `
    <div><strong>Topic:</strong> <code>${esc(msg.topic)}</code></div>
    <div><strong>Zeit:</strong> ${esc(msg.received_at)}</div>
    <div><strong>QoS:</strong> ${esc(msg.qos)} · <strong>Retained:</strong> ${msg.retained ? "Ja" : "Nein"}</div>
  `;
  document.getElementById("messageAssignCategory").value = msg.category_id || "";
  document.getElementById("payloadView").textContent = msg.payload_json || msg.payload_text || "";
}

async function assignSelectedMessageCategory() {
  if (!state.selectedMessageId) {
    alert("Bitte zuerst eine Nachricht auswählen.");
    return;
  }
  const categoryId = document.getElementById("messageAssignCategory").value;
  await fetchJson(`/api/messages/${state.selectedMessageId}/category`, {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({category_id: categoryId ? Number(categoryId) : null}),
  });
  await refreshAll();
}

async function handleCategoryForm(event) {
  event.preventDefault();
  const id = document.getElementById("categoryId").value;
  const payload = {
    name: document.getElementById("categoryName").value.trim(),
    color: document.getElementById("categoryColor").value,
    description: document.getElementById("categoryDescription").value.trim(),
  };
  await fetchJson(id ? `/api/categories/${id}` : "/api/categories", {
    method: id ? "PUT" : "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify(payload),
  });
  document.getElementById("categoryId").value = "";
  document.getElementById("categoryName").value = "";
  document.getElementById("categoryColor").value = "#2563eb";
  document.getElementById("categoryDescription").value = "";
  await refreshAll();
}

async function handleRuleForm(event) {
  event.preventDefault();
  const payload = {
    pattern: document.getElementById("rulePattern").value.trim(),
    category_id: Number(document.getElementById("ruleCategory").value),
  };
  await fetchJson("/api/topic-rules", {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify(payload),
  });
  document.getElementById("rulePattern").value = "";
  await refreshAll();
}

async function reclassifyAll() {
  if (!confirm("Alle vorhandenen Nachrichten anhand der aktuellen Regeln neu kategorisieren?")) return;
  await fetchJson("/api/reclassify", {method: "POST"});
  await refreshAll();
}

function clearFilters() {
  document.getElementById("topicFilter").value = "";
  document.getElementById("searchFilter").value = "";
  document.getElementById("categoryFilter").value = "";
  document.getElementById("limitFilter").value = "200";
  state.selectedDeviceId = "";
}

async function handleDocumentClick(event) {
  const deviceCard = event.target.closest("[data-device]");
  if (deviceCard) {
    state.selectedDeviceId = deviceCard.dataset.device || "";
    await refreshSelectionViews();
    return;
  }

  const topicNode = event.target.closest("summary[data-topic]");
  if (topicNode) {
    document.getElementById("topicFilter").value = topicNode.dataset.topic || "";
    await loadMessages();
    return;
  }

  const messageCard = event.target.closest("[data-message-id]");
  if (messageCard) {
    state.selectedMessageId = Number(messageCard.dataset.messageId);
    const msg = state.messages.find(m => m.id === state.selectedMessageId);
    renderSelectedMessage(msg);
    await loadMessages();
    return;
  }

  const editBtn = event.target.closest("[data-edit-category]");
  if (editBtn) {
    const cat = state.categories.find(c => c.id === Number(editBtn.dataset.editCategory));
    if (cat) {
      document.getElementById("categoryId").value = cat.id;
      document.getElementById("categoryName").value = cat.name;
      document.getElementById("categoryColor").value = cat.color;
      document.getElementById("categoryDescription").value = cat.description || "";
    }
    return;
  }

  const deleteCategoryBtn = event.target.closest("[data-delete-category]");
  if (deleteCategoryBtn) {
    if (!confirm("Kategorie wirklich löschen?")) return;
    await fetchJson(`/api/categories/${Number(deleteCategoryBtn.dataset.deleteCategory)}`, {method: "DELETE"});
    await refreshAll();
    return;
  }

  const deleteRuleBtn = event.target.closest("[data-delete-rule]");
  if (deleteRuleBtn) {
    if (!confirm("Regel wirklich löschen?")) return;
    await fetchJson(`/api/topic-rules/${Number(deleteRuleBtn.dataset.deleteRule)}`, {method: "DELETE"});
    await refreshAll();
  }
}

async function refreshSelectionViews() {
  await loadDevices();
  await loadEvents();
  await loadDeviceDetails();
  await loadMessages();
}

async function refreshAll() {
  await Promise.all([
    loadHealth(),
    loadStats(),
    loadCategories(),
    loadRules(),
    loadTopicTree(),
    loadMap(),
  ]);
  await refreshSelectionViews();
}

document.getElementById("refreshBtn").addEventListener("click", refreshAll);
document.getElementById("clearFiltersBtn").addEventListener("click", async () => {
  clearFilters();
  await refreshAll();
});
document.getElementById("reclassifyBtn").addEventListener("click", reclassifyAll);
document.getElementById("categoryForm").addEventListener("submit", handleCategoryForm);
document.getElementById("ruleForm").addEventListener("submit", handleRuleForm);
document.getElementById("assignCategoryBtn").addEventListener("click", assignSelectedMessageCategory);
document.getElementById("categoryResetBtn").addEventListener("click", () => {
  document.getElementById("categoryId").value = "";
  document.getElementById("categoryName").value = "";
  document.getElementById("categoryColor").value = "#2563eb";
  document.getElementById("categoryDescription").value = "";
});
document.getElementById("topicFilter").addEventListener("change", loadMessages);
document.getElementById("searchFilter").addEventListener("change", loadMessages);
document.getElementById("categoryFilter").addEventListener("change", loadMessages);
document.getElementById("limitFilter").addEventListener("change", loadMessages);
document.addEventListener("click", (event) => { handleDocumentClick(event).catch(console.error); });

refreshAll().catch(err => {
  console.error(err);
  document.getElementById("healthBox").textContent = `Fehler: ${err.message}`;
});

setInterval(() => {
  loadStats().catch(console.error);
  loadMap().catch(console.error);
  refreshSelectionViews().catch(console.error);
}, 7000);
