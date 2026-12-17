#!/usr/bin/env python3
# DogyTag Gateway Listener v1 (CSV + SQLite + Home-lost hints)
# Dependencies: pyserial
import json
import os
import sqlite3
import sys
import time
from dataclasses import dataclass
from datetime import UTC, datetime

import serial


def iso_now():
    return datetime.now(UTC).isoformat()


def ensure_dir(p):
    os.makedirs(p, exist_ok=True)


def day_stamp():
    return datetime.now(UTC).strftime("%Y-%m-%d")


@dataclass
class Event:
    timestamp_iso: str
    gateway_id: str
    event_type: str
    tracker_id: str | None
    rssi: int | None
    snr: float | None
    mode: str | None
    battery: int | None
    raw_hex: str


class Store:
    def __init__(self, csv_dir, sqlite_path, use_sqlite):
        self.csv_dir = csv_dir
        self.sqlite_path = sqlite_path
        self.use_sqlite = use_sqlite
        ensure_dir(self.csv_dir)
        if self.use_sqlite:
            self._init_sqlite()

    def _init_sqlite(self):
        ensure_dir(os.path.dirname(self.sqlite_path))
        conn = sqlite3.connect(self.sqlite_path)
        try:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    timestamp_iso TEXT NOT NULL,
                    gateway_id TEXT NOT NULL,
                    event_type TEXT NOT NULL,
                    tracker_id TEXT,
                    rssi INTEGER,
                    snr REAL,
                    mode TEXT,
                    battery INTEGER,
                    raw_hex TEXT NOT NULL
                )
            """)
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_events_ts ON events(timestamp_iso)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_events_tracker ON events(tracker_id)"
            )
            conn.commit()
        finally:
            conn.close()

    def _csv_path_today(self):
        return os.path.join(self.csv_dir, f"events_{day_stamp()}.csv")

    def append(self, ev: Event):
        self._append_csv(ev)
        if self.use_sqlite:
            self._append_sqlite(ev)

    def _append_csv(self, ev: Event):
        p = self._csv_path_today()
        new_file = not os.path.exists(p)
        with open(p, "a", encoding="utf-8") as f:
            if new_file:
                f.write(
                    "timestamp_iso,gateway_id,event_type,tracker_id,rssi,snr,mode,battery,raw_hex\n"
                )
            f.write(
                f"{ev.timestamp_iso},{ev.gateway_id},{ev.event_type},"
                f"{ev.tracker_id or ''},{ev.rssi if ev.rssi is not None else ''},"
                f"{ev.snr if ev.snr is not None else ''},{ev.mode or ''},"
                f"{ev.battery if ev.battery is not None else ''},{ev.raw_hex}\n"
            )

    def _append_sqlite(self, ev: Event):
        conn = sqlite3.connect(self.sqlite_path)
        try:
            conn.execute(
                """
                INSERT INTO events (timestamp_iso, gateway_id, event_type, tracker_id, rssi, snr, mode, battery, raw_hex)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
                (
                    ev.timestamp_iso,
                    ev.gateway_id,
                    ev.event_type,
                    ev.tracker_id,
                    ev.rssi,
                    ev.snr,
                    ev.mode,
                    ev.battery,
                    ev.raw_hex,
                ),
            )
            conn.commit()
        finally:
            conn.close()


class HomeWatcher:
    def __init__(self, gateway_id, home_lora_hit_loss_s, store: Store):
        self.gateway_id = gateway_id
        self.loss_s = home_lora_hit_loss_s
        self.store = store
        self.last_seen = {}
        self.lost_emitted = set()

    def mark_seen(self, tracker_id):
        now = time.time()
        self.last_seen[tracker_id] = now
        self.lost_emitted.discard(tracker_id)

    def tick(self):
        now = time.time()
        for tid, ts in list(self.last_seen.items()):
            if (now - ts) >= self.loss_s and tid not in self.lost_emitted:
                ev = Event(
                    timestamp_iso=iso_now(),
                    gateway_id=self.gateway_id,
                    event_type="home_lost_hint",
                    tracker_id=tid,
                    rssi=None,
                    snr=None,
                    mode=None,
                    battery=None,
                    raw_hex="",
                )
                self.store.append(ev)
                print(
                    f"[{ev.timestamp_iso}] HOME LOST HINT tracker={tid} (>{self.loss_s}s no hit)"
                )
                self.lost_emitted.add(tid)


def parse_frame(raw: bytes):
    # Generic ASCII token parsing; replace with HAT-specific parser when known.
    try:
        line = raw.decode("utf-8", errors="ignore").strip()
    except Exception:
        line = ""
    tid = rssi = snr = mode = bat = None
    for token in line.replace(",", " ").split():
        if token.startswith("ID="):
            tid = token[3:]
        elif token.startswith("RSSI="):
            try:
                rssi = int(token[5:])
            except Exception:
                pass
        elif token.startswith("SNR="):
            try:
                snr = float(token[4:])
            except Exception:
                pass
        elif token.startswith("MODE="):
            mode = token[5:]
        elif token.startswith("BAT="):
            try:
                bat = int(token[4:])
            except Exception:
                pass
    return tid, rssi, snr, mode, bat


def main(cfg_path):
    cfg = json.load(open(cfg_path, "r", encoding="utf-8"))
    gateway_id = cfg["gateway_id"]
    port = cfg["serial_port"]
    baud = int(cfg.get("baudrate", 9600))
    csv_dir = cfg["csv_dir"]
    use_sqlite = bool(cfg.get("use_sqlite", False))
    sqlite_path = cfg.get("sqlite_path", "/opt/dogytag_gateway/logs/events.sqlite")
    home_mode = bool(cfg.get("home_mode", True))
    home_loss_s = int(cfg.get("home_lora_hit_loss_s", 180))

    store = Store(csv_dir=csv_dir, sqlite_path=sqlite_path, use_sqlite=use_sqlite)
    watcher = HomeWatcher(
        gateway_id=gateway_id, home_lora_hit_loss_s=home_loss_s, store=store
    )

    ser = serial.Serial(port=port, baudrate=baud, timeout=1)
    print(
        f"[{iso_now()}] DogyTag Gateway {gateway_id} listening on {port} @ {baud} baud"
    )
    try:
        last_tick = time.time()
        while True:
            data = ser.readline()
            if data:
                tid, rssi, snr, mode, bat = parse_frame(data)
                ev = Event(
                    timestamp_iso=iso_now(),
                    gateway_id=gateway_id,
                    event_type="rx",
                    tracker_id=tid,
                    rssi=rssi,
                    snr=snr,
                    mode=mode,
                    battery=bat,
                    raw_hex=data.hex(),
                )
                store.append(ev)
                if tid:
                    watcher.mark_seen(tid)
                print(
                    f"[{ev.timestamp_iso}] RX tid={tid or '?'} rssi={rssi} mode={mode} rawlen={len(data)}"
                )
            now = time.time()
            if home_mode and (now - last_tick) >= 1.0:
                watcher.tick()
                last_tick = now
    except KeyboardInterrupt:
        return 0
    finally:
        ser.close()


if __name__ == "__main__":
    cfg = (
        sys.argv[1] if len(sys.argv) > 1 else "/opt/dogytag_gateway/config/gateway.json"
    )
    raise SystemExit(main(cfg))
