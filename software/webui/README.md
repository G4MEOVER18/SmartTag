# SmartTag / DogyTag — WebUI Komponenten

Dieses Verzeichnis enthält vier unabhängige Web-Frontends für das DogyTag-Prototyp-System.

## Übersicht

| Ordner | Name | Port | Technologie | Beschreibung |
|---|---|---|---|---|
| `unified-dashboard/` | DogyTag Unified Server | 8080 | Node.js, Express, MQTT, WebSocket, sql.js | Kombiniertes MQTT-Dashboard + Admin-Steuerung. Empfängt alle MQTT-Telemetriedaten, persistiert sie in SQLite, stellt REST-API und WebSocket-Live-Stream bereit. Ersetzt Flask-WebUI und AdminPanel im Alltagsbetrieb. |
| `dogytag-website/` | DogyTag Website | 8090 | Node.js, Express, EJS, sql.js, nodemailer | Öffentliche Produkt-Website mit Tag-Registrierung, Finder-Seite (NFC/QR-Scan), Owner-Portal und Admin-Bereich. Integriert TTN-Geräteregistrierung (LoRaWAN) und E-Mail-Benachrichtigungen. |
| `admin-panel/` | DogyTag Admin Panel | 3099 | Node.js, Express, MQTT, WebSocket | Lokales LAN-Adminpanel für direkte Gerätsteuerung per MQTT-Presets, freie Kommandos, ACK-Verfolgung, Gateway-Monitoring und Roh-MQTT-Ansicht. |
| `mqtt-webui-v3/` | MQTT WebUI V3 | 8088 | Python, Flask, paho-mqtt, SQLite | MQTT-Monitor mit Gerätekarten (online/stale/offline), Device-State-Tracking, Event-Center, GPS-Karte (Leaflet), Topic-Kategorisierung und SQLite-Persistenz. |

## Konfiguration: MQTT-Credentials via Umgebungsvariablen

Alle MQTT-Zugangsdaten und Secrets werden **ausschliesslich über Umgebungsvariablen** konfiguriert.  
Niemals Passwörter in den Quellcode schreiben — `.env`-Dateien anlegen und in `.gitignore` eintragen.

### Benötigte ENV-Variablen pro WebUI

| Variable | unified-dashboard | dogytag-website | admin-panel | mqtt-webui-v3 |
|---|---|---|---|---|
| `MQTT_BROKER` / `MQTT_URL` / `MQTT_HOST` | `MQTT_BROKER` | — | `MQTT_URL` | `MQTT_HOST` + `MQTT_PORT` |
| `MQTT_USER` / `MQTT_USERNAME` | `MQTT_USER` | — | `MQTT_USERNAME` | `MQTT_USERNAME` |
| `MQTT_PASS` / `MQTT_PASSWORD` | `MQTT_PASS` | — | `MQTT_PASSWORD` | `MQTT_PASSWORD` |
| `PORT` | 8080 | 8090 | 3099 | `WEBUI_PORT` (8088) |
| `ADMIN_PASS` | — | Pflicht | — | — |
| `IP_SALT` | — | Empfohlen (IP-Hash-Salt) | — | — |
| `SESSION_SECRET` | — | Empfohlen | — | — |
| `TTN_SERVER` | — | z.B. `eu1.cloud.thethings.network` | — | — |
| `TTN_APP_ID` | — | z.B. `dogytag-v1` | — | — |
| `TTN_API_KEY` | — | Pflicht für TTN-Registrierung | — | — |
| `SMTP_HOST` | — | optional (E-Mail) | — | — |
| `SMTP_USER` | — | optional (E-Mail) | — | — |
| `SMTP_PASS` | — | optional (E-Mail) | — | — |
| `WEBUI_SECRET` | — | — | — | Pflicht (Flask Secret Key) |
| `EXISTING_WEBUI_URL` | — | — | optional | — |

### Beispiel `.env` für unified-dashboard

```
PORT=8080
MQTT_BROKER=mqtt://your-broker:1883
MQTT_USER=your-mqtt-user
MQTT_PASS=your-mqtt-password
```

### Beispiel `.env` für dogytag-website

```
PORT=8090
ADMIN_PASS=choose-a-strong-password
IP_SALT=choose-a-random-string
SESSION_SECRET=choose-a-random-string
TTN_SERVER=eu1.cloud.thethings.network
TTN_APP_ID=dogytag-v1
TTN_API_KEY=YOUR_TTN_API_KEY
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=your@email.com
SMTP_PASS=your-smtp-password
MAIL_FROM=DogyTag <noreply@dogytag.de>
```

### Beispiel `.env` für admin-panel

```
PORT=3099
MQTT_URL=mqtt://your-broker:1883
MQTT_USERNAME=your-mqtt-user
MQTT_PASSWORD=your-mqtt-password
EXISTING_WEBUI_URL=http://127.0.0.1:8080
```

### Beispiel `.env` für mqtt-webui-v3

```
MQTT_HOST=your-broker-host-or-ip
MQTT_PORT=1883
MQTT_USERNAME=your-mqtt-user
MQTT_PASSWORD=your-mqtt-password
WEBUI_PORT=8088
WEBUI_SECRET=choose-a-random-string
```
