"""Vercel serverless entry point — exposes the Flask app as a WSGI handler."""

import sys
import os

# Ensure the parent directory is on the path so imports work
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app import app  # noqa: E402 — app.py calls init_db() on import

# Vercel expects an `app` WSGI callable at module level
