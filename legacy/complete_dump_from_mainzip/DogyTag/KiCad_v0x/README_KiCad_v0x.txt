DogyTag – KiCad Projekt v0.x (Struktur & Regeln)
===============================================

Ziel
----
Dieses Verzeichnis ist ein textlich/strukturell vorbereitetes KiCad-Skelett.
Es enthält die empfohlene Sheet-Aufteilung, DRC/DFM-Regeln und Platzierungs-/Routing-Guidelines
für beide Hardware-Varianten:

A) Endprodukt: RAK4631 fest verlötet, USB‑C mid‑mount, IP68, LiPo 1000 mAh
B) Prototyp: RAK4631 steckbar, USB‑C top‑mount, nicht wasserdicht, debugfreundlich

Ordnerstruktur
--------------
schematics/
  01_USB_C_Power.sch
  02_LiPo_Charger_PowerPath.sch
  03_3V3_Regulation.sch
  04_RAK4631_Core_RF.sch
  05_IMU_Sensors.sch
  06_UI_Buzzer_LED_Button.sch
  07_Booster_Interface.sch
pcb/
  DogyTag_Mainboard.kicad_pcb   (Platzhalter)
rules/
  DRC_DFM_RULES.txt
lib/
  footprints/ (optional)
  symbols/    (optional)

DRC/DFM (empfohlen für Standard-Fertiger)
-----------------------------------------
- 4-Layer Stack: L1 Signal, L2 Solid GND, L3 Power, L4 Signal/GND
- Track/Space: 0.15mm / 0.15mm
- Via: 0.30mm drill / 0.60mm pad (oder Fertiger-Standard)
- Copper-to-edge: >= 0.25mm (ausser USB-C mechanische Tabs beachten)
- Mask expansion: Standard; unter RF/u.FL sauber halten

RF-Regeln (LoRa u.FL 868 MHz)
-----------------------------
- u.FL an PCB-Kante platzieren
- RF-Trace so kurz wie möglich
- GND-Stitching-Vias entlang RF-Route alle 2–3mm
- Keine Schaltregler-Switch-Nodes in RF-Nähe
- Antennen-Keepout vor u.FL/Antennenbereich: keine Bauteile/Metallteile

USB-C (Endprodukt vs Prototyp)
------------------------------
Endprodukt:
- Mid-mount USB-C
- Mechanische Abstützung im Gehäuse (IP68: Dichtung/Abdeckung/Vergusskonzept)
Prototyp:
- Top-mount USB-C (handlötfreundlich)

IP68 Hinweise (Endprodukt)
--------------------------
- Conformal Coating oder Verguss (selektiv)
- Dichtung (O-Ring) umlaufend
- Durchführungen (Antenne/USB) vergossen oder mit Dichtungssystem
- Druckausgleich optional (Membran), wenn Temperaturwechsel relevant

Placement-Hinweise
------------------
Top-Layer:
- RAK4631 nahe RF-Kante (keepout beachten)
- u.FL direkt am Rand
- Charger/PowerPath weg von RF
- IMU weg vom Piezo (Vibration)
Bottom-Layer:
- Testpads (SWD/UART/VBAT/3V3/GND)
- Booster-Connector optional

Nächste konkrete Schritte (wenn umgesetzt wird)
----------------------------------------------
1) KiCad-Projekt anlegen (real .kicad_pro / .kicad_sch)
2) Footprints finalisieren (USB-C mid/top mount, u.FL, Charger QFN/DFN)
3) Netlabels & GPIO-Mapping in Schaltplan festziehen
4) PCB-Placement nach RF/Power-Regeln
5) ERC/DRC + Erstfertigung

