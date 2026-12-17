#!/usr/bin/env python3
import json
import os
import sqlite3
import threading
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import paho.mqtt.client as mqtt
from flask import Flask, jsonify, render_template, request

APP_DIR = Path(__file__).resolve().parent
DB_PATH = Path(os.getenv("MQTT_WEBUI_DB", APP_DIR / "mqtt_webui.db"))
# MQTT-Verbindungsparameter über Umgebungsvariablen konfigurieren:
#   MQTT_HOST=your-broker-host-or-ip
#   MQTT_PORT=1883
#   MQTT_USERNAME=your-user
#   MQTT_PASSWORD=your-password
MQTT_HOST = os.getenv("MQTT_HOST", "127.0.0.1")
MQTT_PORT = int(os.getenv("MQTT_PORT", "1883"))
MQTT_USERNAME = os.getenv("MQTT_USERNAME", "")
MQTT_PASSWORD = os.getenv("MQTT_PASSWORD", "")
MQTT_TOPIC = os.getenv("MQTT_TOPIC", "dogytag/#")
MQTT_CLIENT_ID = os.getenv("MQTT_CLIENT_ID", "mqtt-webui-v3")
MQTT_KEEPALIVE = int(os.getenv("MQTT_KEEPALIVE", "60"))
WEBUI_HOST = os.getenv("WEBUI_HOST", "0.0.0.0")
WEBUI_PORT = int(os.getenv("WEBUI_PORT", "8088"))
WEBUI_SECRET = os.getenv("WEBUI_SECRET", "change-me")
MAX_TOPICS_TREE = int(os.getenv("MAX_TOPICS_TREE", "3000"))

app = Flask(__name__)
app.config["SECRET_KEY"] = WEBUI_SECRET
db_lock = threading.Lock()


def utc_now_iso() -> str:
    return datetime.now(UTC).isoformat()


def parse_iso_to_epoch(value: str | None) -> int | None:
    if not value:
        return None
    try:
        return int(datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp())
    except Exception:
        return None


def get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with db_lock:
        conn = get_db()
        try:
            conn.executescript(
                """
                PRAGMA journal_mode=WAL;

                CREATE TABLE IF NOT EXISTS messages (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    topic TEXT NOT NULL,
                    payload_text TEXT NOT NULL,
                    payload_json TEXT,
                    received_at TEXT NOT NULL,
                    retained INTEGER NOT NULL DEFAULT 0,
                    qos INTEGER NOT NULL DEFAULT 0,
                    category_id INTEGER,
                    source TEXT NOT NULL DEFAULT 'mqtt',
                    FOREIGN KEY (category_id) REFERENCES categories(id)
                );

                CREATE TABLE IF NOT EXISTS categories (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL UNIQUE,
                    color TEXT NOT NULL DEFAULT '#2563eb',
                    description TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS topic_rules (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    pattern TEXT NOT NULL UNIQUE,
                    category_id INTEGER NOT NULL,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (category_id) REFERENCES categories(id)
                );

                CREATE TABLE IF NOT EXISTS device_state (
                    device_id TEXT PRIMARY KEY,
                    last_seen TEXT,
                    online_state TEXT NOT NULL DEFAULT 'unknown',
                    last_status_json TEXT,
                    last_telemetry_json TEXT,
                    last_gps_json TEXT,
                    last_event_json TEXT,
                    last_lora_json TEXT,
                    last_ble_json TEXT,
                    last_wifi_json TEXT,
                    last_battery REAL,
                    last_mode TEXT,
                    last_lat REAL,
                    last_lon REAL,
                    last_accuracy REAL,
                    last_event_type TEXT,
                    last_event_severity TEXT,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    device_id TEXT NOT NULL,
                    event_type TEXT NOT NULL,
                    severity TEXT NOT NULL DEFAULT 'info',
                    payload_json TEXT NOT NULL,
                    received_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_messages_topic ON messages(topic);
                CREATE INDEX IF NOT EXISTS idx_messages_received_at ON messages(received_at DESC);
                CREATE INDEX IF NOT EXISTS idx_messages_category_id ON messages(category_id);
                CREATE INDEX IF NOT EXISTS idx_topic_rules_pattern ON topic_rules(pattern);
                CREATE INDEX IF NOT EXISTS idx_events_device_id ON events(device_id);
                CREATE INDEX IF NOT EXISTS idx_events_received_at ON events(received_at DESC);
                """
            )
            conn.commit()
        finally:
            conn.close()


def row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    return {k: row[k] for k in row.keys()}


def topic_matches_pattern(topic: str, pattern: str) -> bool:
    topic_parts = topic.split("/")
    pattern_parts = pattern.split("/")

    for idx, part in enumerate(pattern_parts):
        if part == "#":
            return True
        if idx >= len(topic_parts):
            return False
        if part == "+":
            continue
        if part != topic_parts[idx]:
            return False

    return len(topic_parts) == len(pattern_parts)


def resolve_category_for_topic(topic: str) -> int | None:
    with db_lock:
        conn = get_db()
        try:
            rules = conn.execute(
                """
                SELECT tr.pattern, tr.category_id
                FROM topic_rules tr
                ORDER BY LENGTH(tr.pattern) DESC, tr.id ASC
                """
            ).fetchall()
        finally:
            conn.close()

    for rule in rules:
        if topic_matches_pattern(topic, rule["pattern"]):
            return int(rule["category_id"])
    return None


def parse_payload(
    payload_bytes: bytes,
) -> tuple[str, str | None, dict[str, Any] | None]:
    text = payload_bytes.decode("utf-8", errors="replace")
    try:
        parsed = json.loads(text)
        return text, json.dumps(parsed, ensure_ascii=False, indent=2), parsed
    except Exception:
        return text, None, None


def extract_device_id(topic: str, payload_dict: dict[str, Any] | None) -> str | None:
    if payload_dict and isinstance(payload_dict.get("device_id"), str):
        return payload_dict["device_id"]
    parts = topic.split("/")
    if len(parts) >= 2 and parts[0] == "dogytag":
        return parts[1]
    return None


def update_device_state(
    conn: sqlite3.Connection,
    topic: str,
    received_at: str,
    payload_dict: dict[str, Any] | None,
) -> None:
    device_id = extract_device_id(topic, payload_dict)
    if not device_id:
        return

    existing = conn.execute(
        "SELECT * FROM device_state WHERE device_id = ?", (device_id,)
    ).fetchone()
    now_epoch = parse_iso_to_epoch(received_at) or 0

    last_status_json = existing["last_status_json"] if existing else None
    last_telemetry_json = existing["last_telemetry_json"] if existing else None
    last_gps_json = existing["last_gps_json"] if existing else None
    last_event_json = existing["last_event_json"] if existing else None
    last_lora_json = existing["last_lora_json"] if existing else None
    last_ble_json = existing["last_ble_json"] if existing else None
    last_wifi_json = existing["last_wifi_json"] if existing else None
    last_battery = existing["last_battery"] if existing else None
    last_mode = existing["last_mode"] if existing else None
    last_lat = existing["last_lat"] if existing else None
    last_lon = existing["last_lon"] if existing else None
    last_accuracy = existing["last_accuracy"] if existing else None
    last_event_type = existing["last_event_type"] if existing else None
    last_event_severity = existing["last_event_severity"] if existing else None

    payload_compact = (
        json.dumps(payload_dict, ensure_ascii=False)
        if payload_dict is not None
        else None
    )
    suffix = topic.split("/")[-1] if "/" in topic else topic

    if suffix == "status":
        last_status_json = payload_compact
        if payload_dict:
            if "battery" in payload_dict:
                last_battery = payload_dict.get("battery")
            elif "battery_v" in payload_dict:
                last_battery = payload_dict.get("battery_v")
            if "mode" in payload_dict:
                last_mode = payload_dict.get("mode")
    elif suffix == "telemetry":
        last_telemetry_json = payload_compact
        if payload_dict:
            if "battery" in payload_dict:
                last_battery = payload_dict.get("battery")
            elif "battery_v" in payload_dict:
                last_battery = payload_dict.get("battery_v")
            if "mode" in payload_dict:
                last_mode = payload_dict.get("mode")
    elif suffix == "gps":
        last_gps_json = payload_compact
        if payload_dict:
            last_lat = payload_dict.get("lat")
            last_lon = payload_dict.get("lon")
            last_accuracy = payload_dict.get("accuracy")
    elif suffix == "event":
        last_event_json = payload_compact
        if payload_dict:
            last_event_type = payload_dict.get("event")
            last_event_severity = payload_dict.get("severity", "info")
            conn.execute(
                """
                INSERT INTO events (device_id, event_type, severity, payload_json, received_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    device_id,
                    str(payload_dict.get("event", "unknown")),
                    str(payload_dict.get("severity", "info")),
                    payload_compact or "{}",
                    received_at,
                ),
            )
    elif suffix == "lora":
        last_lora_json = payload_compact
    elif suffix == "ble":
        last_ble_json = payload_compact
    elif suffix == "wifi":
        last_wifi_json = payload_compact

    online_state = "online"
    if existing and existing["last_seen"]:
        prev_epoch = parse_iso_to_epoch(existing["last_seen"]) or now_epoch
        diff = max(0, now_epoch - prev_epoch)
        if diff > 600:
            online_state = "offline"
        elif diff > 120:
            online_state = "stale"

    conn.execute(
        """
        INSERT INTO device_state (
            device_id, last_seen, online_state, last_status_json, last_telemetry_json, last_gps_json,
            last_event_json, last_lora_json, last_ble_json, last_wifi_json, last_battery, last_mode,
            last_lat, last_lon, last_accuracy, last_event_type, last_event_severity, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(device_id) DO UPDATE SET
            last_seen=excluded.last_seen,
            online_state=excluded.online_state,
            last_status_json=excluded.last_status_json,
            last_telemetry_json=excluded.last_telemetry_json,
            last_gps_json=excluded.last_gps_json,
            last_event_json=excluded.last_event_json,
            last_lora_json=excluded.last_lora_json,
            last_ble_json=excluded.last_ble_json,
            last_wifi_json=excluded.last_wifi_json,
            last_battery=excluded.last_battery,
            last_mode=excluded.last_mode,
            last_lat=excluded.last_lat,
            last_lon=excluded.last_lon,
            last_accuracy=excluded.last_accuracy,
            last_event_type=excluded.last_event_type,
            last_event_severity=excluded.last_event_severity,
            updated_at=excluded.updated_at
        """,
        (
            device_id,
            received_at,
            online_state,
            last_status_json,
            last_telemetry_json,
            last_gps_json,
            last_event_json,
            last_lora_json,
            last_ble_json,
            last_wifi_json,
            last_battery,
            last_mode,
            last_lat,
            last_lon,
            last_accuracy,
            last_event_type,
            last_event_severity,
            utc_now_iso(),
        ),
    )


def refresh_device_online_states() -> None:
    with db_lock:
        conn = get_db()
        try:
            rows = conn.execute(
                "SELECT device_id, last_seen FROM device_state"
            ).fetchall()
            now_ts = int(datetime.now(UTC).timestamp())
            for row in rows:
                last_ts = parse_iso_to_epoch(row["last_seen"]) or now_ts
                age = max(0, now_ts - last_ts)
                if age <= 120:
                    state = "online"
                elif age <= 600:
                    state = "stale"
                else:
                    state = "offline"
                conn.execute(
                    "UPDATE device_state SET online_state = ? WHERE device_id = ?",
                    (state, row["device_id"]),
                )
            conn.commit()
        finally:
            conn.close()


def store_message(topic: str, payload_bytes: bytes, retained: bool, qos: int) -> None:
    payload_text, payload_json, payload_dict = parse_payload(payload_bytes)
    category_id = resolve_category_for_topic(topic)
    received_at = utc_now_iso()

    with db_lock:
        conn = get_db()
        try:
            conn.execute(
                """
                INSERT INTO messages (topic, payload_text, payload_json, received_at, retained, qos, category_id)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    topic,
                    payload_text,
                    payload_json,
                    received_at,
                    int(retained),
                    qos,
                    category_id,
                ),
            )
            update_device_state(conn, topic, received_at, payload_dict)
            conn.commit()
        finally:
            conn.close()


def create_default_categories() -> None:
    defaults = [
        ("LoRa", "#7c3aed", "LoRa und TTN-bezogene Themen"),
        ("GPS", "#0891b2", "GPS-Positionsdaten"),
        ("BLE", "#2563eb", "Bluetooth-Scanner und BLE-Daten"),
        ("WiFi", "#16a34a", "WLAN-Scanner und WiFi-Daten"),
        ("Status", "#f59e0b", "Gerätestatus, Online-Zustand und Heartbeats"),
        ("Events", "#dc2626", "Warnungen, Fehler, Alerts, Ereignisse"),
    ]
    with db_lock:
        conn = get_db()
        try:
            for name, color, description in defaults:
                conn.execute(
                    "INSERT OR IGNORE INTO categories (name, color, description, created_at) VALUES (?, ?, ?, ?)",
                    (name, color, description, utc_now_iso()),
                )
            conn.commit()
        finally:
            conn.close()


def build_topic_tree(topics: list[str]) -> dict[str, Any]:
    root: dict[str, Any] = {}
    for topic in topics:
        node = root
        for part in topic.split("/"):
            node = node.setdefault(part, {})
    return root


def mqtt_on_connect(client, userdata, flags, reason_code, properties=None):
    print(f"[MQTT] connected rc={reason_code}; subscribing to {MQTT_TOPIC}")
    client.subscribe(MQTT_TOPIC, qos=0)


def mqtt_on_message(client, userdata, msg):
    store_message(msg.topic, msg.payload, msg.retain, msg.qos)


def start_mqtt_listener() -> mqtt.Client:
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=MQTT_CLIENT_ID)
    if MQTT_USERNAME:
        client.username_pw_set(MQTT_USERNAME, MQTT_PASSWORD)
    client.on_connect = mqtt_on_connect
    client.on_message = mqtt_on_message
    client.connect(MQTT_HOST, MQTT_PORT, MQTT_KEEPALIVE)
    client.loop_start()
    return client


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/health")
def api_health():
    refresh_device_online_states()
    return jsonify(
        {
            "status": "ok",
            "mqtt_host": MQTT_HOST,
            "mqtt_port": MQTT_PORT,
            "mqtt_topic": MQTT_TOPIC,
            "db_path": str(DB_PATH),
            "timestamp": utc_now_iso(),
        }
    )


@app.route("/api/stats")
def api_stats():
    refresh_device_online_states()
    with db_lock:
        conn = get_db()
        try:
            total_messages = conn.execute("SELECT COUNT(*) FROM messages").fetchone()[0]
            uncategorized = conn.execute(
                "SELECT COUNT(*) FROM messages WHERE category_id IS NULL"
            ).fetchone()[0]
            top_topics = conn.execute(
                """
                SELECT topic, COUNT(*) AS count
                FROM messages
                GROUP BY topic
                ORDER BY count DESC, topic ASC
                LIMIT 12
                """
            ).fetchall()
            device_counts = conn.execute(
                """
                SELECT online_state, COUNT(*) AS count
                FROM device_state
                GROUP BY online_state
                """
            ).fetchall()
        finally:
            conn.close()

    online_states = {r["online_state"]: r["count"] for r in device_counts}
    return jsonify(
        {
            "total_messages": total_messages,
            "uncategorized_messages": uncategorized,
            "top_topics": [row_to_dict(r) for r in top_topics],
            "device_states": online_states,
        }
    )


@app.route("/api/messages")
def api_messages():
    refresh_device_online_states()
    limit = min(int(request.args.get("limit", "200")), 1000)
    topic_filter = request.args.get("topic", "").strip()
    category_id = request.args.get("category_id", "").strip()
    search = request.args.get("search", "").strip()
    device = request.args.get("device", "").strip()

    sql = """
        SELECT m.*, c.name AS category_name, c.color AS category_color
        FROM messages m
        LEFT JOIN categories c ON c.id = m.category_id
        WHERE 1=1
    """
    params: list[Any] = []

    if topic_filter:
        sql += " AND m.topic LIKE ?"
        params.append(f"%{topic_filter}%")
    if category_id:
        sql += " AND m.category_id = ?"
        params.append(int(category_id))
    if search:
        sql += " AND (m.payload_text LIKE ? OR m.topic LIKE ?)"
        params.extend([f"%{search}%", f"%{search}%"])
    if device:
        sql += " AND m.topic LIKE ?"
        params.append(f"dogytag/{device}/%")

    sql += " ORDER BY m.id DESC LIMIT ?"
    params.append(limit)

    with db_lock:
        conn = get_db()
        try:
            rows = conn.execute(sql, params).fetchall()
        finally:
            conn.close()

    return jsonify([row_to_dict(r) for r in rows])


@app.route("/api/messages/<int:message_id>/category", methods=["POST"])
def api_assign_message_category(message_id: int):
    data = request.get_json(force=True)
    category_id = data.get("category_id")
    with db_lock:
        conn = get_db()
        try:
            conn.execute(
                "UPDATE messages SET category_id = ? WHERE id = ?",
                (category_id, message_id),
            )
            conn.commit()
        finally:
            conn.close()
    return jsonify({"status": "ok"})


@app.route("/api/categories", methods=["GET", "POST"])
def api_categories():
    if request.method == "GET":
        with db_lock:
            conn = get_db()
            try:
                rows = conn.execute(
                    """
                    SELECT c.*,
                           (SELECT COUNT(*) FROM messages m WHERE m.category_id = c.id) AS message_count
                    FROM categories c
                    ORDER BY c.name COLLATE NOCASE ASC
                    """
                ).fetchall()
            finally:
                conn.close()
        return jsonify([row_to_dict(r) for r in rows])

    data = request.get_json(force=True)
    name = data.get("name", "").strip()
    color = data.get("color", "#2563eb").strip() or "#2563eb"
    description = data.get("description", "").strip()
    if not name:
        return jsonify({"error": "name is required"}), 400

    with db_lock:
        conn = get_db()
        try:
            cur = conn.execute(
                "INSERT INTO categories (name, color, description, created_at) VALUES (?, ?, ?, ?)",
                (name, color, description, utc_now_iso()),
            )
            conn.commit()
            new_id = cur.lastrowid
        finally:
            conn.close()
    return jsonify({"status": "ok", "id": new_id})


@app.route("/api/categories/<int:category_id>", methods=["PUT", "DELETE"])
def api_category_detail(category_id: int):
    if request.method == "DELETE":
        with db_lock:
            conn = get_db()
            try:
                conn.execute(
                    "UPDATE messages SET category_id = NULL WHERE category_id = ?",
                    (category_id,),
                )
                conn.execute(
                    "DELETE FROM topic_rules WHERE category_id = ?", (category_id,)
                )
                conn.execute("DELETE FROM categories WHERE id = ?", (category_id,))
                conn.commit()
            finally:
                conn.close()
        return jsonify({"status": "ok"})

    data = request.get_json(force=True)
    name = data.get("name", "").strip()
    color = data.get("color", "#2563eb").strip() or "#2563eb"
    description = data.get("description", "").strip()
    if not name:
        return jsonify({"error": "name is required"}), 400

    with db_lock:
        conn = get_db()
        try:
            conn.execute(
                "UPDATE categories SET name = ?, color = ?, description = ? WHERE id = ?",
                (name, color, description, category_id),
            )
            conn.commit()
        finally:
            conn.close()
    return jsonify({"status": "ok"})


@app.route("/api/topic-rules", methods=["GET", "POST"])
def api_topic_rules():
    if request.method == "GET":
        with db_lock:
            conn = get_db()
            try:
                rows = conn.execute(
                    """
                    SELECT tr.*, c.name AS category_name, c.color AS category_color
                    FROM topic_rules tr
                    JOIN categories c ON c.id = tr.category_id
                    ORDER BY tr.pattern COLLATE NOCASE ASC
                    """
                ).fetchall()
            finally:
                conn.close()
        return jsonify([row_to_dict(r) for r in rows])

    data = request.get_json(force=True)
    pattern = data.get("pattern", "").strip()
    category_id = data.get("category_id")
    if not pattern or not category_id:
        return jsonify({"error": "pattern and category_id are required"}), 400

    with db_lock:
        conn = get_db()
        try:
            cur = conn.execute(
                "INSERT INTO topic_rules (pattern, category_id, created_at) VALUES (?, ?, ?)",
                (pattern, category_id, utc_now_iso()),
            )
            conn.commit()
            new_id = cur.lastrowid
        finally:
            conn.close()
    return jsonify({"status": "ok", "id": new_id})


@app.route("/api/topic-rules/<int:rule_id>", methods=["DELETE"])
def api_topic_rule_delete(rule_id: int):
    with db_lock:
        conn = get_db()
        try:
            conn.execute("DELETE FROM topic_rules WHERE id = ?", (rule_id,))
            conn.commit()
        finally:
            conn.close()
    return jsonify({"status": "ok"})


@app.route("/api/reclassify", methods=["POST"])
def api_reclassify():
    with db_lock:
        conn = get_db()
        try:
            rows = conn.execute("SELECT id, topic FROM messages").fetchall()
            for row in rows:
                category_id = resolve_category_for_topic(row["topic"])
                conn.execute(
                    "UPDATE messages SET category_id = ? WHERE id = ?",
                    (category_id, row["id"]),
                )
            conn.commit()
        finally:
            conn.close()
    return jsonify({"status": "ok"})


@app.route("/api/devices")
def api_devices():
    refresh_device_online_states()
    with db_lock:
        conn = get_db()
        try:
            rows = conn.execute(
                """
                SELECT device_id, last_seen, online_state, last_battery, last_mode,
                       last_lat, last_lon, last_accuracy, last_event_type, last_event_severity,
                       updated_at
                FROM device_state
                ORDER BY
                    CASE online_state
                        WHEN 'online' THEN 0
                        WHEN 'stale' THEN 1
                        ELSE 2
                    END,
                    updated_at DESC
                LIMIT 200
                """
            ).fetchall()
        finally:
            conn.close()
    return jsonify([row_to_dict(r) for r in rows])


@app.route("/api/device-state")
def api_device_state():
    refresh_device_online_states()
    device_id = request.args.get("device_id", "").strip()
    if not device_id:
        return jsonify({"error": "device_id is required"}), 400

    with db_lock:
        conn = get_db()
        try:
            row = conn.execute(
                "SELECT * FROM device_state WHERE device_id = ?", (device_id,)
            ).fetchone()
        finally:
            conn.close()

    if not row:
        return jsonify({"error": "device not found"}), 404

    data = row_to_dict(row)
    for key in [
        "last_status_json",
        "last_telemetry_json",
        "last_gps_json",
        "last_event_json",
        "last_lora_json",
        "last_ble_json",
        "last_wifi_json",
    ]:
        if data.get(key):
            try:
                data[key] = json.loads(data[key])
            except Exception:
                pass
    return jsonify(data)


@app.route("/api/events")
def api_events():
    refresh_device_online_states()
    limit = min(int(request.args.get("limit", "100")), 500)
    device_id = request.args.get("device_id", "").strip()

    sql = "SELECT * FROM events WHERE 1=1"
    params: list[Any] = []
    if device_id:
        sql += " AND device_id = ?"
        params.append(device_id)
    sql += " ORDER BY id DESC LIMIT ?"
    params.append(limit)

    with db_lock:
        conn = get_db()
        try:
            rows = conn.execute(sql, params).fetchall()
        finally:
            conn.close()

    result = []
    for row in rows:
        item = row_to_dict(row)
        try:
            item["payload_json"] = json.loads(item["payload_json"])
        except Exception:
            pass
        result.append(item)
    return jsonify(result)


@app.route("/api/topic-tree")
def api_topic_tree():
    with db_lock:
        conn = get_db()
        try:
            rows = conn.execute(
                "SELECT DISTINCT topic FROM messages ORDER BY topic ASC LIMIT ?",
                (MAX_TOPICS_TREE,),
            ).fetchall()
        finally:
            conn.close()

    return jsonify(build_topic_tree([r["topic"] for r in rows]))


@app.route("/api/map-points")
def api_map_points():
    refresh_device_online_states()
    with db_lock:
        conn = get_db()
        try:
            rows = conn.execute(
                """
                SELECT device_id, online_state, last_seen, last_lat, last_lon, last_accuracy,
                       last_battery, last_mode, last_event_type, last_event_severity
                FROM device_state
                WHERE last_lat IS NOT NULL AND last_lon IS NOT NULL
                ORDER BY updated_at DESC
                """
            ).fetchall()
        finally:
            conn.close()
    return jsonify([row_to_dict(r) for r in rows])


if __name__ == "__main__":
    init_db()
    create_default_categories()
    start_mqtt_listener()
    app.run(host=WEBUI_HOST, port=WEBUI_PORT, debug=False)
