from pathlib import Path

from flask import Flask, jsonify, render_template, send_from_directory

from database import fetch_all_bookings, fetch_all_rooms, init_db

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"

app = Flask(__name__)


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/rooms")
def rooms_page():
    return render_template("rooms.html")


@app.route("/bookings")
def bookings_page():
    return render_template("bookings.html")


@app.route("/api/rooms")
def api_rooms():
    return jsonify(fetch_all_rooms())


@app.route("/api/bookings")
def api_bookings():
    return jsonify(fetch_all_bookings())


@app.route("/data/<path:filename>")
def serve_data_file(filename):
    """Phục vụ trực tiếp các tệp JSON gốc (data/rooms.json, data/bookings.json)
    cho tính năng kiểm tra phòng trống trên trang Danh sách phòng họp."""
    return send_from_directory(DATA_DIR, filename)


if __name__ == "__main__":
    import os

    init_db()
    app.run(debug=True, port=int(os.environ.get("PORT", 5000)))
