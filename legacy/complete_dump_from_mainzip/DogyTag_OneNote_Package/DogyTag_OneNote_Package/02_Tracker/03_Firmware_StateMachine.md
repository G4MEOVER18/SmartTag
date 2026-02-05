# 02.3 Firmware-State-Machine

Übergänge (aus dem Projektstand):

- NORMAL → GEOFENCE_WARN: Evidenz-Score über Warn-Schwelle.
- GEOFENCE_WARN → LOST_MODE: Score über LOST-Schwelle oder Timeout ohne Home-Indizien.
- LOST_MODE → NEAR_FIND: Owner-Device in BLE-Nähe / starke RSSI + optional manuelle Bestätigung.
- NEAR_FIND → RECOVERY_COOLDOWN: Recovery bestätigt.
- RECOVERY_COOLDOWN → NORMAL: nach Cooldown.
