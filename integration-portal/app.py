import os
import json

from flask import (
    Flask, request, redirect, url_for, render_template, flash, session
)

from models import (
    init_db, db, get_or_create_user, get_user_by_token, get_user_by_id,
    save_integration, get_integrations, get_integration,
    toggle_integration, delete_integration, update_user,
    save_webhook_response, get_webhook_responses,
    PairRoom, PairUpload, clean_expired_rooms, get_or_none_room,
)
from dispatch import (
    dispatch, fetch_miro_boards, fetch_google_drive_folders,
    fetch_discord_bot_guilds, fetch_jira_projects, fetch_jira_issue_types,
    refresh_jira_token, fetch_confluence_spaces,
)

app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY", "dev-secret-key-change-in-production")

# Initialize database with this app instance
init_db(app)

GOOGLE_OAUTH_CREDENTIALS_PATH = os.environ.get(
    "GOOGLE_OAUTH_CREDENTIALS_PATH",
    os.path.join(os.path.dirname(__file__), "..", "webhooks", "oauth-credentials.json"),
)
GOOGLE_DRIVE_SCOPES = ["https://www.googleapis.com/auth/drive.file"]

SLACK_CLIENT_ID = os.environ.get("SLACK_CLIENT_ID", "")
SLACK_CLIENT_SECRET = os.environ.get("SLACK_CLIENT_SECRET", "")

MIRO_CLIENT_ID = os.environ.get("MIRO_CLIENT_ID", "")
MIRO_CLIENT_SECRET = os.environ.get("MIRO_CLIENT_SECRET", "")

DROPBOX_APP_KEY = os.environ.get("DROPBOX_APP_KEY", "")
DROPBOX_APP_SECRET = os.environ.get("DROPBOX_APP_SECRET", "")

JIRA_CLIENT_ID = os.environ.get("JIRA_CLIENT_ID", "")
JIRA_CLIENT_SECRET = os.environ.get("JIRA_CLIENT_SECRET", "")

ZENDESK_CLIENT_ID = os.environ.get("ZENDESK_CLIENT_ID", "")
ZENDESK_CLIENT_SECRET = os.environ.get("ZENDESK_CLIENT_SECRET", "")
ZENDESK_SUBDOMAIN = os.environ.get("ZENDESK_SUBDOMAIN", "jotto")

SALESFORCE_CLIENT_ID = os.environ.get("SALESFORCE_CLIENT_ID", "")
SALESFORCE_CLIENT_SECRET = os.environ.get("SALESFORCE_CLIENT_SECRET", "")

INTERCOM_CLIENT_ID = os.environ.get("INTERCOM_CLIENT_ID", "")
INTERCOM_CLIENT_SECRET = os.environ.get("INTERCOM_CLIENT_SECRET", "")

ZOOM_CLIENT_ID = os.environ.get("ZOOM_CLIENT_ID", "")
ZOOM_CLIENT_SECRET = os.environ.get("ZOOM_CLIENT_SECRET", "")

BASE_URL = os.environ.get("BASE_URL", "http://localhost:5001").rstrip("/")
LOCAL_URL = os.environ.get("LOCAL_URL", "https://127.0.0.1:5001")


def _get_oauth_redirect_uri(path):
    return f"{BASE_URL}{path}"


def _load_google_oauth_config():
    # Support inline JSON via env var (for Vercel) or file path (for local dev)
    inline_json = os.environ.get("GOOGLE_OAUTH_CREDENTIALS_JSON")
    if inline_json:
        cred_data = json.loads(inline_json)
    else:
        with open(GOOGLE_OAUTH_CREDENTIALS_PATH) as f:
            cred_data = json.load(f)
    if "installed" in cred_data and "web" not in cred_data:
        cred_data["web"] = cred_data.pop("installed")
        cred_data["web"]["redirect_uris"] = [
            _get_oauth_redirect_uri("/oauth/google/callback")
        ]
    return cred_data


@app.before_request
def require_login():
    exempt_prefixes = ("/login", "/webhook/", "/oauth/", "/static/", "/api/")
    if any(request.path.startswith(p) for p in exempt_prefixes):
        return None
    if request.path == "/" and request.method == "POST":
        return None
    if "user_id" not in session:
        return redirect(url_for("login"))


# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------

@app.route("/login", methods=["GET"])
def login():
    return render_template("login.html")


@app.route("/login", methods=["POST"])
def login_post():
    email = request.form.get("email", "").strip()
    if not email:
        flash("Email is required.", "error")
        return redirect(url_for("login"))
    user = get_or_create_user(email)
    session["user_id"] = user["id"]
    session["email"] = user["email"]
    return redirect(url_for("dashboard"))


@app.route("/logout")
def logout():
    session.clear()
    return redirect(url_for("login"))


# ---------------------------------------------------------------------------
# Dashboard
# ---------------------------------------------------------------------------

@app.route("/")
def dashboard():
    user = get_user_by_id(session["user_id"])
    all_integrations = get_integrations(user["id"])
    integrations = {
        "slack": None,
        "miro": None,
        "google_drive": None,
        "dropbox": None,
        "discord": None,
        "make": None,
        "jira": None,
        "zendesk": None,
        "confluence": None,
        "salesforce": None,
        "intercom": None,
        "zoom": None,
    }
    for integ in all_integrations:
        integrations[integ["type"]] = integ

    # Always use the actual request URL for the webhook display
    # (BASE_URL is for OAuth redirects only — it may be localhost)
    base = request.host_url.rstrip("/")
    webhook_url = f"{base}/webhook/{user['webhook_token']}"

    return render_template(
        "dashboard.html",
        webhook_url=webhook_url,
        integrations=integrations,
        user=user,
    )


# ---------------------------------------------------------------------------
# Settings
# ---------------------------------------------------------------------------

@app.route("/settings", methods=["POST"])
def settings():
    token = request.form.get("jotto_api_token", "").strip()
    update_user(session["user_id"], jotto_api_token=token)
    flash("Settings saved.", "success")
    return redirect(url_for("dashboard"))


# ---------------------------------------------------------------------------
# Slack (OAuth)
# ---------------------------------------------------------------------------

@app.route("/integrations/slack", methods=["GET"])
def slack_setup():
    integration = get_integration(session["user_id"], "slack")
    return render_template("slack.html", integration=integration)


@app.route("/oauth/slack/start")
def slack_oauth_start():
    import urllib.parse
    redirect_uri = _get_oauth_redirect_uri("/oauth/slack/callback")
    session["slack_redirect_uri"] = redirect_uri
    params = urllib.parse.urlencode({
        "client_id": SLACK_CLIENT_ID,
        "scope": "incoming-webhook",
        "redirect_uri": redirect_uri,
        "state": session.get("user_id", ""),
    })
    return redirect(f"https://slack.com/oauth/v2/authorize?{params}")


@app.route("/oauth/slack/callback")
def slack_oauth_callback():
    import urllib.request as urlreq

    code = request.args.get("code")
    if not code:
        flash("Slack authorization was cancelled.", "error")
        return redirect(url_for("slack_setup"))

    try:
        redirect_uri = session.pop("slack_redirect_uri", None) or _get_oauth_redirect_uri("/oauth/slack/callback")
        token_url = "https://slack.com/api/oauth.v2.access"
        body = json.dumps({
            "client_id": SLACK_CLIENT_ID,
            "client_secret": SLACK_CLIENT_SECRET,
            "code": code,
            "redirect_uri": redirect_uri,
        }).encode()
        req = urlreq.Request(token_url, data=body, headers={"Content-Type": "application/json"}, method="POST")
        with urlreq.urlopen(req) as resp:
            data = json.loads(resp.read())

        if not data.get("ok"):
            flash(f"Slack error: {data.get('error', 'unknown')}", "error")
            return redirect(url_for("slack_setup"))

        incoming_webhook = data.get("incoming_webhook", {})
        user_id = request.args.get("state") or session.get("user_id")
        config = {
            "webhook_url": incoming_webhook.get("url", ""),
            "channel": incoming_webhook.get("channel", ""),
            "channel_id": incoming_webhook.get("channel_id", ""),
            "team_name": data.get("team", {}).get("name", ""),
            "access_token": data.get("access_token", ""),
        }
        save_integration(user_id, "slack", config)
        flash(f"Slack connected to #{config['channel']}!", "success")
    except Exception as e:
        flash(f"Slack OAuth failed: {e}", "error")

    return redirect(url_for("slack_setup"))


# ---------------------------------------------------------------------------
# Miro (OAuth)
# ---------------------------------------------------------------------------

@app.route("/integrations/miro", methods=["GET"])
def miro_setup():
    integration = get_integration(session["user_id"], "miro")
    boards = None
    if integration:
        config = integration.get("config", {})
        if config.get("access_token"):
            try:
                boards = fetch_miro_boards(config["access_token"])
            except Exception as e:
                flash(f"Failed to load Miro boards: {e}", "error")
    return render_template("miro.html", integration=integration, boards=boards)


@app.route("/integrations/miro", methods=["POST"])
def miro_save():
    board_id = request.form.get("board_id", "").strip()
    integration = get_integration(session["user_id"], "miro")
    if not integration:
        flash("Connect Miro first.", "error")
        return redirect(url_for("miro_setup"))
    config = dict(integration.get("config", {}))
    config["board_id"] = board_id
    save_integration(session["user_id"], "miro", config)
    flash("Miro board saved.", "success")
    return redirect(url_for("dashboard"))


@app.route("/oauth/miro/start")
def miro_oauth_start():
    import urllib.parse
    redirect_uri = _get_oauth_redirect_uri("/oauth/miro/callback")
    session["miro_redirect_uri"] = redirect_uri
    params = urllib.parse.urlencode({
        "response_type": "code",
        "client_id": MIRO_CLIENT_ID,
        "redirect_uri": redirect_uri,
        "state": session.get("user_id", ""),
    })
    return redirect(f"https://miro.com/oauth/authorize?{params}")


@app.route("/oauth/miro/callback")
def miro_oauth_callback():
    import urllib.request as urlreq
    import urllib.parse

    code = request.args.get("code")
    if not code:
        flash("Miro authorization was cancelled.", "error")
        return redirect(url_for("miro_setup"))

    try:
        redirect_uri = session.pop("miro_redirect_uri", None) or _get_oauth_redirect_uri("/oauth/miro/callback")
        token_url = "https://api.miro.com/v1/oauth/token"
        body = urllib.parse.urlencode({
            "grant_type": "authorization_code",
            "client_id": MIRO_CLIENT_ID,
            "client_secret": MIRO_CLIENT_SECRET,
            "code": code,
            "redirect_uri": redirect_uri,
        }).encode()
        req = urlreq.Request(token_url, data=body, headers={"Content-Type": "application/x-www-form-urlencoded"}, method="POST")
        with urlreq.urlopen(req) as resp:
            data = json.loads(resp.read())

        access_token = data.get("access_token", "")
        if not access_token:
            flash("Miro error: no access token returned", "error")
            return redirect(url_for("miro_setup"))

        user_id = request.args.get("state") or session.get("user_id")
        config = {
            "access_token": access_token,
            "refresh_token": data.get("refresh_token", ""),
            "team_id": str(data.get("team_id", "")),
        }
        save_integration(user_id, "miro", config)
        flash("Miro connected! Now select a board below.", "success")
    except Exception as e:
        flash(f"Miro OAuth failed: {e}", "error")

    return redirect(url_for("miro_setup"))


# ---------------------------------------------------------------------------
# Google Drive
# ---------------------------------------------------------------------------

@app.route("/integrations/google-drive", methods=["GET"])
def google_drive_setup():
    integration = get_integration(session["user_id"], "google_drive")
    folders = []
    if integration:
        config = integration.get("config", {})
        if config.get("refresh_token"):
            try:
                folders = fetch_google_drive_folders(config)
            except Exception as e:
                flash(f"Failed to load Google Drive folders: {e}", "error")
    return render_template(
        "gdrive.html", integration=integration, folders=folders
    )


@app.route("/integrations/google-drive", methods=["POST"])
def google_drive_save():
    folder_id = request.form.get("folder_id", "").strip()
    integration = get_integration(session["user_id"], "google_drive")
    if not integration:
        flash("Connect Google Drive first.", "error")
        return redirect(url_for("google_drive_setup"))
    config = dict(integration.get("config", {}))
    config["folder_id"] = folder_id
    save_integration(session["user_id"], "google_drive", config)
    flash("Google Drive folder saved.", "success")
    return redirect(url_for("dashboard"))


@app.route("/integrations/google-drive/create-folder", methods=["POST"])
def google_drive_create_folder():
    from google.oauth2.credentials import Credentials
    from googleapiclient.discovery import build

    folder_name = request.form.get("new_folder_name", "").strip()
    if not folder_name:
        flash("Folder name is required.", "error")
        return redirect(url_for("google_drive_setup"))

    integration = get_integration(session["user_id"], "google_drive")
    if not integration or not integration.get("config", {}).get("refresh_token"):
        flash("Connect Google Drive first.", "error")
        return redirect(url_for("google_drive_setup"))

    config = dict(integration["config"])
    try:
        creds = Credentials(
            token=config.get("token"),
            refresh_token=config["refresh_token"],
            client_id=config["client_id"],
            client_secret=config["client_secret"],
            token_uri="https://oauth2.googleapis.com/token",
        )
        if creds.expired or not creds.valid:
            from google.auth.transport.requests import Request
            creds.refresh(Request())
            config["token"] = creds.token

        service = build("drive", "v3", credentials=creds)
        folder = service.files().create(
            body={
                "name": folder_name,
                "mimeType": "application/vnd.google-apps.folder",
            },
            fields="id",
        ).execute()

        config["folder_id"] = folder["id"]
        save_integration(session["user_id"], "google_drive", config)
        flash(f'Folder "{folder_name}" created and selected.', "success")
    except Exception as e:
        flash(f"Failed to create folder: {e}", "error")

    return redirect(url_for("google_drive_setup"))


@app.route("/oauth/google/start")
def google_oauth_start():
    from google_auth_oauthlib.flow import Flow

    try:
        redirect_uri = _get_oauth_redirect_uri("/oauth/google/callback")
        session["google_redirect_uri"] = redirect_uri
        cred_data = _load_google_oauth_config()
        flow = Flow.from_client_config(
            cred_data,
            scopes=GOOGLE_DRIVE_SCOPES,
            redirect_uri=redirect_uri,
        )
        authorization_url, state = flow.authorization_url(
            access_type="offline", prompt="consent"
        )
        session["google_oauth_state"] = state
        return redirect(authorization_url)
    except Exception as e:
        flash(f"Failed to start Google OAuth: {e}", "error")
        return redirect(url_for("google_drive_setup"))


@app.route("/oauth/google/callback")
def google_oauth_callback():
    from google_auth_oauthlib.flow import Flow

    try:
        redirect_uri = session.pop("google_redirect_uri", None) or _get_oauth_redirect_uri("/oauth/google/callback")
        cred_data = _load_google_oauth_config()
        flow = Flow.from_client_config(
            cred_data,
            scopes=GOOGLE_DRIVE_SCOPES,
            redirect_uri=redirect_uri,
        )
        flow.fetch_token(authorization_response=request.url)
        credentials = flow.credentials
        config = {
            "token": credentials.token,
            "refresh_token": credentials.refresh_token,
            "client_id": credentials.client_id,
            "client_secret": credentials.client_secret,
        }
        save_integration(session["user_id"], "google_drive", config)
        flash("Google Drive connected!", "success")
    except Exception as e:
        flash(f"Google OAuth failed: {e}", "error")
    return redirect(url_for("google_drive_setup"))


# ---------------------------------------------------------------------------
# Dropbox (OAuth)
# ---------------------------------------------------------------------------

@app.route("/integrations/dropbox", methods=["GET"])
def dropbox_setup():
    integration = get_integration(session["user_id"], "dropbox")
    return render_template("dropbox.html", integration=integration)


@app.route("/integrations/dropbox", methods=["POST"])
def dropbox_save():
    folder_path = request.form.get("folder_path", "/Jotto").strip()
    integration = get_integration(session["user_id"], "dropbox")
    if not integration:
        flash("Connect Dropbox first.", "error")
        return redirect(url_for("dropbox_setup"))
    config = dict(integration.get("config", {}))
    config["folder_path"] = folder_path
    save_integration(session["user_id"], "dropbox", config)
    flash("Dropbox folder saved.", "success")
    return redirect(url_for("dashboard"))


@app.route("/oauth/dropbox/start")
def dropbox_oauth_start():
    import urllib.parse
    redirect_uri = _get_oauth_redirect_uri("/oauth/dropbox/callback")
    session["dropbox_redirect_uri"] = redirect_uri
    params = urllib.parse.urlencode({
        "client_id": DROPBOX_APP_KEY,
        "response_type": "code",
        "redirect_uri": redirect_uri,
        "state": session.get("user_id", ""),
        "token_access_type": "offline",
    })
    return redirect(f"https://www.dropbox.com/oauth2/authorize?{params}")


@app.route("/oauth/dropbox/callback")
def dropbox_oauth_callback():
    import urllib.request as urlreq
    import urllib.parse
    import base64

    code = request.args.get("code")
    if not code:
        flash("Dropbox authorization was cancelled.", "error")
        return redirect(url_for("dropbox_setup"))

    try:
        redirect_uri = session.pop("dropbox_redirect_uri", None) or _get_oauth_redirect_uri("/oauth/dropbox/callback")
        token_url = "https://api.dropboxapi.com/oauth2/token"
        body = urllib.parse.urlencode({
            "code": code,
            "grant_type": "authorization_code",
            "redirect_uri": redirect_uri,
        }).encode()
        credentials = base64.b64encode(f"{DROPBOX_APP_KEY}:{DROPBOX_APP_SECRET}".encode()).decode()
        req = urlreq.Request(
            token_url,
            data=body,
            headers={
                "Content-Type": "application/x-www-form-urlencoded",
                "Authorization": f"Basic {credentials}",
            },
            method="POST",
        )
        with urlreq.urlopen(req) as resp:
            data = json.loads(resp.read())

        access_token = data.get("access_token", "")
        if not access_token:
            flash("Dropbox error: no access token returned", "error")
            return redirect(url_for("dropbox_setup"))

        user_id = request.args.get("state") or session.get("user_id")
        config = {
            "access_token": access_token,
            "refresh_token": data.get("refresh_token", ""),
            "account_id": data.get("account_id", ""),
            "folder_path": "/Jotto",
        }
        save_integration(user_id, "dropbox", config)
        flash("Dropbox connected!", "success")
    except Exception as e:
        flash(f"Dropbox OAuth failed: {e}", "error")

    return redirect(url_for("dropbox_setup"))


# ---------------------------------------------------------------------------
# Discord (webhook URL — no OAuth needed)
# ---------------------------------------------------------------------------

@app.route("/integrations/discord", methods=["GET"])
def discord_setup():
    integration = get_integration(session["user_id"], "discord")
    guilds = []
    try:
        guilds = fetch_discord_bot_guilds()
    except Exception as e:
        flash(f"Could not load Discord servers: {e}", "error")
    return render_template("discord.html", integration=integration, guilds=guilds)


@app.route("/integrations/discord", methods=["POST"])
def discord_save():
    guild_id = request.form.get("guild_id", "").strip()
    guild_name = request.form.get("guild_name", "").strip()
    if not guild_id:
        flash("Please select a server.", "error")
        return redirect(url_for("discord_setup"))

    config = {"guild_id": guild_id, "guild_name": guild_name}
    save_integration(session["user_id"], "discord", config)
    flash(f"Discord connected to {guild_name}!", "success")
    return redirect(url_for("discord_setup"))


# ---------------------------------------------------------------------------
# Make.com
# ---------------------------------------------------------------------------

@app.route("/integrations/make", methods=["GET"])
def make_setup():
    integration = get_integration(session["user_id"], "make")
    return render_template("make.html", integration=integration)


@app.route("/integrations/make", methods=["POST"])
def make_save():
    webhook_url = request.form.get("webhook_url", "").strip()
    if not webhook_url or "make.com" not in webhook_url:
        flash("Please enter a valid Make.com webhook URL.", "error")
        return redirect(url_for("make_setup"))

    config = {"webhook_url": webhook_url}
    save_integration(session["user_id"], "make", config)
    flash("Make.com connected!", "success")
    return redirect(url_for("make_setup"))


# ---------------------------------------------------------------------------
# Jira (OAuth)
# ---------------------------------------------------------------------------

@app.route("/integrations/jira", methods=["GET"])
def jira_setup():
    integration = get_integration(session["user_id"], "jira")
    projects = None
    issue_types = None
    if integration:
        config = integration.get("config", {})
        if config.get("access_token") and config.get("cloud_id"):
            access_token = config["access_token"]
            cloud_id = config["cloud_id"]
            try:
                projects = fetch_jira_projects(access_token, cloud_id)
            except Exception:
                if config.get("refresh_token") and config.get("client_id"):
                    try:
                        new_access, new_refresh = refresh_jira_token(config)
                        config = dict(config)
                        config["access_token"] = new_access
                        config["refresh_token"] = new_refresh
                        save_integration(session["user_id"], "jira", config)
                        access_token = new_access
                        projects = fetch_jira_projects(access_token, cloud_id)
                    except Exception as e:
                        flash(f"Failed to load Jira projects: {e}", "error")
                else:
                    flash("Jira token expired. Please reconnect.", "error")
            if projects and config.get("project_key"):
                try:
                    issue_types = fetch_jira_issue_types(access_token, cloud_id, config["project_key"])
                except Exception:
                    pass
    return render_template("jira.html", integration=integration, projects=projects, issue_types=issue_types)


@app.route("/integrations/jira", methods=["POST"])
def jira_save():
    project_key = request.form.get("project_key", "").strip()
    issue_type = request.form.get("issue_type", "Task").strip()
    if not project_key:
        flash("Please select a project.", "error")
        return redirect(url_for("jira_setup"))

    integration = get_integration(session["user_id"], "jira")
    if not integration:
        flash("Connect Jira first.", "error")
        return redirect(url_for("jira_setup"))
    config = dict(integration.get("config", {}))
    config["project_key"] = project_key
    config["issue_type"] = issue_type
    save_integration(session["user_id"], "jira", config)
    flash("Jira project saved.", "success")
    return redirect(url_for("dashboard"))


@app.route("/oauth/jira/start")
def jira_oauth_start():
    import urllib.parse
    redirect_uri = _get_oauth_redirect_uri("/oauth/jira/callback")
    session["jira_redirect_uri"] = redirect_uri
    params = urllib.parse.urlencode({
        "audience": "api.atlassian.com",
        "client_id": JIRA_CLIENT_ID,
        "scope": "read:jira-work write:jira-work offline_access",
        "redirect_uri": redirect_uri,
        "state": session.get("user_id", ""),
        "response_type": "code",
        "prompt": "consent",
    })
    return redirect(f"https://auth.atlassian.com/authorize?{params}")


@app.route("/oauth/jira/callback")
def jira_oauth_callback():
    import urllib.request as urlreq

    code = request.args.get("code")
    if not code:
        flash("Jira authorization was cancelled.", "error")
        return redirect(url_for("jira_setup"))

    try:
        redirect_uri = session.pop("jira_redirect_uri", None) or _get_oauth_redirect_uri("/oauth/jira/callback")

        token_url = "https://auth.atlassian.com/oauth/token"
        body = json.dumps({
            "grant_type": "authorization_code",
            "client_id": JIRA_CLIENT_ID,
            "client_secret": JIRA_CLIENT_SECRET,
            "code": code,
            "redirect_uri": redirect_uri,
        }).encode()
        req = urlreq.Request(token_url, data=body, headers={"Content-Type": "application/json"}, method="POST")
        with urlreq.urlopen(req) as resp:
            token_data = json.loads(resp.read())

        access_token = token_data.get("access_token", "")
        if not access_token:
            flash("Jira error: no access token returned", "error")
            return redirect(url_for("jira_setup"))

        res_req = urlreq.Request(
            "https://api.atlassian.com/oauth/token/accessible-resources",
            headers={
                "Authorization": f"Bearer {access_token}",
                "Accept": "application/json",
            },
            method="GET",
        )
        with urlreq.urlopen(res_req) as resp:
            resources = json.loads(resp.read())

        if not resources:
            flash("No Jira sites found for this account.", "error")
            return redirect(url_for("jira_setup"))

        cloud_id = resources[0]["id"]
        site_name = resources[0].get("name", "Jira")

        user_id = request.args.get("state") or session.get("user_id")
        config = {
            "access_token": access_token,
            "refresh_token": token_data.get("refresh_token", ""),
            "cloud_id": cloud_id,
            "site_name": site_name,
            "client_id": JIRA_CLIENT_ID,
            "client_secret": JIRA_CLIENT_SECRET,
        }

        existing = get_integration(user_id, "jira")
        if existing:
            old_config = existing.get("config", {})
            config.setdefault("project_key", old_config.get("project_key", ""))
            config.setdefault("issue_type", old_config.get("issue_type", "Task"))

        save_integration(user_id, "jira", config)
        flash(f"Jira connected to {site_name}! Now select a project below.", "success")
    except Exception as e:
        flash(f"Jira OAuth failed: {e}", "error")

    return redirect(url_for("jira_setup"))


# ---------------------------------------------------------------------------
# Zendesk (OAuth)
# ---------------------------------------------------------------------------

@app.route("/integrations/zendesk", methods=["GET"])
def zendesk_setup():
    integration = get_integration(session["user_id"], "zendesk")
    return render_template("zendesk.html", integration=integration)


@app.route("/oauth/zendesk/start")
def zendesk_oauth_start():
    import urllib.parse
    redirect_uri = _get_oauth_redirect_uri("/oauth/zendesk/callback")
    session["zendesk_redirect_uri"] = redirect_uri
    params = urllib.parse.urlencode({
        "response_type": "code",
        "redirect_uri": redirect_uri,
        "client_id": ZENDESK_CLIENT_ID,
        "scope": "read write",
        "state": session.get("user_id", ""),
    })
    return redirect(f"https://{ZENDESK_SUBDOMAIN}.zendesk.com/oauth/authorizations/new?{params}")


@app.route("/oauth/zendesk/callback")
def zendesk_oauth_callback():
    import urllib.request as urlreq

    code = request.args.get("code")
    if not code:
        flash("Zendesk authorization was cancelled.", "error")
        return redirect(url_for("zendesk_setup"))

    try:
        redirect_uri = session.pop("zendesk_redirect_uri", None) or _get_oauth_redirect_uri("/oauth/zendesk/callback")

        token_url = f"https://{ZENDESK_SUBDOMAIN}.zendesk.com/oauth/tokens"
        body = json.dumps({
            "grant_type": "authorization_code",
            "code": code,
            "client_id": ZENDESK_CLIENT_ID,
            "client_secret": ZENDESK_CLIENT_SECRET,
            "redirect_uri": redirect_uri,
            "scope": "read write",
        }).encode()
        req = urlreq.Request(token_url, data=body, headers={"Content-Type": "application/json"}, method="POST")
        with urlreq.urlopen(req) as resp:
            token_data = json.loads(resp.read())

        access_token = token_data.get("access_token", "")
        if not access_token:
            flash("Zendesk error: no access token returned", "error")
            return redirect(url_for("zendesk_setup"))

        user_id = request.args.get("state") or session.get("user_id")
        config = {
            "access_token": access_token,
            "subdomain": ZENDESK_SUBDOMAIN,
        }
        save_integration(user_id, "zendesk", config)
        flash("Zendesk connected!", "success")
    except Exception as e:
        flash(f"Zendesk OAuth failed: {e}", "error")

    return redirect(url_for("zendesk_setup"))


# ---------------------------------------------------------------------------
# Confluence (OAuth — reuses Atlassian app from Jira)
# ---------------------------------------------------------------------------

@app.route("/integrations/confluence", methods=["GET"])
def confluence_setup():
    integration = get_integration(session["user_id"], "confluence")
    spaces = None
    if integration:
        config = integration.get("config", {})
        if config.get("access_token") and config.get("cloud_id"):
            try:
                spaces = fetch_confluence_spaces(config["access_token"], config["cloud_id"])
            except Exception:
                if config.get("refresh_token") and config.get("client_id"):
                    try:
                        from dispatch import refresh_jira_token as _refresh
                        new_access, new_refresh = _refresh(config)
                        config = dict(config)
                        config["access_token"] = new_access
                        config["refresh_token"] = new_refresh
                        save_integration(session["user_id"], "confluence", config)
                        spaces = fetch_confluence_spaces(new_access, config["cloud_id"])
                    except Exception as e:
                        flash(f"Failed to load Confluence spaces: {e}", "error")
                else:
                    flash("Confluence token expired. Please reconnect.", "error")
    return render_template("confluence.html", integration=integration, spaces=spaces)


@app.route("/integrations/confluence", methods=["POST"])
def confluence_save():
    space_id = request.form.get("space_id", "").strip()
    if not space_id:
        flash("Please select a space.", "error")
        return redirect(url_for("confluence_setup"))
    integration = get_integration(session["user_id"], "confluence")
    if not integration:
        flash("Connect Confluence first.", "error")
        return redirect(url_for("confluence_setup"))
    config = dict(integration.get("config", {}))
    config["space_id"] = space_id
    save_integration(session["user_id"], "confluence", config)
    flash("Confluence space saved.", "success")
    return redirect(url_for("dashboard"))


@app.route("/oauth/confluence/start")
def confluence_oauth_start():
    import urllib.parse
    redirect_uri = _get_oauth_redirect_uri("/oauth/confluence/callback")
    session["confluence_redirect_uri"] = redirect_uri
    params = urllib.parse.urlencode({
        "audience": "api.atlassian.com",
        "client_id": JIRA_CLIENT_ID,
        "scope": "read:space:confluence read:page:confluence write:page:confluence read:confluence-space.summary read:confluence-content.all write:confluence-content offline_access",
        "redirect_uri": redirect_uri,
        "state": session.get("user_id", ""),
        "response_type": "code",
        "prompt": "consent",
    })
    return redirect(f"https://auth.atlassian.com/authorize?{params}")


@app.route("/oauth/confluence/callback")
def confluence_oauth_callback():
    import urllib.request as urlreq

    code = request.args.get("code")
    if not code:
        flash("Confluence authorization was cancelled.", "error")
        return redirect(url_for("confluence_setup"))

    try:
        redirect_uri = session.pop("confluence_redirect_uri", None) or _get_oauth_redirect_uri("/oauth/confluence/callback")

        body = json.dumps({
            "grant_type": "authorization_code",
            "client_id": JIRA_CLIENT_ID,
            "client_secret": JIRA_CLIENT_SECRET,
            "code": code,
            "redirect_uri": redirect_uri,
        }).encode()
        req = urlreq.Request("https://auth.atlassian.com/oauth/token", data=body,
                             headers={"Content-Type": "application/json"}, method="POST")
        with urlreq.urlopen(req) as resp:
            token_data = json.loads(resp.read())

        access_token = token_data.get("access_token", "")
        if not access_token:
            flash("Confluence error: no access token returned", "error")
            return redirect(url_for("confluence_setup"))

        res_req = urlreq.Request(
            "https://api.atlassian.com/oauth/token/accessible-resources",
            headers={"Authorization": f"Bearer {access_token}", "Accept": "application/json"},
            method="GET",
        )
        with urlreq.urlopen(res_req) as resp:
            resources = json.loads(resp.read())

        if not resources:
            flash("No Atlassian sites found.", "error")
            return redirect(url_for("confluence_setup"))

        cloud_id = resources[0]["id"]
        site_name = resources[0].get("name", "Confluence")

        user_id = request.args.get("state") or session.get("user_id")
        config = {
            "access_token": access_token,
            "refresh_token": token_data.get("refresh_token", ""),
            "cloud_id": cloud_id,
            "site_name": site_name,
            "client_id": JIRA_CLIENT_ID,
            "client_secret": JIRA_CLIENT_SECRET,
        }
        existing = get_integration(user_id, "confluence")
        if existing:
            config.setdefault("space_id", existing.get("config", {}).get("space_id", ""))

        save_integration(user_id, "confluence", config)
        flash(f"Confluence connected to {site_name}! Now select a space below.", "success")
    except Exception as e:
        flash(f"Confluence OAuth failed: {e}", "error")

    return redirect(url_for("confluence_setup"))


# ---------------------------------------------------------------------------
# Salesforce (OAuth)
# ---------------------------------------------------------------------------

@app.route("/integrations/salesforce", methods=["GET"])
def salesforce_setup():
    integration = get_integration(session["user_id"], "salesforce")
    return render_template("salesforce.html", integration=integration)


@app.route("/oauth/salesforce/start")
def salesforce_oauth_start():
    import urllib.parse
    redirect_uri = _get_oauth_redirect_uri("/oauth/salesforce/callback")
    session["salesforce_redirect_uri"] = redirect_uri
    params = urllib.parse.urlencode({
        "response_type": "code",
        "client_id": SALESFORCE_CLIENT_ID,
        "redirect_uri": redirect_uri,
        "scope": "full refresh_token",
        "state": session.get("user_id", ""),
    })
    return redirect(f"https://login.salesforce.com/services/oauth2/authorize?{params}")


@app.route("/oauth/salesforce/callback")
def salesforce_oauth_callback():
    import urllib.request as urlreq
    import urllib.parse

    code = request.args.get("code")
    if not code:
        flash("Salesforce authorization was cancelled.", "error")
        return redirect(url_for("salesforce_setup"))

    try:
        redirect_uri = session.pop("salesforce_redirect_uri", None) or _get_oauth_redirect_uri("/oauth/salesforce/callback")

        body = urllib.parse.urlencode({
            "grant_type": "authorization_code",
            "client_id": SALESFORCE_CLIENT_ID,
            "client_secret": SALESFORCE_CLIENT_SECRET,
            "code": code,
            "redirect_uri": redirect_uri,
        }).encode()
        req = urlreq.Request("https://login.salesforce.com/services/oauth2/token", data=body,
                             headers={"Content-Type": "application/x-www-form-urlencoded"}, method="POST")
        with urlreq.urlopen(req) as resp:
            token_data = json.loads(resp.read())

        access_token = token_data.get("access_token", "")
        if not access_token:
            flash("Salesforce error: no access token returned", "error")
            return redirect(url_for("salesforce_setup"))

        user_id = request.args.get("state") or session.get("user_id")
        config = {
            "access_token": access_token,
            "refresh_token": token_data.get("refresh_token", ""),
            "instance_url": token_data.get("instance_url", ""),
            "client_id": SALESFORCE_CLIENT_ID,
            "client_secret": SALESFORCE_CLIENT_SECRET,
        }
        save_integration(user_id, "salesforce", config)
        flash("Salesforce connected!", "success")
    except Exception as e:
        flash(f"Salesforce OAuth failed: {e}", "error")

    return redirect(url_for("salesforce_setup"))


# ---------------------------------------------------------------------------
# Intercom (OAuth)
# ---------------------------------------------------------------------------

@app.route("/integrations/intercom", methods=["GET"])
def intercom_setup():
    integration = get_integration(session["user_id"], "intercom")
    return render_template("intercom.html", integration=integration)


@app.route("/oauth/intercom/start")
def intercom_oauth_start():
    import urllib.parse
    redirect_uri = _get_oauth_redirect_uri("/oauth/intercom/callback")
    session["intercom_redirect_uri"] = redirect_uri
    params = urllib.parse.urlencode({
        "client_id": INTERCOM_CLIENT_ID,
        "redirect_uri": redirect_uri,
        "state": session.get("user_id", ""),
    })
    return redirect(f"https://app.intercom.com/oauth?{params}")


@app.route("/oauth/intercom/callback")
def intercom_oauth_callback():
    import urllib.request as urlreq

    code = request.args.get("code")
    if not code:
        flash("Intercom authorization was cancelled.", "error")
        return redirect(url_for("intercom_setup"))

    try:
        redirect_uri = session.pop("intercom_redirect_uri", None) or _get_oauth_redirect_uri("/oauth/intercom/callback")

        body = json.dumps({
            "client_id": INTERCOM_CLIENT_ID,
            "client_secret": INTERCOM_CLIENT_SECRET,
            "code": code,
        }).encode()
        req = urlreq.Request("https://api.intercom.io/auth/eagle/token", data=body,
                             headers={"Content-Type": "application/json", "Accept": "application/json"},
                             method="POST")
        with urlreq.urlopen(req) as resp:
            token_data = json.loads(resp.read())

        access_token = token_data.get("token", "")
        if not access_token:
            flash("Intercom error: no access token returned", "error")
            return redirect(url_for("intercom_setup"))

        admin_id = ""
        admin_name = ""
        try:
            me_req = urlreq.Request("https://api.intercom.io/me",
                                    headers={"Authorization": f"Bearer {access_token}",
                                             "Accept": "application/json"},
                                    method="GET")
            with urlreq.urlopen(me_req) as resp:
                me_data = json.loads(resp.read())
            admin_id = me_data.get("id", "")
            admin_name = me_data.get("name", me_data.get("email", ""))
        except Exception:
            pass

        user_id = request.args.get("state") or session.get("user_id")
        config = {
            "access_token": access_token,
            "admin_id": admin_id,
            "admin_name": admin_name,
        }
        save_integration(user_id, "intercom", config)
        flash("Intercom connected!", "success")
    except Exception as e:
        flash(f"Intercom OAuth failed: {e}", "error")

    return redirect(url_for("intercom_setup"))


# ---------------------------------------------------------------------------
# Zoom (OAuth — scaffold only, no dispatch yet)
# ---------------------------------------------------------------------------

@app.route("/integrations/zoom", methods=["GET"])
def zoom_setup():
    integration = get_integration(session["user_id"], "zoom")
    return render_template("zoom.html", integration=integration)


@app.route("/oauth/zoom/start")
def zoom_oauth_start():
    import urllib.parse
    redirect_uri = _get_oauth_redirect_uri("/oauth/zoom/callback")
    session["zoom_redirect_uri"] = redirect_uri
    params = urllib.parse.urlencode({
        "response_type": "code",
        "client_id": ZOOM_CLIENT_ID,
        "redirect_uri": redirect_uri,
        "state": session.get("user_id", ""),
    })
    return redirect(f"https://zoom.us/oauth/authorize?{params}")


@app.route("/oauth/zoom/callback")
def zoom_oauth_callback():
    import urllib.request as urlreq
    import base64

    code = request.args.get("code")
    if not code:
        flash("Zoom authorization was cancelled.", "error")
        return redirect(url_for("zoom_setup"))

    try:
        redirect_uri = session.pop("zoom_redirect_uri", None) or _get_oauth_redirect_uri("/oauth/zoom/callback")

        credentials = base64.b64encode(f"{ZOOM_CLIENT_ID}:{ZOOM_CLIENT_SECRET}".encode()).decode()
        body = f"grant_type=authorization_code&code={code}&redirect_uri={redirect_uri}".encode()
        req = urlreq.Request("https://zoom.us/oauth/token", data=body,
                             headers={
                                 "Content-Type": "application/x-www-form-urlencoded",
                                 "Authorization": f"Basic {credentials}",
                             }, method="POST")
        with urlreq.urlopen(req) as resp:
            token_data = json.loads(resp.read())

        access_token = token_data.get("access_token", "")
        if not access_token:
            flash("Zoom error: no access token returned", "error")
            return redirect(url_for("zoom_setup"))

        user_id = request.args.get("state") or session.get("user_id")
        config = {
            "access_token": access_token,
            "refresh_token": token_data.get("refresh_token", ""),
        }
        save_integration(user_id, "zoom", config)
        flash("Zoom connected!", "success")
    except Exception as e:
        flash(f"Zoom OAuth failed: {e}", "error")

    return redirect(url_for("zoom_setup"))


# ---------------------------------------------------------------------------
# Toggle / Delete (shared)
# ---------------------------------------------------------------------------

@app.route("/integrations/<type>/toggle", methods=["POST"])
def integration_toggle(type):
    new_state = toggle_integration(session["user_id"], type)
    if new_state is None:
        flash("Integration not found.", "error")
    else:
        state = "enabled" if new_state else "disabled"
        flash(f"{type.replace('_', ' ').title()} {state}.", "success")
    return redirect(url_for("dashboard"))


@app.route("/integrations/<type>/delete", methods=["POST"])
def integration_delete(type):
    delete_integration(session["user_id"], type)
    flash(f"{type.replace('_', ' ').title()} disconnected.", "success")
    return redirect(url_for("dashboard"))


# ---------------------------------------------------------------------------
# Webhook endpoint
# ---------------------------------------------------------------------------

@app.route("/webhook/<token>", methods=["POST"])
def webhook(token):
    user = get_user_by_token(token)
    if not user:
        return {"error": "not found"}, 404
    return _handle_webhook(user)


@app.route("/", methods=["POST"])
def webhook_root():
    """Fallback: accept webhooks at / and route to the first matching user."""
    from models import User, db as _db
    user_row = _db.session.query(User).first()
    if not user_row:
        return {"error": "no users"}, 404
    return _handle_webhook(user_row.to_dict())


def _handle_webhook(user):
    payload = request.get_json(silent=True) or {}
    event_type = request.headers.get("X-Webhook-Event") or payload.get("type")

    # Store response for the Chrome extension feed
    try:
        save_webhook_response(user["id"], event_type, payload)
    except Exception as e:
        print(f"[webhook] Failed to save response: {e}")

    integrations = [i for i in get_integrations(user["id"]) if i.get("enabled")]
    results = dispatch(event_type, payload, integrations)

    if isinstance(results, dict):
        gd_result = results.get("google_drive")
        if isinstance(gd_result, dict) and gd_result.get("new_token"):
            existing = get_integration(user["id"], "google_drive")
            if existing:
                config = dict(existing.get("config", {}))
                config["token"] = gd_result["new_token"]
                save_integration(user["id"], "google_drive", config)

        for itype in ("jira", "confluence", "salesforce"):
            iresult = results.get(itype)
            if isinstance(iresult, dict) and iresult.get("new_access_token"):
                existing = get_integration(user["id"], itype)
                if existing:
                    config = dict(existing.get("config", {}))
                    config["access_token"] = iresult["new_access_token"]
                    if iresult.get("new_refresh_token"):
                        config["refresh_token"] = iresult["new_refresh_token"]
                    save_integration(user["id"], itype, config)

    return {"status": "ok"}, 200


# ---------------------------------------------------------------------------
# API — Chrome Extension response feed
# ---------------------------------------------------------------------------

@app.route("/api/responses/<token>", methods=["GET", "OPTIONS"])
def api_responses(token):
    # CORS preflight
    if request.method == "OPTIONS":
        return _cors_json({})

    user = get_user_by_token(token)
    if not user:
        return _cors_json({"error": "not found"}, 404)

    since_id = request.args.get("since_id", type=int)
    responses = get_webhook_responses(user["id"], since_id=since_id)
    return _cors_json({"responses": responses})


# ---------------------------------------------------------------------------
# Pairing — cross-device relay between editor and extension
# ---------------------------------------------------------------------------

import uuid
import time as _time
import queue as _queue
from threading import Lock as _Lock
from flask import Response, stream_with_context

# ── SSE pub/sub ──
_room_subscribers = {}   # code -> set of queue.Queue
_sub_lock = _Lock()

def _sse_subscribe(code):
    q = _queue.Queue(maxsize=50)
    with _sub_lock:
        _room_subscribers.setdefault(code, set()).add(q)
    return q

def _sse_unsubscribe(code, q):
    with _sub_lock:
        if code in _room_subscribers:
            _room_subscribers[code].discard(q)
            if not _room_subscribers[code]:
                del _room_subscribers[code]

def _sse_notify(code, event_type, data):
    with _sub_lock:
        subs = list(_room_subscribers.get(code, []))
    for q in subs:
        try:
            q.put_nowait((event_type, data))
        except _queue.Full:
            pass

def _sse_msg(event, data):
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"

def _generate_code():
    raw = uuid.uuid4().hex[:6].upper()
    return f"JOTTO-{raw[:3]}-{raw[3:]}"

def _cors_json(data, status=200):
    response = app.response_class(
        response=json.dumps(data),
        status=status,
        mimetype="application/json",
    )
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type, ngrok-skip-browser-warning"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, DELETE, OPTIONS"
    return response


@app.route("/api/pair/<code>/events", methods=["GET", "OPTIONS"])
def pair_events(code):
    if request.method == "OPTIONS":
        return _cors_json({})
    room = get_or_none_room(code)
    if not room:
        return _cors_json({"error": "Room not found"}, 404)

    def generate():
        q = _sse_subscribe(code)
        try:
            # Send initial state snapshot
            yield _sse_msg("init", {
                "playback": room.get_playback(),
                "queue": room.get_queue(),
                "overlayConfig": room.get_overlay_config(),
                "status": {"editor_active": room.editor_active, "extension_active": room.extension_active},
            })
            while True:
                try:
                    event_type, data = q.get(timeout=15)
                    yield _sse_msg(event_type, data)
                except _queue.Empty:
                    yield ": heartbeat\n\n"
        except GeneratorExit:
            pass
        finally:
            _sse_unsubscribe(code, q)

    resp = Response(stream_with_context(generate()), mimetype="text/event-stream")
    resp.headers["Cache-Control"] = "no-cache"
    resp.headers["X-Accel-Buffering"] = "no"
    resp.headers["Access-Control-Allow-Origin"] = "*"
    resp.headers["Access-Control-Allow-Headers"] = "Content-Type, ngrok-skip-browser-warning"
    return resp


@app.route("/api/pair/create", methods=["POST", "OPTIONS"])
def pair_create():
    if request.method == "OPTIONS":
        return _cors_json({})
    clean_expired_rooms()
    code = _generate_code()
    room = PairRoom(code=code)
    db.session.add(room)
    db.session.commit()
    return _cors_json({"code": code})


@app.route("/api/pair/<code>/join", methods=["POST", "OPTIONS"])
def pair_join(code):
    if request.method == "OPTIONS":
        return _cors_json({})
    room = get_or_none_room(code)
    if not room:
        return _cors_json({"error": "Room not found or expired"}, 404)
    room.extension_active = True
    db.session.commit()
    _sse_notify(code, "status", {"editor_active": room.editor_active, "extension_active": True})
    return _cors_json({"ok": True, "queue": room.get_queue()})


@app.route("/api/pair/<code>/status", methods=["GET", "OPTIONS"])
def pair_status(code):
    if request.method == "OPTIONS":
        return _cors_json({})
    room = get_or_none_room(code)
    if not room:
        return _cors_json({"error": "Room not found or expired"}, 404)
    return _cors_json({
        "ok": True,
        "editor_active": room.editor_active,
        "extension_active": room.extension_active,
    })


@app.route("/api/pair/<code>/upload", methods=["POST", "OPTIONS"])
def pair_upload(code):
    """Editor uploads a video file. Stored in DB keyed by videoId."""
    if request.method == "OPTIONS":
        return _cors_json({})
    room = get_or_none_room(code)
    if not room:
        return _cors_json({"error": "Room not found"}, 404)

    video_file = request.files.get("video")
    video_id = request.form.get("videoId")
    title = request.form.get("title", video_id or "Untitled")

    if not video_file or not video_id:
        return _cors_json({"error": "video and videoId required"}, 400)

    video_data = video_file.read()
    content_type = video_file.content_type or "video/mp4"

    existing = PairUpload.query.filter_by(room_code=code, video_id=video_id).first()
    if existing:
        existing.data = video_data
        existing.content_type = content_type
        existing.title = title
        existing.size = len(video_data)
    else:
        upload = PairUpload(
            room_code=code,
            video_id=video_id,
            data=video_data,
            content_type=content_type,
            title=title,
            size=len(video_data),
        )
        db.session.add(upload)
    db.session.commit()

    return _cors_json({"ok": True, "videoId": video_id, "size": len(video_data)})


@app.route("/api/pair/<code>/video/<video_id>", methods=["GET", "OPTIONS"])
def pair_download(code, video_id):
    """Extension downloads a video blob by ID."""
    if request.method == "OPTIONS":
        return _cors_json({})
    entry = PairUpload.query.filter_by(room_code=code, video_id=video_id).first()
    if not entry:
        return _cors_json({"error": "Video not found"}, 404)

    response = app.response_class(
        response=entry.data,
        status=200,
        mimetype=entry.content_type,
    )
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Content-Disposition"] = f'attachment; filename="{video_id}.mp4"'
    return response


@app.route("/api/pair/<code>/queue", methods=["GET", "POST", "DELETE", "OPTIONS"])
def pair_queue(code):
    if request.method == "OPTIONS":
        return _cors_json({})
    room = get_or_none_room(code)
    if not room:
        return _cors_json({"error": "Room not found"}, 404)

    if request.method == "GET":
        return _cors_json({"queue": room.get_queue()})

    if request.method == "POST":
        data = request.get_json(silent=True) or {}
        video_id = data.get("videoId")
        if not video_id:
            return _cors_json({"error": "videoId required"}, 400)
        queue = room.get_queue()
        if any(item["videoId"] == video_id for item in queue):
            return _cors_json({"ok": True, "queue": queue})
        entry = {
            "videoId": video_id,
            "editConfig": data.get("editConfig"),
            "title": data.get("title", video_id),
            "addedAt": _time.time(),
        }
        # Pass through text response fields if present
        for field in ("type", "textContent", "respondent", "survey", "prompt", "contentType", "mediaUrl"):
            if data.get(field) is not None:
                entry[field] = data[field]
        queue.append(entry)
        room.set_queue(queue)
        db.session.commit()
        _sse_notify(code, "queue", queue)
        return _cors_json({"ok": True, "queue": queue})

    if request.method == "DELETE":
        data = request.get_json(silent=True) or {}
        video_id = data.get("videoId")
        if video_id:
            queue = [q for q in room.get_queue() if q["videoId"] != video_id]
            room.set_queue(queue)
            db.session.commit()
            _sse_notify(code, "queue", queue)
        return _cors_json({"ok": True, "queue": room.get_queue()})

    return _cors_json({"error": "Method not allowed"}, 405)


@app.route("/api/pair/<code>/playback", methods=["GET", "POST", "OPTIONS"])
def pair_playback(code):
    if request.method == "OPTIONS":
        return _cors_json({})
    room = get_or_none_room(code)
    if not room:
        return _cors_json({"error": "Room not found"}, 404)

    if request.method == "GET":
        return _cors_json({"playback": room.get_playback()})

    if request.method == "POST":
        data = request.get_json(silent=True) or {}
        playback = {
            "active": data.get("active", False),
            "queueIndex": data.get("queueIndex", 0),
            "playing": data.get("playing", False),
        }
        if "seekTo" in data:
            playback["seekTo"] = data["seekTo"]
        room.set_playback(playback)
        db.session.commit()
        _sse_notify(code, "playback", playback)
        return _cors_json({"ok": True, "playback": playback})


@app.route("/api/pair/<code>/overlay-config", methods=["GET", "POST", "OPTIONS"])
def pair_overlay_config(code):
    if request.method == "OPTIONS":
        return _cors_json({})
    room = get_or_none_room(code)
    if not room:
        return _cors_json({"error": "Room not found"}, 404)

    if request.method == "GET":
        return _cors_json({"overlayConfig": room.get_overlay_config()})

    if request.method == "POST":
        data = request.get_json(silent=True) or {}
        current = room.get_overlay_config()
        oc = {
            "posX": data.get("posX", current["posX"]),
            "posY": data.get("posY", current["posY"]),
            "size": data.get("size", current["size"]),
            "opacity": data.get("opacity", current["opacity"]),
        }
        room.set_overlay_config(oc)
        db.session.commit()
        _sse_notify(code, "overlay", oc)
        return _cors_json({"ok": True, "overlayConfig": oc})


@app.route("/api/pair/<code>/leave", methods=["POST", "OPTIONS"])
def pair_leave(code):
    if request.method == "OPTIONS":
        return _cors_json({})
    room = get_or_none_room(code)
    if not room:
        return _cors_json({"ok": True})
    data = request.get_json(silent=True) or {}
    who = data.get("who", "editor")
    if who == "editor":
        room.editor_active = False
    else:
        room.extension_active = False
    # Clean up if both disconnected
    if not room.editor_active and not room.extension_active:
        PairUpload.query.filter_by(room_code=code).delete()
        db.session.delete(room)
    db.session.commit()
    return _cors_json({"ok": True})


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    os.environ["OAUTHLIB_INSECURE_TRANSPORT"] = "1"
    app.run(host="0.0.0.0", debug=True, port=5001)
