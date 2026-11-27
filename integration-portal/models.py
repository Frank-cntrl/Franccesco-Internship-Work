import json
import os
import uuid
import time
from datetime import datetime, timezone

from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Text, primary_key=True, default=lambda: str(uuid.uuid4()))
    email = db.Column(db.Text, unique=True, nullable=False)
    webhook_token = db.Column(db.Text, unique=True, nullable=False, default=lambda: str(uuid.uuid4()))
    jotto_api_token = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    integrations = db.relationship("Integration", backref="user", cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "id": self.id,
            "email": self.email,
            "webhook_token": self.webhook_token,
            "jotto_api_token": self.jotto_api_token,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class Integration(db.Model):
    __tablename__ = "integrations"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    user_id = db.Column(db.Text, db.ForeignKey("users.id"), nullable=False)
    type = db.Column(db.Text, nullable=False)
    enabled = db.Column(db.Boolean, default=True)
    config = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    __table_args__ = (db.UniqueConstraint("user_id", "type", name="uq_user_integration_type"),)

    def to_dict(self):
        return {
            "id": self.id,
            "user_id": self.user_id,
            "type": self.type,
            "enabled": self.enabled,
            "config": json.loads(self.config) if self.config else {},
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class WebhookResponse(db.Model):
    __tablename__ = "webhook_responses"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    user_id = db.Column(db.Text, db.ForeignKey("users.id"), nullable=False)
    event_type = db.Column(db.Text, nullable=True)
    survey_name = db.Column(db.Text, nullable=True)
    respondent_name = db.Column(db.Text, nullable=True)
    respondent_email = db.Column(db.Text, nullable=True)
    prompt_text = db.Column(db.Text, nullable=True)
    content_type = db.Column(db.Text, nullable=True)
    content = db.Column(db.Text, nullable=True)
    transcript = db.Column(db.Text, nullable=True)
    raw_payload = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    def to_dict(self):
        media_url = None
        try:
            payload = json.loads(self.raw_payload) if self.raw_payload else {}
            media_url = payload.get("data", {}).get("response", {}).get("metadata", {}).get("mediaUrl")
        except (json.JSONDecodeError, AttributeError):
            pass

        return {
            "id": self.id,
            "user_id": self.user_id,
            "event_type": self.event_type,
            "survey_name": self.survey_name,
            "respondent_name": self.respondent_name,
            "respondent_email": self.respondent_email,
            "prompt_text": self.prompt_text,
            "content_type": self.content_type,
            "content": self.content,
            "transcript": self.transcript,
            "media_url": media_url,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


# ---------------------------------------------------------------------------
# Pairing models (replaces in-memory _pair_rooms / _pair_uploads)
# ---------------------------------------------------------------------------

PAIR_TTL = 3600  # rooms expire after 1 hour


class PairRoom(db.Model):
    __tablename__ = "pair_rooms"

    code = db.Column(db.Text, primary_key=True)
    created_at_ts = db.Column(db.Float, nullable=False, default=time.time)
    editor_active = db.Column(db.Boolean, default=True)
    extension_active = db.Column(db.Boolean, default=False)
    queue = db.Column(db.Text, nullable=False, default="[]")  # JSON array
    playback = db.Column(db.Text, nullable=False,
                         default='{"active": false, "queueIndex": 0, "playing": false}')
    overlay_config = db.Column(db.Text, nullable=False,
                               default='{"posX": 15, "posY": 80, "size": 25, "opacity": 1.0}')

    def get_queue(self):
        return json.loads(self.queue) if self.queue else []

    def set_queue(self, q):
        self.queue = json.dumps(q)

    def get_playback(self):
        return json.loads(self.playback) if self.playback else {}

    def set_playback(self, p):
        self.playback = json.dumps(p)

    def get_overlay_config(self):
        return json.loads(self.overlay_config) if self.overlay_config else {}

    def set_overlay_config(self, c):
        self.overlay_config = json.dumps(c)

    def is_expired(self):
        return time.time() - self.created_at_ts > PAIR_TTL


class PairUpload(db.Model):
    __tablename__ = "pair_uploads"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    room_code = db.Column(db.Text, db.ForeignKey("pair_rooms.code", ondelete="CASCADE"), nullable=False)
    video_id = db.Column(db.Text, nullable=False)
    data = db.Column(db.LargeBinary, nullable=False)
    content_type = db.Column(db.Text, nullable=False, default="video/mp4")
    title = db.Column(db.Text, nullable=True)
    size = db.Column(db.Integer, nullable=False, default=0)

    __table_args__ = (db.UniqueConstraint("room_code", "video_id", name="uq_room_video"),)


# ---------------------------------------------------------------------------
# Helper functions
# ---------------------------------------------------------------------------

def save_webhook_response(user_id, event_type, payload):
    data = payload.get("data", {})
    sequence = data.get("sequence", {})
    respondent = data.get("respondent", {})
    prompt = data.get("prompt", {})
    response = data.get("response", {})
    metadata = response.get("metadata", {})

    resp = WebhookResponse(
        user_id=user_id,
        event_type=event_type,
        survey_name=sequence.get("name"),
        respondent_name=respondent.get("name"),
        respondent_email=respondent.get("email"),
        prompt_text=prompt.get("promptText"),
        content_type=response.get("contentType"),
        content=response.get("content"),
        transcript=metadata.get("transcript"),
        raw_payload=json.dumps(payload),
    )
    db.session.add(resp)
    db.session.commit()
    return resp.to_dict()


def get_webhook_responses(user_id, since_id=None, limit=50):
    query = WebhookResponse.query.filter_by(user_id=user_id)
    if since_id:
        query = query.filter(WebhookResponse.id > since_id)
    query = query.order_by(WebhookResponse.id.desc()).limit(limit)
    return [r.to_dict() for r in query.all()]


def init_db(app):
    database_url = os.environ.get("DATABASE_URL", "sqlite:///integrations.db")
    # Neon/Heroku provide postgres:// but SQLAlchemy requires postgresql://
    if database_url.startswith("postgres://"):
        database_url = database_url.replace("postgres://", "postgresql://", 1)
    app.config.setdefault("SQLALCHEMY_DATABASE_URI", database_url)
    app.config.setdefault("SQLALCHEMY_TRACK_MODIFICATIONS", False)
    db.init_app(app)
    with app.app_context():
        db.create_all()


def get_or_create_user(email):
    user = User.query.filter_by(email=email).first()
    if not user:
        user = User(email=email)
        db.session.add(user)
        db.session.commit()
    return user.to_dict()


def get_user_by_token(webhook_token):
    user = User.query.filter_by(webhook_token=webhook_token).first()
    return user.to_dict() if user else None


def get_user_by_id(user_id):
    user = db.session.get(User, user_id)
    return user.to_dict() if user else None


def save_integration(user_id, integration_type, config_dict):
    config_json = json.dumps(config_dict)
    integration = Integration.query.filter_by(user_id=user_id, type=integration_type).first()
    if integration:
        integration.config = config_json
        integration.enabled = True
    else:
        integration = Integration(user_id=user_id, type=integration_type, config=config_json)
        db.session.add(integration)
    db.session.commit()
    return integration.to_dict()


def get_integrations(user_id):
    integrations = Integration.query.filter_by(user_id=user_id).all()
    return [i.to_dict() for i in integrations]


def get_integration(user_id, integration_type):
    integration = Integration.query.filter_by(user_id=user_id, type=integration_type).first()
    return integration.to_dict() if integration else None


def toggle_integration(user_id, integration_type):
    integration = Integration.query.filter_by(user_id=user_id, type=integration_type).first()
    if not integration:
        return None
    integration.enabled = not integration.enabled
    db.session.commit()
    return integration.enabled


def delete_integration(user_id, integration_type):
    integration = Integration.query.filter_by(user_id=user_id, type=integration_type).first()
    if integration:
        db.session.delete(integration)
        db.session.commit()
        return True
    return False


def update_user(user_id, **kwargs):
    user = db.session.get(User, user_id)
    if not user:
        return None
    for key, value in kwargs.items():
        if hasattr(user, key):
            setattr(user, key, value)
    db.session.commit()
    return user.to_dict()


# ---------------------------------------------------------------------------
# Pairing helper functions
# ---------------------------------------------------------------------------

def clean_expired_rooms():
    expired = PairRoom.query.filter(PairRoom.created_at_ts < time.time() - PAIR_TTL).all()
    for room in expired:
        PairUpload.query.filter_by(room_code=room.code).delete()
        db.session.delete(room)
    if expired:
        db.session.commit()


def get_or_none_room(code):
    room = db.session.get(PairRoom, code)
    if room and room.is_expired():
        PairUpload.query.filter_by(room_code=room.code).delete()
        db.session.delete(room)
        db.session.commit()
        return None
    return room
