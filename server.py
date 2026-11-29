#!/usr/bin/env python3
"""Serve SMART TOUCH locally and store session summaries in SQLite."""
import json
import os
import sqlite3
from contextlib import contextmanager
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse
import uuid

ROOT = Path(__file__).resolve().parent
DB_PATH = Path(os.environ.get("SMART_TOUCH_DB_PATH", str(ROOT / "smart_touch.db")))
SQLITE_ENABLED = os.environ.get("SMART_TOUCH_ENABLE_SQLITE", "true").lower() == "true"
MAX_BODY_BYTES = 2 * 1024 * 1024
MODEL_KEYS = ("logistic", "forest", "svm", "cnn", "lstm")


def load_model_keys():
    path = ROOT / "model-data.js"
    source = path.read_text(encoding="utf-8")
    artifact = json.loads(source.split("=", 1)[1].strip().rstrip(";"))
    available = [key for key in MODEL_KEYS if key in artifact.get("models", {})]
    if available != list(MODEL_KEYS):
        raise RuntimeError(f"Trained model bundle is missing: {set(MODEL_KEYS) - set(available)}")
    return available


def connect_db():
    db = sqlite3.connect(DB_PATH)
    db.row_factory = sqlite3.Row
    return db


@contextmanager
def database():
    db = connect_db()
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def initialize_db():
    with database() as db:
        db.execute("""
            CREATE TABLE IF NOT EXISTS sessions (
                id TEXT PRIMARY KEY,
                date TEXT NOT NULL,
                task TEXT NOT NULL,
                hand TEXT NOT NULL,
                duration REAL NOT NULL DEFAULT 0,
                quality TEXT NOT NULL DEFAULT 'Limited data',
                spiral_like INTEGER,
                features_json TEXT NOT NULL DEFAULT '{}',
                prediction_json TEXT
            )
        """)
        db.execute("CREATE INDEX IF NOT EXISTS sessions_date_idx ON sessions(date DESC)")


class SmartTouchHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def send_json(self, status, data):
        body = json.dumps(data, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if urlparse(self.path).path == "/healthz":
            return self.send_json(200, {"ok": True, "models": MODEL_KEYS})
        if urlparse(self.path).path == "/api/sessions":
            if not SQLITE_ENABLED:
                return self.send_json(404, {"error": "Server-side session storage is disabled."})
            with database() as db:
                rows = db.execute("SELECT * FROM sessions ORDER BY date DESC LIMIT 100").fetchall()
            sessions = []
            for row in rows:
                sessions.append({
                    "id": row["id"], "date": row["date"], "task": row["task"],
                    "hand": row["hand"], "duration": row["duration"],
                    "quality": row["quality"], "spiralLike": None if row["spiral_like"] is None else bool(row["spiral_like"]),
                    "features": json.loads(row["features_json"]),
                    "prediction": json.loads(row["prediction_json"]) if row["prediction_json"] else None,
                })
            return self.send_json(200, {"sessions": sessions})
        return super().do_GET()

    def do_PUT(self):
        if urlparse(self.path).path != "/api/sessions":
            return self.send_error(404)
        if not SQLITE_ENABLED:
            return self.send_json(404, {"error": "Server-side session storage is disabled."})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length < 0 or length > MAX_BODY_BYTES:
                return self.send_json(413, {"error": "Session data is too large."})
            payload = json.loads(self.rfile.read(length) or b"{}")
            sessions = payload.get("sessions", [])
            if not isinstance(sessions, list):
                return self.send_json(400, {"error": "Expected a sessions list."})
            rows = []
            for index, session in enumerate(sessions[:100]):
                if not isinstance(session, dict):
                    continue
                date = str(session.get("date", ""))[:40]
                if not date:
                    continue
                rows.append((
                    str(session.get("id") or uuid.uuid4()), date,
                    str(session.get("task", "Spiral trace"))[:100],
                    str(session.get("hand", "Right"))[:20],
                    max(0.0, float(session.get("duration") or 0)),
                    str(session.get("quality", "Limited data"))[:40],
                    None if session.get("spiralLike") is None else int(bool(session.get("spiralLike"))),
                    json.dumps(session.get("features") or {}, separators=(",", ":")),
                    json.dumps(session["prediction"], separators=(",", ":")) if session.get("prediction") else None,
                ))
            with database() as db:
                db.execute("DELETE FROM sessions")
                db.executemany("""
                    INSERT INTO sessions
                    (id,date,task,hand,duration,quality,spiral_like,features_json,prediction_json)
                    VALUES (?,?,?,?,?,?,?,?,?)
                """, rows)
            return self.send_json(200, {"saved": len(rows)})
        except (ValueError, TypeError, json.JSONDecodeError) as error:
            return self.send_json(400, {"error": f"Invalid session data: {error}"})


if __name__ == "__main__":
    load_model_keys()
    if SQLITE_ENABLED:
        initialize_db()
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "8001"))
    server = ThreadingHTTPServer((host, port), SmartTouchHandler)
    print(f"SMART TOUCH is running at http://{host}:{port}", flush=True)
    if SQLITE_ENABLED:
        print(f"SQLite database: {DB_PATH}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping SMART TOUCH server.")
    finally:
        server.server_close()
