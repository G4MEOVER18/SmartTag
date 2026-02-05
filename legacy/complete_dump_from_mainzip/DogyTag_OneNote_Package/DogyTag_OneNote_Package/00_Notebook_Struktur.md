# DogyTag – Notebook-Struktur

## 01 – Projektübersicht
- 01.1 Executive Summary
- 01.2 Ziele, Nicht-Ziele, Annahmen
- 01.3 Glossar & Begriffe
- 01.4 Architektur auf einen Blick

## 02 – Tracker (RAK4631: LoRa + BLE)
- 02.1 Hardware-Stack & Schnittstellen
- 02.2 Power-Strategie (Sleep-first)
- 02.3 Firmware-State-Machine
- 02.4 Geofence/Weglaufen-Alarm (Evidenz-Score)
- 02.5 Datenformate & Parameter (Single Source of Truth)
- 02.6 Sicherheit & Missbrauchsresistenz (Geräteseite)

## 03 – Gateway (Pi Zero 2 W + SX1262, Alpine)
- 03.1 Hardware-Setup & Funk-Topologie
- 03.2 Software-Architektur (Python)
- 03.3 Logging (CSV/SQLite), Rotation, last_seen
- 03.4 Autostart (OpenRC) & Betrieb

## 04 – Booster (nRF9160: GNSS + Cellular)
- 04.1 Trigger-Logik & Rate-Limits
- 04.2 Kommunikationswege (SMS/HTTPS)
- 04.3 Energieprofil & Sicherheitsannahmen

## 05 – Finder Identity (QR/NFC/RFID + Landingpage)
- 05.1 Device-ID & URL-Schema
- 05.2 Privacy-Level P0–P2 (Kontakt statt Privatdaten)
- 05.3 Abuse-Schutz (Rate-Limit/Captcha)
- 05.4 Label-Templates (35×20, 25×15)

## 06 – Infrastruktur & Netzwerk
- 06.1 IP-Plan & Rollen
- 06.2 Remote Access (Cloudflare-Status/Plan)
- 06.3 Deployment-Checkliste

## 07 – Hardware-Varianten, PCB, Gehäuse
- 07.1 Prototyp vs Endprodukt
- 07.2 IP68-Designnotizen
- 07.3 Antennen, u.FL, Platzierung

## 08 – Test & Validierung
- 08.1 Testmatrix (Funk, Akku, UX)
- 08.2 Feldtests (Szenarien)

## 09 – Backlog & Meilensteine
- 09.1 Roadmap
- 09.2 Risiken & offene Punkte

## 10 – Portfolio / Außendarstellung
- 10.1 Elevator Pitch
- 10.2 Technische Highlights
- 10.3 Demo-/Screenshot-Liste
