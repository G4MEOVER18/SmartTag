# 03.3 Logging (CSV/SQLite)

- CSV: append-only Tagesdateien (Daily Rotation)
- SQLite: events(timestamp, device_id, rssi, gw_id, meta), Index auf device_id+timestamp
- Cache: last_seen pro device_id
