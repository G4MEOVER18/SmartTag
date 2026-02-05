# 02.4 Geofence/Weglaufen-Alarm (Evidenz-Score)

Statt einer einzigen Quelle werden mehrere Evidenzen kombiniert:

- BLE-Nähe zum Owner-Device oder Home-Beacon
- Home-Gateway-Hits (last_seen)
- Optional Bewegung (IMU)

Aus diesen Signalen wird ein Score berechnet; Schwellen definieren WARN/LOST.
