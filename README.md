# DogyTag

DogyTag ist ein **abo-freies Hybrid-Hundetracker-Konzept**: stromsparender Basisbetrieb (BLE + LoRa EU868) mit optionalem GNSS/LTE-„Booster“ nur im LOST-Fall (burst-/rate-limitiert).

Dieses Repo ist ein **verlustfreier, neu strukturierter Import** aus mehreren ZIP-Paketen + ChatGPT-Projekt-Erinnerungen.

## Ordnerstruktur
- `docs/` – Konzept, PDFs, Portfolio, Business-Notizen, Architektur, Screenshots
- `hardware/` – BOM + KiCad (v0x) + Booster-Unterlagen
- `software/gateway/` – Gateway Listener (Serial RX Logging, Service Install)
- `software/web/` – statische Website/Demo
- `software/webui/` – Lokale WebUIs (Dashboard, Admin, MQTT Monitor, Website)
- `identity/` – Finder-Identität (QR+NFC, Label Templates, Datenmodell, NDEF Payloads)
- `legacy/` – Rohdumps & ältere/duplizierte Pack-Exporte
- `secrets/` – **nicht versioniert** (Keys/Passwörter etc.)

## Wichtig
- Finder/Owner Demo-Seiten haben `noindex,nofollow` (Privacy/Demo).
- Websitepaket nutzt teilweise absolute Pfade (`/assets/...`) → Deployment auf Domain-Root.
- WebUI-Credentials ausschließlich über Umgebungsvariablen konfigurieren (siehe `software/webui/README.md`).

## WebUI Screenshots

### Unified Dashboard (Port 8080)
| Übersicht | Geräteliste | Karte | Raw MQTT |
|---|---|---|---|
| ![Overview](docs/screenshots/webui-unified-dashboard.png) | ![Devices](docs/screenshots/webui-unified-devices.png) | ![Map](docs/screenshots/webui-unified-map.png) | ![Raw](docs/screenshots/webui-unified-raw.png) |

### DogyTag Website (Port 8090)
| Home | Registrierung | Finder-Seite |
|---|---|---|
| ![Home](docs/screenshots/webui-website-home.png) | ![Register](docs/screenshots/webui-website-register.png) | ![Finder](docs/screenshots/webui-website-finder.png) |

### Admin Panel (Port 3099) & MQTT WebUI v3 (Port 8088)
| Admin Dashboard | Admin Geräte | Admin Raw | MQTT Home | MQTT Geräte | MQTT Nachrichten |
|---|---|---|---|---|---|
| ![Admin](docs/screenshots/webui-admin-dashboard.png) | ![Devices](docs/screenshots/webui-admin-devices.png) | ![Raw](docs/screenshots/webui-admin-raw.png) | ![MQTT](docs/screenshots/webui-mqtt-v3-home.png) | ![Dev](docs/screenshots/webui-mqtt-v3-devices.png) | ![Msg](docs/screenshots/webui-mqtt-v3-messages.png) |

## Status (ehrlich)
- Architektur/States/Privacy/Flow: weit gedacht & dokumentiert.
- Hardware: KiCad v0x + BOM vorhanden (Konzept-/Planungsstand).
- Firmware: nicht final im Material enthalten (Parameter/State-Design vorhanden).
- Gateway: Prototyp-Script vorhanden, MQTT final noch offen.

## Quelle
- Import aus: `DogyTag.zip`, `DogyTag_MasterPack.zip`, `DogyTag_Websitepaket_v0.0.1_DT-0001.zip`, `DogyTag_FinderIdentity_Pack.zip`, `DogyTag_Hybrid_Concept.zip`, `DogyTag Komplett.zip`
- plus: `docs/chats/Project_Erinnerungen_Teilweise.txt`

---

## Kontakt

**Entwickler:** Yanis Ameseder · **E-Mail:** [g4me.over.18@gmail.com](mailto:g4me.over.18@gmail.com)
