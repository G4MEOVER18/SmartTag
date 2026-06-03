# DogyTag Admin Panel

Lokales LAN-Adminpanel für DogyTag. Dieses Panel ergänzt eine bereits laufende **MQTT WebUI V3** um:

- Tracker-Steuerung per Presets
- freie MQTT-Befehle
- ACK/Antwort-Ansicht
- Gateway-Monitoring
- Roh-MQTT-Ansicht
- Links zur bestehenden Dashboard-/Map-/Events-/Raw-MQTT-UI

## Start

```bash
npm install
npm start
```

Dann öffnen:

```bash
http://<server-ip>:3099
```

## Wichtige Umgebungsvariablen

```bash
PORT=3099
HOST=0.0.0.0
MQTT_URL=mqtt://YOUR_MQTT_BROKER:1883
MQTT_USERNAME=your-mqtt-user
MQTT_PASSWORD=your-mqtt-password
TOPIC_ROOT=dogytag
EXISTING_WEBUI_URL=http://127.0.0.1:8080
EXISTING_WEBUI_DASHBOARD=http://127.0.0.1:8080/
EXISTING_WEBUI_MAP=http://127.0.0.1:8080/#map
EXISTING_WEBUI_EVENTS=http://127.0.0.1:8080/#events
EXISTING_WEBUI_RAW=http://127.0.0.1:8080/#raw
```

## Erwartete MQTT Topics

Dieses Panel kann gleichzeitig mit diesen Topic-Strukturen umgehen:

- `tracker/<deviceId>/cmd`
- `tracker/<deviceId>/ack`
- `tracker/<deviceId>/status`
- `tracker/<deviceId>/telemetry`
- `tracker/<deviceId>/events`
- `tracker/<deviceId>/logs`
- `gateway/<gatewayId>/status`
- `gateway/<gatewayId>/forward`
- zusätzlich `dogytag/#`

## Was bewusst noch offen bleibt

- Auth / Rollenmodell
- Detailvalidierung jedes einzelnen Commands
- produktive Sicherheitsmaßnahmen
- differenzierte Routingentscheidung innerhalb der Gateway-Bridge

Das Panel ist bewusst auf schnelle Testbarkeit und Parallelentwicklung ausgelegt.
