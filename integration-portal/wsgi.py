"""Render / Gunicorn entry point — exposes the Flask app as a WSGI handler."""

from app import app  # noqa: F401 — app.py calls init_db() on import

if __name__ == "__main__":
    app.run()
