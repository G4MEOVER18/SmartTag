# 02.5 Parameter (JSON, Single Source of Truth)

Die Parameter-Tabelle (JSON) ist als Single Source of Truth für Tracker/Gateway/App vorgesehen.

Beispiel (Auszug):

```json
{
  "device_id": "DT-XXXXXX",
  "state": {
    "normal": {
      "lora_ping_s": 900,
      "ble_adv_ms": 1500
    },
    "geofence_warn": {
      "lora_ping_s": 180,
      "ble_scan_s": 10
    },
    "lost_mode": {
      "lora_ping_s": 30,
      "ble_scan_s": 15
    },
    "near_find": {
      "lora_ping_s": 300,
      "buzzer": true,
      "led": true
    },
    "recovery_cooldown": {
      "duration_s": 1800,
      "lora_ping_s": 1200
    }
  },
  "evidence_score": {
    "ble_owner_present_weight": -5,
    "ble_home_present_weight": -4,
    "home_gateway_last_seen_minutes_weight": 1,
    "movement_active_weight": 1,
    "warn_threshold": 3,
    "lost_threshold": 8
  },
  "booster": {
    "enabled": true,
    "trigger_after_minutes_no_hits": 120,
    "rate_limit_minutes": 30
  }
}
```
