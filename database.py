import json
import sqlite3
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "booking.db"
ROOMS_JSON = BASE_DIR / "data" / "rooms.json"
BOOKINGS_JSON = BASE_DIR / "data" / "bookings.json"

SCHEMA = """
CREATE TABLE IF NOT EXISTS rooms (
    id        TEXT PRIMARY KEY,
    name      TEXT NOT NULL,
    floor     INTEGER NOT NULL,
    capacity  INTEGER NOT NULL,
    equipment TEXT NOT NULL DEFAULT '[]',
    image     TEXT,
    status    TEXT NOT NULL DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS bookings (
    id          TEXT PRIMARY KEY,
    room_id     TEXT NOT NULL,
    date        TEXT NOT NULL,
    start_time  TEXT NOT NULL,
    end_time    TEXT NOT NULL,
    booked_by   TEXT NOT NULL,
    department  TEXT NOT NULL,
    purpose     TEXT,
    FOREIGN KEY (room_id) REFERENCES rooms (id)
);
"""


def get_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db():
    """Tạo bảng nếu chưa có, và nạp dữ liệu mẫu từ data/*.json khi CSDL còn trống."""
    conn = get_connection()
    conn.executescript(SCHEMA)

    room_count = conn.execute("SELECT COUNT(*) AS c FROM rooms").fetchone()["c"]
    if room_count == 0 and ROOMS_JSON.exists():
        rooms = json.loads(ROOMS_JSON.read_text(encoding="utf-8"))
        conn.executemany(
            """INSERT INTO rooms (id, name, floor, capacity, equipment, image, status)
               VALUES (:id, :name, :floor, :capacity, :equipment, :image, :status)""",
            [
                {
                    "id": r["id"],
                    "name": r["name"],
                    "floor": r["floor"],
                    "capacity": r["capacity"],
                    "equipment": json.dumps(r.get("equipment", []), ensure_ascii=False),
                    "image": r.get("image"),
                    "status": r.get("status", "active"),
                }
                for r in rooms
            ],
        )

    booking_count = conn.execute("SELECT COUNT(*) AS c FROM bookings").fetchone()["c"]
    if booking_count == 0 and BOOKINGS_JSON.exists():
        bookings = json.loads(BOOKINGS_JSON.read_text(encoding="utf-8"))
        conn.executemany(
            """INSERT INTO bookings (id, room_id, date, start_time, end_time, booked_by, department, purpose)
               VALUES (:id, :room_id, :date, :start_time, :end_time, :booked_by, :department, :purpose)""",
            [
                {
                    "id": b["id"],
                    "room_id": b["roomId"],
                    "date": b["date"],
                    "start_time": b["startTime"],
                    "end_time": b["endTime"],
                    "booked_by": b["bookedBy"],
                    "department": b["department"],
                    "purpose": b.get("purpose", ""),
                }
                for b in bookings
            ],
        )

    conn.commit()
    conn.close()


def row_to_room(row):
    return {
        "id": row["id"],
        "name": row["name"],
        "floor": row["floor"],
        "capacity": row["capacity"],
        "equipment": json.loads(row["equipment"]),
        "image": row["image"],
        "status": row["status"],
    }


def row_to_booking(row):
    return {
        "id": row["id"],
        "roomId": row["room_id"],
        "date": row["date"],
        "startTime": row["start_time"],
        "endTime": row["end_time"],
        "bookedBy": row["booked_by"],
        "department": row["department"],
        "purpose": row["purpose"],
    }


def fetch_all_rooms():
    conn = get_connection()
    rows = conn.execute("SELECT * FROM rooms ORDER BY floor, name").fetchall()
    conn.close()
    return [row_to_room(r) for r in rows]


def fetch_all_bookings():
    conn = get_connection()
    rows = conn.execute("SELECT * FROM bookings ORDER BY date, start_time").fetchall()
    conn.close()
    return [row_to_booking(r) for r in rows]
