# 01.4 Architektur auf einen Blick

Textdiagramm

```
[Hund/Tracker] --(LoRa Pings EU868)--> [Gateways (Community + Home)] --(Logs/Events)--> [Owner-App/Viewer]
       \--(BLE Nähe/Signal)--> [Owner-Device/Home-Beacon] --(Evidenz)--> [State-Machine]
       \--(Notfall-Trigger)--> [Booster nRF9160] --(GNSS+Cell)--> [SMS/HTTPS Position]
```
