# 01.1 Executive Summary

DogyTag ist ein abofreies Hybrid-Tracker-System für Hunde.

Kernidee
- LoRa (EU868) für energieeffiziente Grobortung über Gateways (Community und/oder Home-Gateway) und als Trigger für Zustandswechsel.
- BLE für Feinortung im Nahbereich (Radar/Heiß-Kalt) + optional Pieper/LED/Taster.
- Optionaler Booster (nRF9160) liefert GNSS+Mobilfunk nur on-demand und rate-limited für exakte Koordinaten, wenn nötig.
