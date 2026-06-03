# MQTT WebUI V3

V3 erweitert deine lokale MQTT-WebUI um:

- Geräte-Karten mit online/stale/offline
- Device-State aus MQTT-Nachrichten
- Event-Center
- GPS-Karte mit Leaflet
- Roh-MQTT weiterhin für Debug
- Re-Kategorisierung vorhandener Nachrichten
- SQLite-basierte Speicherung

## Hinweis zur Karte
Die Karte nutzt Leaflet + OpenStreetMap-Tiles im Browser.
Dafür braucht der Browser Internetzugang zu den Tile-Servern.
Die WebUI selbst läuft lokal im LAN auf deiner VM.

## Start
```bash
cd /opt/mqtt-webui-v3
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# .env anpassen (MQTT_HOST, MQTT_USERNAME, MQTT_PASSWORD, ...)
python app.py
```

## Konfiguration (Umgebungsvariablen / .env)

Alle sensitiven Werte werden über Umgebungsvariablen konfiguriert.
Lege eine `.env`-Datei an oder setze die Variablen direkt in der Shell/systemd-Unit:

```
MQTT_HOST=your-broker-host-or-ip
MQTT_PORT=1883
MQTT_USERNAME=your-mqtt-user
MQTT_PASSWORD=your-mqtt-password
MQTT_TOPIC=dogytag/#
WEBUI_HOST=0.0.0.0
WEBUI_PORT=8088
WEBUI_SECRET=change-me-to-random-string
```
