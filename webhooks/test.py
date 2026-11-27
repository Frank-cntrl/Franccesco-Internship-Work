import hmac
import hashlib
import base64
import json
import os
import io
import urllib.request
from datetime import datetime
from http.server import HTTPServer, BaseHTTPRequestHandler

from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow
from googleapiclient.discovery import build
from googleapiclient.http import MediaIoBaseUpload

# ── Configuration ──────────────────────────────────────────
# All secrets are read from environment variables. See .env.example for the
# full list of required keys.
SECRET = os.environ.get("WEBHOOK_SIGNING_SECRET", "").encode()

SLACK_WEBHOOK_URL = os.environ.get("SLACK_WEBHOOK_URL", "")

JOTTO_API_TOKEN = os.environ.get("JOTTO_API_TOKEN", "")
OAUTH_CREDENTIALS_PATH = os.path.join(os.path.dirname(__file__), "oauth-credentials.json")
OAUTH_TOKEN_PATH = os.path.join(os.path.dirname(__file__), "token.json")
GOOGLE_DRIVE_FOLDER_ID = os.environ.get("GOOGLE_DRIVE_FOLDER_ID", "")
GOOGLE_DRIVE_SCOPES = ["https://www.googleapis.com/auth/drive.file"]

MIRO_ACCESS_TOKEN = os.environ.get("MIRO_ACCESS_TOKEN", "")
MIRO_BOARD_ID = os.environ.get("MIRO_BOARD_ID", "")

INTEGRATIONS = {
    "slack": {
        "enabled": bool(SLACK_WEBHOOK_URL),
        "url": SLACK_WEBHOOK_URL,
        "format": "slack",
    },
    "google_drive": {
        "enabled": bool(GOOGLE_DRIVE_FOLDER_ID and os.path.exists(OAUTH_CREDENTIALS_PATH)),
    },
    "miro": {
        "enabled": bool(MIRO_ACCESS_TOKEN and MIRO_BOARD_ID),
    },
    # "zapier": {
    #     "enabled": False,
    #     "url": "https://hooks.zapier.com/hooks/catch/...",
    #     "format": "raw",
    # },
}


# ── Google Drive ───────────────────────────────────────────

_drive_service = None

def get_drive_credentials():
    """Load or refresh OAuth2 credentials, prompting login on first run."""
    creds = None
    if os.path.exists(OAUTH_TOKEN_PATH):
        creds = Credentials.from_authorized_user_file(OAUTH_TOKEN_PATH, GOOGLE_DRIVE_SCOPES)
    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
        else:
            flow = InstalledAppFlow.from_client_secrets_file(OAUTH_CREDENTIALS_PATH, GOOGLE_DRIVE_SCOPES)
            creds = flow.run_local_server(port=0)
        with open(OAUTH_TOKEN_PATH, "w") as f:
            f.write(creds.to_json())
    return creds

def get_drive_service():
    global _drive_service
    if _drive_service is None:
        creds = get_drive_credentials()
        _drive_service = build("drive", "v3", credentials=creds)
    return _drive_service


def find_or_create_folder(name, parent_id):
    """Find a subfolder by name under parent_id, or create it."""
    service = get_drive_service()
    query = (
        f"name='{name}' and '{parent_id}' in parents "
        f"and mimeType='application/vnd.google-apps.folder' and trashed=false"
    )
    results = service.files().list(q=query, fields="files(id)").execute()
    files = results.get("files", [])
    if files:
        return files[0]["id"]

    metadata = {
        "name": name,
        "mimeType": "application/vnd.google-apps.folder",
        "parents": [parent_id],
    }
    folder = service.files().create(body=metadata, fields="id").execute()
    return folder["id"]


def upload_to_drive(filename, content_bytes, mime_type, folder_id, description=""):
    """Upload a file to a specific Google Drive folder."""
    service = get_drive_service()
    metadata = {
        "name": filename,
        "parents": [folder_id],
        "description": description,
    }
    media = MediaIoBaseUpload(io.BytesIO(content_bytes), mimetype=mime_type, resumable=True)
    uploaded = service.files().create(body=metadata, media_body=media, fields="id,webViewLink").execute()
    return uploaded


def archive_to_google_drive(event_type, payload):
    """Archive a Jotto response to Google Drive."""
    data = payload.get("data", payload)
    sequence = data.get("sequence", {})
    response = data.get("response", {})
    prompt = data.get("prompt", {})
    respondent = data.get("respondent", {})
    metadata = response.get("metadata", {})

    content_type = response.get("contentType", "text")
    transcript_status = metadata.get("transcriptStatus")

    # For video/audio: only archive once transcription is complete
    if content_type in ("video", "audio") and transcript_status != "completed":
        print(f"  [google_drive] skipping — transcript status: {transcript_status}")
        return

    # For text: only archive on response.created to avoid duplicates
    if content_type == "text" and event_type != "response.created":
        print(f"  [google_drive] skipping — text response already archived on creation")
        return

    survey_name = sequence.get("name", "Unknown Survey")
    content = response.get("content", "")
    transcript = metadata.get("transcript", content)
    media_url = metadata.get("mediaUrl", "")
    response_id = response.get("id", "unknown")
    created_at = response.get("createdAt", "")
    respondent_name = respondent.get("name") or respondent.get("email") or "anonymous"
    prompt_text = prompt.get("promptText", "")

    try:
        date_str = datetime.fromisoformat(created_at.replace("Z", "+00:00")).strftime("%Y-%m-%d")
    except (ValueError, AttributeError):
        date_str = datetime.now().strftime("%Y-%m-%d")

    survey_folder = find_or_create_folder(survey_name, GOOGLE_DRIVE_FOLDER_ID)
    date_folder = find_or_create_folder(date_str, survey_folder)

    timestamp = datetime.now().strftime("%H%M%S")
    safe_name = respondent_name.replace("/", "-").replace("\\", "-")[:50]

    description = (
        f"Survey: {survey_name}\n"
        f"Respondent: {respondent_name}\n"
        f"Type: {content_type}\n"
        f"Date: {created_at}\n"
        f"Response ID: {response_id}"
    )

    transcript_parts = [
        f"Survey: {survey_name}",
        f"Date: {created_at}",
        f"Respondent: {respondent_name}",
        f"Response ID: {response_id}",
        f"Content Type: {content_type}",
    ]
    if media_url:
        transcript_parts.append(f"Recording URL: {media_url}")
    transcript_parts.extend([
        f"{'='*50}",
        f"",
        f"PROMPT:",
        prompt_text,
        f"",
        f"{'='*50}",
        f"",
        f"TRANSCRIPT:",
        transcript,
    ])
    transcript_content = "\n".join(transcript_parts) + "\n"

    transcript_file = upload_to_drive(
        f"{timestamp}_{safe_name}_transcript.txt",
        transcript_content.encode("utf-8"),
        "text/plain",
        date_folder,
        description,
    )
    print(f"  [google_drive] transcript uploaded → {transcript_file.get('webViewLink', transcript_file['id'])}")

    if content_type in ("video", "audio") and media_url:
        try:
            req = urllib.request.Request(media_url, headers={"User-Agent": "Jotto-Archiver/1.0"})
            with urllib.request.urlopen(req, timeout=60) as resp:
                media_bytes = resp.read()
                mime = resp.headers.get("Content-Type", "application/octet-stream")

            ext = media_url.rsplit(".", 1)[-1] if "." in media_url else "webm"
            media_file = upload_to_drive(
                f"{timestamp}_{safe_name}_recording.{ext}",
                media_bytes,
                mime,
                date_folder,
                description,
            )
            print(f"  [google_drive] recording uploaded → {media_file.get('webViewLink', media_file['id'])}")
        except Exception as e:
            print(f"  [google_drive] recording not downloadable (S3 private) — URL saved in transcript")
            print(f"  [google_drive] media URL: {media_url}")


# ── Miro ───────────────────────────────────────────────────

_miro_card_x = 0

def create_miro_card(event_type, payload):
    """Create a card on a Miro board for a Jotto response."""
    global _miro_card_x

    data = payload.get("data", payload)
    sequence = data.get("sequence", {})
    response = data.get("response", {})
    prompt = data.get("prompt", {})
    respondent = data.get("respondent", {})
    metadata = response.get("metadata", {})

    content_type = response.get("contentType", "text")
    transcript_status = metadata.get("transcriptStatus")

    if content_type in ("video", "audio") and transcript_status != "completed":
        print(f"  [miro] skipping — transcript status: {transcript_status}")
        return
    if content_type == "text" and event_type != "response.created":
        print(f"  [miro] skipping — text already created")
        return

    survey_name = sequence.get("name", "Unknown Survey")
    content = response.get("content", "")
    transcript = metadata.get("transcript", content)
    media_url = metadata.get("mediaUrl", "")
    respondent_name = respondent.get("name") or respondent.get("email") or "Anonymous"
    created_at = response.get("createdAt", "")
    prompt_text = prompt.get("promptText", "")[:100]

    content_parts = [
        f"<strong>{survey_name} — {respondent_name}</strong>",
        f"",
        f"Type: {content_type}",
        f"Date: {created_at[:10]}",
        f"Prompt: {prompt_text}",
        f"",
        f"Response: {transcript[:200]}",
    ]
    if media_url:
        content_parts.append(f"\nRecording: {media_url}")

    color_map = {"text": "light_yellow", "video": "light_blue", "audio": "light_green"}

    note_data = {
        "data": {
            "content": "\n".join(content_parts),
            "shape": "rectangle",
        },
        "style": {
            "fillColor": color_map.get(content_type, "light_yellow"),
            "textAlign": "left",
            "textAlignVertical": "top",
        },
        "position": {
            "x": _miro_card_x,
            "y": 0,
        },
        "geometry": {
            "width": 374,
        },
    }

    _miro_card_x += 400

    board_id = MIRO_BOARD_ID.replace("=", "%3D")
    url = f"https://api.miro.com/v2/boards/{board_id}/sticky_notes"
    req = urllib.request.Request(
        url,
        data=json.dumps(note_data).encode(),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {MIRO_ACCESS_TOKEN}",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        result = json.loads(resp.read())
        print(f"  [miro] sticky note created → {result.get('id')}")


# ── Formatters ─────────────────────────────────────────────

def format_slack(event_type, payload):
    """Build a Slack Block Kit message from a Jotto webhook event."""
    data = payload.get("data", payload)
    sequence = data.get("sequence", {})
    response = data.get("response", {})
    prompt = data.get("prompt", {})
    respondent = data.get("respondent", {})

    sequence_name = sequence.get("name") or data.get("sequenceName", "Unknown")

    header = (
        "New Survey Response" if event_type == "response.created"
        else "Survey Response Updated"
    )

    blocks = [
        {
            "type": "header",
            "text": {"type": "plain_text", "text": header},
        },
        {
            "type": "section",
            "fields": [
                {"type": "mrkdwn", "text": f"*Survey:*\n{sequence_name}"},
                {"type": "mrkdwn", "text": f"*Type:*\n`{response.get('contentType', 'unknown')}`"},
            ],
        },
    ]

    respondent_name = respondent.get("name") or respondent.get("email")
    if respondent_name:
        blocks.append({
            "type": "section",
            "fields": [
                {"type": "mrkdwn", "text": f"*Respondent:*\n{respondent_name}"},
            ],
        })

    content = response.get("content")
    prompt_text = prompt.get("promptText", "")
    if prompt_text or content:
        text_parts = []
        if prompt_text:
            text_parts.append(f"*Prompt:*\n_{prompt_text[:200]}_")
        if content:
            text_parts.append(f"*Response:*\n{content[:500]}")
        blocks.append({
            "type": "section",
            "text": {"type": "mrkdwn", "text": "\n\n".join(text_parts)},
        })

    response_id = response.get("id") or payload.get("id")
    if response_id:
        blocks.append({
            "type": "context",
            "elements": [
                {"type": "mrkdwn", "text": f"Response ID: `{response_id}`"},
            ],
        })

    return {"blocks": blocks}


def format_discord(event_type, payload):
    """Build a Discord embed message from a Jotto webhook event."""
    data = payload.get("data", payload)
    sequence_name = data.get("sequenceName", data.get("sequenceId", "Unknown"))

    title = (
        "New Survey Response" if event_type == "response.created"
        else "Survey Response Updated"
    )

    return {
        "embeds": [{
            "title": title,
            "color": 3447003,
            "fields": [
                {"name": "Survey", "value": sequence_name, "inline": True},
                {"name": "Event", "value": f"`{event_type}`", "inline": True},
            ],
        }]
    }


def format_raw(event_type, payload):
    """Pass through the original payload as-is (for Zapier, Make, generic)."""
    return {
        "event": event_type,
        "payload": payload,
    }


FORMATTERS = {
    "slack": format_slack,
    "discord": format_discord,
    "raw": format_raw,
}


# ── Dispatch ───────────────────────────────────────────────

def dispatch(event_type, payload):
    """Forward a verified webhook event to all enabled integrations."""
    for name, config in INTEGRATIONS.items():
        if not config.get("enabled"):
            continue

        if name == "google_drive":
            try:
                archive_to_google_drive(event_type, payload)
            except Exception as e:
                print(f"  [google_drive] error → {e}")
            continue

        if name == "miro":
            try:
                create_miro_card(event_type, payload)
            except Exception as e:
                print(f"  [miro] error → {e}")
            continue

        if not config.get("url"):
            continue
        formatter = FORMATTERS.get(config.get("format", "raw"), format_raw)
        body = formatter(event_type, payload)
        try:
            req = urllib.request.Request(
                config["url"],
                data=json.dumps(body).encode(),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=10) as resp:
                print(f"  [{name}] forwarded → {resp.status}")
        except Exception as e:
            print(f"  [{name}] error → {e}")


# ── Signature Verification & Server ───────────────────────

class WebhookHandler(BaseHTTPRequestHandler):
    def do_POST(self):
        content_length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(content_length)

        signature = (
            self.headers.get("X-Webhook-Signature")
            or self.headers.get("Webhook-Signature")
            or self.headers.get("Svix-Signature")
            or self.headers.get("X-Hub-Signature-256")
            or self.headers.get("X-Signature")
            or ""
        )


        # TODO: Signature verification disabled until Jotto's signing scheme is confirmed.
        # The webhook is authenticated by the secret URL (ngrok) for now.
        has_jotto_signature = bool(
            self.headers.get("X-Webhook-Signature")
            and self.headers.get("X-Webhook-Id")
            and self.headers.get("User-Agent", "").startswith("Jotto")
        )
        valid = has_jotto_signature

        print(f"\n{'='*60}")
        print(f"Jotto webhook received: {valid}")
        print(f"Headers:")
        for k, v in self.headers.items():
            print(f"  {k}: {v}")
        print(f"\nBody:\n{body.decode('utf-8', errors='replace')}")
        print(f"{'='*60}")

        if valid:
            try:
                payload = json.loads(body)
            except json.JSONDecodeError:
                payload = {"raw": body.decode("utf-8", errors="replace")}

            event_type = (
                self.headers.get("X-Webhook-Event")
                or payload.get("type")
                or payload.get("eventType")
                or "unknown"
            )
            print(f"Dispatching '{event_type}' to integrations...")
            dispatch(event_type, payload)

        self.send_response(200 if valid else 401)
        self.end_headers()
        self.wfile.write(b"OK" if valid else b"Invalid signature")


if __name__ == "__main__":
    port = 8088
    enabled = [k for k, v in INTEGRATIONS.items() if v.get("enabled")]

    if "google_drive" in enabled:
        print("Authenticating with Google Drive...")
        get_drive_service()
        print("Google Drive ready.")

    print(f"Listening on port {port}...")
    print(f"Active integrations: {enabled or 'none (add URLs above)'}")
    HTTPServer(("0.0.0.0", port), WebhookHandler).serve_forever()