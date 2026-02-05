# 02.2 Power-Strategie (Sleep-first)

Prinzip: maximal schlafen, minimale Funkbursts. Zustände steuern die Ping-Intervalle.

- NORMAL: seltene LoRa-Pings, BLE sparsam.
- GEOFENCE_WARN: erhöhte Aufmerksamkeit (kürzeres Ping-Intervall, mehr BLE-Checks).
- LOST_MODE: häufigere Pings, aggressivere Wiederfindelogik.
- NEAR_FIND: Fokus BLE + optional Pieper/LED, LoRa reduziert.
- RECOVERY_COOLDOWN: zurück zu konservativen Intervallen.
