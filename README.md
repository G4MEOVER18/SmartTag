# DogyTag

DogyTag ist ein **abo-freies Hybrid-Hundetracker-Konzept**: stromsparender Basisbetrieb (BLE + LoRa EU868) mit optionalem GNSS/LTE-„Booster“ nur im LOST-Fall (burst-/rate-limitiert).

Dieses Repo ist ein **verlustfreier, neu strukturierter Import** aus mehreren ZIP-Paketen + ChatGPT-Projekt-Erinnerungen.

## Ordnerstruktur (Kurz)
- `docs/` – Konzept, PDFs, Portfolio, Business-Notizen, Architektur
- `hardware/` – BOM + KiCad (v0x) + Booster-Unterlagen
- `software/gateway/` – Gateway Listener (Serial RX Logging, Service Install)
- `software/web/` – statische Website/Demo
- `identity/` – Finder-Identität (QR+NFC, Label Templates, Datenmodell, NDEF Payloads)
- `legacy/` – Rohdumps & ältere/duplizierte Pack-Exporte (nichts gelöscht)
- `secrets/` – **nicht versioniert** (Keys/Passwörter etc.)

## Wichtig
- Finder/Owner Demo-Seiten haben `noindex,nofollow` (Privacy/Demo).
- Websitepaket nutzt teilweise absolute Pfade (`/assets/...`) → Deployment auf Domain-Root.

## WebUI Screenshots

| Unified Dashboard (Port 8080) | DogyTag Website (Port 8090) |
|---|---|
| ![Unified Dashboard](docs/screenshots/webui-unified-dashboard.png) | ![DogyTag Website](docs/screenshots/webui-dogytag-website.png) |

| Admin Panel (Port 3099) | MQTT WebUI v3 (Port 8088) |
|---|---|
| ![Admin Panel](docs/screenshots/webui-admin-panel.png) | ![MQTT WebUI v3](docs/screenshots/webui-mqtt-v3.png) |

## Status (ehrlich)
- Architektur/States/Privacy/Flow: weit gedacht & dokumentiert.
- Hardware: KiCad v0x + BOM vorhanden (Konzept-/Planungsstand).
- Firmware: nicht final im Material enthalten (Parameter/State-Design vorhanden).
- Gateway: Prototyp-Script vorhanden, MQTT final noch offen.

## Quelle
- Import aus: `DogyTag.zip`, `DogyTag_MasterPack.zip`, `DogyTag_Websitepaket_v0.0.1_DT-0001.zip`, `DogyTag_FinderIdentity_Pack.zip`, `DogyTag_Hybrid_Concept.zip`, `DogyTag Komplett.zip`
- plus: `docs/chats/Project_Erinnerungen_Teilweise.txt`
