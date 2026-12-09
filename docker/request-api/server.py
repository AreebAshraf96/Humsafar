import json
import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

DB_PATH = Path(os.environ.get("REQUESTS_DB", "/data/requests.sqlite3"))
PORT = int(os.environ.get("REQUEST_API_PORT", "8080"))
STATUSES = {"Pending", "In Progress", "Completed"}


@contextmanager
def session():
    db = connect()
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def connect():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DB_PATH, timeout=10)
    db.row_factory = sqlite3.Row
    db.execute("""CREATE TABLE IF NOT EXISTS service_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        requester TEXT NOT NULL,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Pending',
        created_at TEXT NOT NULL
    )""")
    db.commit()
    return db


class Handler(BaseHTTPRequestHandler):
    server_version = "HumsafarRequests/1.0"

    def log_message(self, fmt, *args):
        print("request-api: " + (fmt % args), flush=True)

    def send_json(self, status, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if length < 1 or length > 10000:
            raise ValueError("Request body must be between 1 and 10000 bytes.")
        value = json.loads(self.rfile.read(length))
        if not isinstance(value, dict):
            raise ValueError("Expected a JSON object.")
        return value

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/health":
            try:
                with session() as db:
                    db.execute("SELECT 1")
                self.send_json(200, {"status": "ok", "database": "sqlite"})
            except sqlite3.Error:
                self.send_json(503, {"error": "database_unavailable"})
            return
        if path != "/requests":
            self.send_json(404, {"error": "not_found"})
            return
        try:
            with session() as db:
                rows = db.execute("SELECT * FROM service_requests ORDER BY id DESC").fetchall()
            self.send_json(200, {"requests": [dict(row) for row in rows]})
        except sqlite3.Error:
            self.send_json(503, {"error": "database_unavailable"})

    def do_POST(self):
        if urlparse(self.path).path != "/requests":
            self.send_json(404, {"error": "not_found"})
            return
        try:
            data = self.read_json()
            requester = str(data.get("requester", "")).strip()
            category = str(data.get("category", "")).strip()
            description = str(data.get("description", "")).strip()
            if not requester or len(requester) > 80:
                raise ValueError("Enter a name of 1 to 80 characters.")
            if not category or len(category) > 60:
                raise ValueError("Enter a category of 1 to 60 characters.")
            if not description or len(description) > 1000:
                raise ValueError("Enter a description of 1 to 1000 characters.")
            created_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
            with session() as db:
                cur = db.execute(
                    "INSERT INTO service_requests(requester, category, description, status, created_at) VALUES(?,?,?,'Pending',?)",
                    (requester, category, description, created_at),
                )
                row = db.execute("SELECT * FROM service_requests WHERE id=?", (cur.lastrowid,)).fetchone()
            self.send_json(201, {"request": dict(row)})
        except (ValueError, json.JSONDecodeError) as exc:
            self.send_json(400, {"error": str(exc)})
        except sqlite3.Error:
            self.send_json(503, {"error": "database_unavailable"})

    def do_PATCH(self):
        parts = [unquote(part) for part in urlparse(self.path).path.strip("/").split("/")]
        if len(parts) != 2 or parts[0] != "requests" or not parts[1].isdigit():
            self.send_json(404, {"error": "not_found"})
            return
        try:
            status = str(self.read_json().get("status", ""))
            if status not in STATUSES:
                raise ValueError("Status must be Pending, In Progress, or Completed.")
            with session() as db:
                db.execute("UPDATE service_requests SET status=? WHERE id=?", (status, int(parts[1])))
                row = db.execute("SELECT * FROM service_requests WHERE id=?", (int(parts[1]),)).fetchone()
            if row is None:
                self.send_json(404, {"error": "request_not_found"})
            else:
                self.send_json(200, {"request": dict(row)})
        except (ValueError, json.JSONDecodeError) as exc:
            self.send_json(400, {"error": str(exc)})
        except sqlite3.Error:
            self.send_json(503, {"error": "database_unavailable"})


if __name__ == "__main__":
    with session() as db:
        db.execute("PRAGMA journal_mode=WAL")
    print(f"Humsafar request API listening on 0.0.0.0:{PORT}; SQLite file: {DB_PATH}", flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
