# 01.3 Glossar

- Tracker: Gerät am Hund (RAK4631, LoRa+BLE).
- Gateway: Empfangsstation (Pi Zero 2 W + SX1262), loggt LoRa-Pings und erzeugt Home-Heuristiken (last_seen).
- Booster: nRF9160 (GNSS + LTE-M/NB-IoT) als Notfallpfad.
- Finder-Mode: Kontakt via Landingpage statt Privatdaten.
- Evidenz-Score: Kombiniert BLE-Nähe, Gateway-Hits, optional Bewegung → steuert Zustände.
