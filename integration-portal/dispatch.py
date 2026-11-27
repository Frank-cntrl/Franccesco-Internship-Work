import io
import json
import os
import random
import urllib.error
import urllib.request
from datetime import datetime


MIRO_COLOR_MAP = {
    "text": "light_yellow",
    "video": "light_blue",
    "audio": "light_green",
}


def dispatch_to_slack(event_type, payload, config):
    data = payload.get("data", payload)
    response_data = data.get("response", {})
    sequence = data.get("sequence", {})
    respondent = data.get("respondent", {})
    prompt = data.get("prompt", {})

    header_text = (
        "New Survey Response" if event_type == "response.created"
        else "Survey Response Updated"
    )

    blocks = [
        {
            "type": "header",
            "text": {"type": "plain_text", "text": header_text},
        },
        {
            "type": "section",
            "fields": [
                {"type": "mrkdwn", "text": f"*Survey:*\n{sequence.get('name', 'Unknown')}"},
                {"type": "mrkdwn", "text": f"*Content Type:*\n{response_data.get('contentType', 'unknown')}"},
            ],
        },
    ]

    respondent_name = respondent.get("name") or respondent.get("email")
    if respondent_name:
        blocks.append({
            "type": "section",
            "text": {"type": "mrkdwn", "text": f"*Respondent:* {respondent_name}"},
        })

    prompt_text = prompt.get("promptText", "")
    content = response_data.get("content", "")
    if prompt_text or content:
        text_parts = []
        if prompt_text:
            text_parts.append(f"*Prompt:*\n>{prompt_text[:200]}")
        if content:
            text_parts.append(f"*Response:*\n{content[:500]}")
        blocks.append({
            "type": "section",
            "text": {"type": "mrkdwn", "text": "\n\n".join(text_parts)},
        })

    response_id = response_data.get("id", "")
    if response_id:
        blocks.append({
            "type": "context",
            "elements": [
                {"type": "mrkdwn", "text": f"Response ID: `{response_id}`"},
            ],
        })

    body = json.dumps({"blocks": blocks}).encode("utf-8")
    req = urllib.request.Request(
        config["webhook_url"],
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req) as resp:
        resp.read()

    return True


def dispatch_to_miro(event_type, payload, config):
    data = payload.get("data", payload)
    response_data = data.get("response", {})
    metadata = response_data.get("metadata", {})
    content_type = response_data.get("contentType", "text")

    if content_type in ("video", "audio") and metadata.get("transcriptStatus") != "completed":
        return True

    if content_type == "text" and event_type != "response.created":
        return True

    sequence = data.get("sequence", {})
    respondent = data.get("respondent", {})
    prompt = data.get("prompt", {})

    respondent_label = respondent.get("name") or respondent.get("email") or "Anonymous"
    created_at = response_data.get("createdAt", "")
    date_str = created_at[:10] if len(created_at) >= 10 else "Unknown"

    content_text = metadata.get("transcript") or response_data.get("content", "")
    excerpt = content_text[:200] + ("..." if len(content_text) > 200 else "")

    lines = [
        f"<b>{sequence.get('name', 'Unknown Survey')}</b> — {respondent_label}",
        f"Type: {content_type} | {date_str}",
        "",
        f"<b>Prompt:</b> {prompt.get('promptText', '')}",
        "",
        excerpt,
    ]

    media_url = metadata.get("mediaUrl")
    if media_url:
        lines.append("")
        lines.append(f"Recording: {media_url}")

    note_content = "\n".join(lines)
    color = MIRO_COLOR_MAP.get(content_type, "light_yellow")

    board_id = config["board_id"].replace("=", "%3D")
    url = f"https://api.miro.com/v2/boards/{board_id}/sticky_notes"

    body = json.dumps({
        "data": {"content": note_content, "shape": "rectangle"},
        "style": {
            "fillColor": color,
            "textAlign": "left",
            "textAlignVertical": "top",
        },
        "geometry": {"width": 374},
        "position": {
            "x": random.randint(0, 2000),
            "y": random.randint(0, 2000),
        },
    }).encode("utf-8")

    req = urllib.request.Request(
        url,
        data=body,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {config['access_token']}",
        },
        method="POST",
    )
    with urllib.request.urlopen(req) as resp:
        resp.read()

    return True


def dispatch_to_google_drive(event_type, payload, config):
    from google.oauth2.credentials import Credentials
    from googleapiclient.discovery import build
    from googleapiclient.http import MediaIoBaseUpload

    data = payload.get("data", payload)
    response_data = data.get("response", {})
    metadata = response_data.get("metadata", {})
    content_type = response_data.get("contentType", "text")

    if content_type in ("video", "audio") and metadata.get("transcriptStatus") != "completed":
        return {"success": True, "new_token": config.get("token")}

    if content_type == "text" and event_type != "response.created":
        return {"success": True, "new_token": config.get("token")}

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

    service = build("drive", "v3", credentials=creds)

    sequence = data.get("sequence", {})
    respondent = data.get("respondent", {})
    prompt = data.get("prompt", {})

    survey_name = sequence.get("name", "Unknown Survey")
    created_at = response_data.get("createdAt", "")
    date_str = created_at[:10] if len(created_at) >= 10 else datetime.utcnow().strftime("%Y-%m-%d")

    survey_folder_id = _find_or_create_folder(service, survey_name, config["folder_id"])
    date_folder_id = _find_or_create_folder(service, date_str, survey_folder_id)

    respondent_label = respondent.get("name") or respondent.get("email") or "Anonymous"
    transcript = metadata.get("transcript") or response_data.get("content", "")
    media_url = metadata.get("mediaUrl")
    response_id = response_data.get("id", "unknown")

    txt_lines = [
        f"Survey: {survey_name}",
        f"Date: {date_str}",
        f"Respondent: {respondent_label}",
        f"Response ID: {response_id}",
        f"Content Type: {content_type}",
    ]
    if media_url:
        txt_lines.append(f"Recording URL: {media_url}")
    txt_lines += [
        "",
        f"Prompt: {prompt.get('promptText', '')}",
        "",
        "Transcript:",
        transcript,
    ]

    txt_content = "\n".join(txt_lines)
    txt_stream = io.BytesIO(txt_content.encode("utf-8"))
    file_name = f"{response_id}.txt"
    media = MediaIoBaseUpload(txt_stream, mimetype="text/plain")
    service.files().create(
        body={"name": file_name, "parents": [date_folder_id]},
        media_body=media,
        fields="id",
    ).execute()

    if content_type in ("video", "audio") and media_url:
        _try_upload_recording(service, date_folder_id, response_id, media_url, content_type)

    return {"success": True, "new_token": creds.token}


def _find_or_create_folder(service, name, parent_id):
    query = (
        f"mimeType='application/vnd.google-apps.folder'"
        f" and name='{name}'"
        f" and '{parent_id}' in parents"
        f" and trashed=false"
    )
    results = service.files().list(q=query, fields="files(id)").execute()
    files = results.get("files", [])
    if files:
        return files[0]["id"]

    folder_metadata = {
        "name": name,
        "mimeType": "application/vnd.google-apps.folder",
        "parents": [parent_id],
    }
    folder = service.files().create(body=folder_metadata, fields="id").execute()
    return folder["id"]


def _try_upload_recording(service, folder_id, response_id, media_url, content_type):
    from googleapiclient.http import MediaIoBaseUpload

    ext = "webm"
    mime = "video/webm" if content_type == "video" else "audio/webm"

    try:
        req = urllib.request.Request(media_url, headers={"User-Agent": "Jotto-Archiver/1.0"})
        with urllib.request.urlopen(req) as resp:
            data = resp.read()
    except Exception:
        return

    stream = io.BytesIO(data)
    media = MediaIoBaseUpload(stream, mimetype=mime)
    service.files().create(
        body={"name": f"{response_id}.{ext}", "parents": [folder_id]},
        media_body=media,
        fields="id",
    ).execute()


def dispatch_to_dropbox(event_type, payload, config):
    data = payload.get("data", payload)
    response_data = data.get("response", {})
    metadata = response_data.get("metadata", {})
    content_type = response_data.get("contentType", "text")

    if content_type in ("video", "audio") and metadata.get("transcriptStatus") != "completed":
        return {"success": True}

    if content_type == "text" and event_type != "response.created":
        return {"success": True}

    sequence = data.get("sequence", {})
    respondent = data.get("respondent", {})
    prompt = data.get("prompt", {})

    survey_name = sequence.get("name", "Unknown Survey").replace("/", "-")
    created_at = response_data.get("createdAt", "")
    date_str = created_at[:10] if len(created_at) >= 10 else datetime.utcnow().strftime("%Y-%m-%d")
    respondent_label = respondent.get("name") or respondent.get("email") or "Anonymous"
    response_id = response_data.get("id", "unknown")
    transcript = metadata.get("transcript") or response_data.get("content", "")
    media_url = metadata.get("mediaUrl")

    base_path = config.get("folder_path", "/Jotto")
    folder_path = f"{base_path}/{survey_name}/{date_str}"

    txt_lines = [
        f"Survey: {survey_name}",
        f"Date: {date_str}",
        f"Respondent: {respondent_label}",
        f"Response ID: {response_id}",
        f"Content Type: {content_type}",
    ]
    if media_url:
        txt_lines.append(f"Recording URL: {media_url}")
    txt_lines += [
        "",
        f"Prompt: {prompt.get('promptText', '')}",
        "",
        "Transcript:",
        transcript,
    ]
    txt_content = "\n".join(txt_lines).encode("utf-8")

    _dropbox_upload(config["access_token"], f"{folder_path}/{response_id}.txt", txt_content)

    if content_type in ("video", "audio") and media_url:
        try:
            req = urllib.request.Request(media_url, headers={"User-Agent": "Jotto-Archiver/1.0"})
            with urllib.request.urlopen(req, timeout=60) as resp:
                media_bytes = resp.read()
            _dropbox_upload(config["access_token"], f"{folder_path}/{response_id}.webm", media_bytes)
        except Exception:
            pass

    return {"success": True}


def _dropbox_upload(access_token, path, content_bytes):
    api_arg = json.dumps({
        "path": path,
        "mode": "add",
        "autorename": True,
        "mute": False,
    })
    req = urllib.request.Request(
        "https://content.dropboxapi.com/2/files/upload",
        data=content_bytes,
        headers={
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/octet-stream",
            "Dropbox-API-Arg": api_arg,
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        resp.read()


DISCORD_BOT_TOKEN = os.environ.get("DISCORD_BOT_TOKEN", "")


def dispatch_to_discord(event_type, payload, config):
    """Post to the user's configured Discord server, finding a text channel automatically."""
    guild_id = config.get("guild_id")
    if not guild_id:
        raise ValueError("No Discord server selected")

    headers = {
        "Authorization": f"Bot {DISCORD_BOT_TOKEN}",
        "Content-Type": "application/json",
        "User-Agent": "Jotto-Integration/1.0",
    }

    channels_req = urllib.request.Request(
        f"https://discord.com/api/v10/guilds/{guild_id}/channels",
        headers=headers,
        method="GET",
    )
    with urllib.request.urlopen(channels_req) as resp:
        channels = json.loads(resp.read())

    text_channels = [c for c in channels if c["type"] == 0]
    if not text_channels:
        raise ValueError("No text channels found in server")

    target = text_channels[0]
    for ch in text_channels:
        if ch["name"] in ("jotto", "jotto-responses", "survey-responses"):
            target = ch
            break

    embed = _build_discord_embed(event_type, payload)
    msg_body = json.dumps({"embeds": [embed]}).encode("utf-8")
    msg_req = urllib.request.Request(
        f"https://discord.com/api/v10/channels/{target['id']}/messages",
        data=msg_body,
        headers=headers,
        method="POST",
    )
    with urllib.request.urlopen(msg_req) as resp:
        resp.read()

    return True


def fetch_discord_bot_guilds():
    """Get all servers the bot is in."""
    headers = {
        "Authorization": f"Bot {DISCORD_BOT_TOKEN}",
        "User-Agent": "Jotto-Integration/1.0",
    }
    req = urllib.request.Request(
        "https://discord.com/api/v10/users/@me/guilds",
        headers=headers,
        method="GET",
    )
    with urllib.request.urlopen(req) as resp:
        guilds = json.loads(resp.read())
    return [{"id": g["id"], "name": g["name"]} for g in guilds]


def _build_discord_embed(event_type, payload):
    data = payload.get("data", payload)
    response_data = data.get("response", {})
    sequence = data.get("sequence", {})
    respondent = data.get("respondent", {})
    prompt = data.get("prompt", {})
    metadata = response_data.get("metadata", {})

    content_type = response_data.get("contentType", "text")
    survey_name = sequence.get("name", "Unknown Survey")
    respondent_label = respondent.get("name") or respondent.get("email") or "Anonymous"
    content = metadata.get("transcript") or response_data.get("content", "")
    prompt_text = prompt.get("promptText", "")
    media_url = metadata.get("mediaUrl")
    response_id = response_data.get("id", "")

    color_map = {"text": 0xFEE75C, "video": 0x5865F2, "audio": 0x57F287}
    title = (
        "New Survey Response" if event_type == "response.created"
        else "Survey Response Updated"
    )

    fields = [
        {"name": "Survey", "value": survey_name, "inline": True},
        {"name": "Type", "value": f"`{content_type}`", "inline": True},
        {"name": "Respondent", "value": respondent_label, "inline": True},
    ]
    if prompt_text:
        fields.append({"name": "Prompt", "value": prompt_text[:200], "inline": False})
    if content:
        fields.append({"name": "Response", "value": content[:500], "inline": False})
    if media_url:
        fields.append({"name": "Recording", "value": media_url, "inline": False})

    embed = {
        "title": title,
        "color": color_map.get(content_type, 0x99AAB5),
        "fields": fields,
        "footer": {"text": f"Response ID: {response_id}"},
    }

    created_at = response_data.get("createdAt")
    if created_at:
        embed["timestamp"] = created_at

    return embed


def dispatch_to_make(event_type, payload, config):
    """Forward the raw payload to a Make.com webhook URL."""
    webhook_url = config.get("webhook_url")
    if not webhook_url:
        raise ValueError("Make.com webhook URL not configured")

    body = json.dumps({
        "event": event_type,
        "payload": payload,
    }).encode("utf-8")
    req = urllib.request.Request(
        webhook_url,
        data=body,
        headers={
            "Content-Type": "application/json",
            "User-Agent": "Jotto-Integration/1.0",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        resp.read()
    return True


def dispatch_to_jira(event_type, payload, config):
    """Create a Jira issue via OAuth (Atlassian Cloud API)."""
    if not config.get("cloud_id") or not config.get("access_token"):
        raise ValueError("Jira not connected via OAuth. Please reconnect from the dashboard.")

    data = payload.get("data", payload)
    response_data = data.get("response", {})
    sequence = data.get("sequence", {})
    respondent = data.get("respondent", {})
    prompt = data.get("prompt", {})
    metadata = response_data.get("metadata", {})

    survey_name = sequence.get("name", "Unknown Survey")
    respondent_label = respondent.get("name") or respondent.get("email") or "Anonymous"
    content = metadata.get("transcript") or response_data.get("content", "")
    content_type = response_data.get("contentType", "text")
    prompt_text = prompt.get("promptText", "")
    response_id = response_data.get("id", "")
    created_at = response_data.get("createdAt", "")

    summary = f"[Jotto] {survey_name} — {respondent_label}"

    description_parts = [
        f"*Survey:* {survey_name}",
        f"*Respondent:* {respondent_label}",
        f"*Type:* {content_type}",
        f"*Date:* {created_at[:10] if len(created_at) >= 10 else 'Unknown'}",
        f"*Response ID:* {response_id}",
        "",
        f"*Prompt:*",
        prompt_text,
        "",
        f"*Response:*",
        content,
    ]
    media_url = metadata.get("mediaUrl")
    if media_url:
        description_parts.extend(["", f"*Recording:* {media_url}"])

    description = "\n".join(description_parts)

    cloud_id = config["cloud_id"]
    access_token = config["access_token"]
    url = f"https://api.atlassian.com/ex/jira/{cloud_id}/rest/api/2/issue"

    issue_type_value = config.get("issue_type", "Task")
    if issue_type_value.isdigit():
        issuetype_field = {"id": issue_type_value}
    else:
        issuetype_field = {"name": issue_type_value}

    issue_data = {
        "fields": {
            "project": {"key": config["project_key"]},
            "summary": summary[:255],
            "description": description,
            "issuetype": issuetype_field,
        }
    }

    new_tokens = {}
    try:
        result = _jira_create_issue(url, access_token, issue_data)
    except urllib.error.HTTPError as e:
        if e.code == 401 and config.get("refresh_token"):
            new_access, new_refresh = refresh_jira_token(config)
            result = _jira_create_issue(url, new_access, issue_data)
            new_tokens = {"new_access_token": new_access, "new_refresh_token": new_refresh}
        else:
            raise

    return {"success": True, "issue_key": result.get("key", ""), **new_tokens}


def _jira_create_issue(url, access_token, issue_data):
    body = json.dumps(issue_data).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {access_token}",
            "User-Agent": "Jotto-Integration/1.0",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return json.loads(resp.read())
    except urllib.error.HTTPError as e:
        error_body = e.read().decode("utf-8", errors="replace")
        print(f"[jira] API error {e.code}: {error_body}")
        raise


def dispatch_to_zendesk(event_type, payload, config):
    """Create a Zendesk ticket via OAuth Bearer token."""
    if not config.get("access_token"):
        raise ValueError("Zendesk not connected via OAuth. Please reconnect from the dashboard.")

    data = payload.get("data", payload)
    response_data = data.get("response", {})
    sequence = data.get("sequence", {})
    respondent = data.get("respondent", {})
    prompt = data.get("prompt", {})
    metadata = response_data.get("metadata", {})

    survey_name = sequence.get("name", "Unknown Survey")
    respondent_label = respondent.get("name") or respondent.get("email") or "Anonymous"
    respondent_email = respondent.get("email", "")
    content = metadata.get("transcript") or response_data.get("content", "")
    content_type = response_data.get("contentType", "text")
    prompt_text = prompt.get("promptText", "")
    response_id = response_data.get("id", "")
    created_at = response_data.get("createdAt", "")
    media_url = metadata.get("mediaUrl")

    subject = f"[Jotto] {survey_name} — {respondent_label}"

    body_parts = [
        f"Survey: {survey_name}",
        f"Respondent: {respondent_label}",
        f"Type: {content_type}",
        f"Date: {created_at[:10] if len(created_at) >= 10 else 'Unknown'}",
        f"Response ID: {response_id}",
        "",
        f"Prompt: {prompt_text}",
        "",
        f"Response:",
        content,
    ]
    if media_url:
        body_parts.extend(["", f"Recording: {media_url}"])

    ticket_body = "\n".join(body_parts)

    subdomain = config["subdomain"].replace(".zendesk.com", "").strip()

    ticket_data = {
        "ticket": {
            "subject": subject[:150],
            "comment": {"body": ticket_body},
            "priority": "normal",
        }
    }

    if respondent_email:
        ticket_data["ticket"]["requester"] = {
            "name": respondent_label,
            "email": respondent_email,
        }

    body = json.dumps(ticket_data).encode("utf-8")
    req = urllib.request.Request(
        f"https://{subdomain}.zendesk.com/api/v2/tickets.json",
        data=body,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {config['access_token']}",
            "User-Agent": "Jotto-Integration/1.0",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        result = json.loads(resp.read())

    ticket_id = result.get("ticket", {}).get("id", "")
    return {"success": True, "ticket_id": ticket_id}


def dispatch_to_confluence(event_type, payload, config):
    """Create a Confluence page for a survey response."""
    if not config.get("cloud_id") or not config.get("access_token"):
        raise ValueError("Confluence not connected via OAuth.")

    data = payload.get("data", payload)
    response_data = data.get("response", {})
    sequence = data.get("sequence", {})
    respondent = data.get("respondent", {})
    prompt = data.get("prompt", {})
    metadata = response_data.get("metadata", {})

    survey_name = sequence.get("name", "Unknown Survey")
    respondent_label = respondent.get("name") or respondent.get("email") or "Anonymous"
    content = metadata.get("transcript") or response_data.get("content", "")
    content_type = response_data.get("contentType", "text")
    prompt_text = prompt.get("promptText", "")
    response_id = response_data.get("id", "")
    created_at = response_data.get("createdAt", "")
    date_str = created_at[:10] if len(created_at) >= 10 else "Unknown"
    media_url = metadata.get("mediaUrl")

    title = f"[Jotto] {survey_name} — {respondent_label} ({date_str})"

    html_parts = [
        "<h2>Survey Response</h2>",
        "<table><tbody>",
        f"<tr><td><strong>Survey</strong></td><td>{survey_name}</td></tr>",
        f"<tr><td><strong>Respondent</strong></td><td>{respondent_label}</td></tr>",
        f"<tr><td><strong>Type</strong></td><td>{content_type}</td></tr>",
        f"<tr><td><strong>Date</strong></td><td>{date_str}</td></tr>",
        f"<tr><td><strong>Response ID</strong></td><td>{response_id}</td></tr>",
        "</tbody></table>",
    ]
    if prompt_text:
        html_parts.append(f"<h3>Prompt</h3><p>{prompt_text}</p>")
    if content:
        html_parts.append(f"<h3>Response</h3><p>{content}</p>")
    if media_url:
        html_parts.append(f'<h3>Recording</h3><p><a href="{media_url}">{media_url}</a></p>')

    html_body = "\n".join(html_parts)
    cloud_id = config["cloud_id"]
    access_token = config["access_token"]
    url = f"https://api.atlassian.com/ex/confluence/{cloud_id}/wiki/api/v2/pages"

    page_data = {
        "spaceId": config.get("space_id") or config.get("space_key"),
        "status": "current",
        "title": title[:255],
        "body": {"representation": "storage", "value": html_body},
    }

    new_tokens = {}
    try:
        result = _confluence_create_page(url, access_token, page_data)
    except urllib.error.HTTPError as e:
        if e.code == 401 and config.get("refresh_token"):
            new_access, new_refresh = refresh_jira_token(config)
            result = _confluence_create_page(url, new_access, page_data)
            new_tokens = {"new_access_token": new_access, "new_refresh_token": new_refresh}
        else:
            raise

    return {"success": True, "page_id": result.get("id", ""), **new_tokens}


def _confluence_create_page(url, access_token, page_data):
    body = json.dumps(page_data).encode("utf-8")
    req = urllib.request.Request(
        url, data=body,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {access_token}",
            "User-Agent": "Jotto-Integration/1.0",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return json.loads(resp.read())
    except urllib.error.HTTPError as e:
        error_body = e.read().decode("utf-8", errors="replace")
        print(f"[confluence] API error {e.code}: {error_body}")
        raise


def dispatch_to_salesforce(event_type, payload, config):
    """Create a Salesforce Task for a survey response."""
    if not config.get("access_token") or not config.get("instance_url"):
        raise ValueError("Salesforce not connected via OAuth.")

    data = payload.get("data", payload)
    response_data = data.get("response", {})
    sequence = data.get("sequence", {})
    respondent = data.get("respondent", {})
    prompt = data.get("prompt", {})
    metadata = response_data.get("metadata", {})

    survey_name = sequence.get("name", "Unknown Survey")
    respondent_label = respondent.get("name") or respondent.get("email") or "Anonymous"
    content = metadata.get("transcript") or response_data.get("content", "")
    content_type = response_data.get("contentType", "text")
    prompt_text = prompt.get("promptText", "")
    response_id = response_data.get("id", "")
    created_at = response_data.get("createdAt", "")
    media_url = metadata.get("mediaUrl")

    subject = f"[Jotto] {survey_name} — {respondent_label}"
    desc_parts = [
        f"Survey: {survey_name}", f"Respondent: {respondent_label}",
        f"Type: {content_type}",
        f"Date: {created_at[:10] if len(created_at) >= 10 else 'Unknown'}",
        f"Response ID: {response_id}", "",
        f"Prompt: {prompt_text}", "", "Response:", content,
    ]
    if media_url:
        desc_parts.extend(["", f"Recording: {media_url}"])

    instance_url = config["instance_url"].rstrip("/")
    access_token = config["access_token"]
    task_data = {
        "Subject": subject[:255],
        "Description": "\n".join(desc_parts)[:32000],
        "Status": "Open",
        "Priority": "Normal",
    }

    new_tokens = {}
    try:
        result = _salesforce_create_record(instance_url, access_token, "Task", task_data)
    except urllib.error.HTTPError as e:
        if e.code == 401 and config.get("refresh_token"):
            new_access = refresh_salesforce_token(config)
            result = _salesforce_create_record(instance_url, new_access, "Task", task_data)
            new_tokens = {"new_access_token": new_access}
        else:
            raise

    return {"success": True, "record_id": result.get("id", ""), **new_tokens}


def _salesforce_create_record(instance_url, access_token, sobject, record_data):
    url = f"{instance_url}/services/data/v59.0/sobjects/{sobject}"
    body = json.dumps(record_data).encode("utf-8")
    req = urllib.request.Request(
        url, data=body,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {access_token}",
            "User-Agent": "Jotto-Integration/1.0",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return json.loads(resp.read())
    except urllib.error.HTTPError as e:
        error_body = e.read().decode("utf-8", errors="replace")
        print(f"[salesforce] API error {e.code}: {error_body}")
        raise


def refresh_salesforce_token(config):
    """Refresh a Salesforce access token."""
    import urllib.parse
    body = urllib.parse.urlencode({
        "grant_type": "refresh_token",
        "client_id": config["client_id"],
        "client_secret": config["client_secret"],
        "refresh_token": config["refresh_token"],
    }).encode()
    req = urllib.request.Request(
        "https://login.salesforce.com/services/oauth2/token",
        data=body,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    with urllib.request.urlopen(req) as resp:
        data = json.loads(resp.read())
    return data["access_token"]


def dispatch_to_intercom(event_type, payload, config):
    """Find or create a contact in Intercom and add a note."""
    if not config.get("access_token"):
        raise ValueError("Intercom not connected via OAuth.")

    data = payload.get("data", payload)
    response_data = data.get("response", {})
    sequence = data.get("sequence", {})
    respondent = data.get("respondent", {})
    prompt = data.get("prompt", {})
    metadata = response_data.get("metadata", {})

    survey_name = sequence.get("name", "Unknown Survey")
    respondent_label = respondent.get("name") or respondent.get("email") or "Anonymous"
    respondent_email = respondent.get("email", "")
    content = metadata.get("transcript") or response_data.get("content", "")
    content_type = response_data.get("contentType", "text")
    prompt_text = prompt.get("promptText", "")
    response_id = response_data.get("id", "")
    created_at = response_data.get("createdAt", "")
    media_url = metadata.get("mediaUrl")

    headers = {
        "Authorization": f"Bearer {config['access_token']}",
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": "Jotto-Integration/1.0",
    }

    contact_id = None
    if respondent_email:
        contact_id = _intercom_find_contact(headers, respondent_email)
    if not contact_id:
        contact_id = _intercom_create_contact(headers, respondent_label, respondent_email)

    note_parts = [
        f"<b>Survey:</b> {survey_name}",
        f"<b>Type:</b> {content_type}",
        f"<b>Date:</b> {created_at[:10] if len(created_at) >= 10 else 'Unknown'}",
        f"<b>Response ID:</b> {response_id}",
    ]
    if prompt_text:
        note_parts.append(f"<b>Prompt:</b> {prompt_text}")
    if content:
        note_parts.append(f"<b>Response:</b> {content[:2000]}")
    if media_url:
        note_parts.append(f'<b>Recording:</b> <a href="{media_url}">{media_url}</a>')

    note_data = {"body": "<br>".join(note_parts)}
    if config.get("admin_id"):
        note_data["admin_id"] = config["admin_id"]

    body = json.dumps(note_data).encode("utf-8")
    req = urllib.request.Request(
        f"https://api.intercom.io/contacts/{contact_id}/notes",
        data=body, headers=headers, method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        result = json.loads(resp.read())

    return {"success": True, "note_id": result.get("id", "")}


def _intercom_find_contact(headers, email):
    search_data = {"query": {"field": "email", "operator": "=", "value": email}}
    body = json.dumps(search_data).encode("utf-8")
    req = urllib.request.Request(
        "https://api.intercom.io/contacts/search",
        data=body, headers=headers, method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read())
        contacts = data.get("data", [])
        if contacts:
            return contacts[0]["id"]
    except Exception:
        pass
    return None


def _intercom_create_contact(headers, name, email):
    contact_data = {"role": "lead", "name": name}
    if email:
        contact_data["email"] = email
    body = json.dumps(contact_data).encode("utf-8")
    req = urllib.request.Request(
        "https://api.intercom.io/contacts",
        data=body, headers=headers, method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        data = json.loads(resp.read())
    return data["id"]


def dispatch_to_zoom(event_type, payload, config):
    """Zoom dispatch placeholder — not yet implemented."""
    return {"success": True, "message": "Zoom connected but dispatch not configured yet"}


def dispatch(event_type, payload, integrations):
    handlers = {
        "slack": dispatch_to_slack,
        "miro": dispatch_to_miro,
        "google_drive": dispatch_to_google_drive,
        "dropbox": dispatch_to_dropbox,
        "discord": dispatch_to_discord,
        "make": dispatch_to_make,
        "jira": dispatch_to_jira,
        "zendesk": dispatch_to_zendesk,
        "confluence": dispatch_to_confluence,
        "salesforce": dispatch_to_salesforce,
        "intercom": dispatch_to_intercom,
        "zoom": dispatch_to_zoom,
    }

    results = {}

    for integration in integrations:
        itype = integration["type"]
        if not integration.get("enabled", False):
            continue

        handler = handlers.get(itype)
        if not handler:
            results[itype] = {"error": f"Unknown integration type: {itype}"}
            continue

        try:
            result = handler(event_type, payload, integration["config"])
            if isinstance(result, dict):
                results[itype] = result
            else:
                results[itype] = {"success": True}

            labels = {
                "slack": "forwarded",
                "miro": "sticky note created",
                "google_drive": "archived",
                "dropbox": "uploaded to Dropbox",
                "discord": "sent to Discord",
                "make": "forwarded to Make.com",
                "jira": "Jira issue created",
                "zendesk": "Zendesk ticket created",
                "confluence": "Confluence page created",
                "salesforce": "Salesforce task created",
                "intercom": "Intercom note created",
                "zoom": "Zoom (no dispatch yet)",
            }
            print(f"[{itype}] {labels.get(itype, 'done')}")

        except Exception as exc:
            results[itype] = {"error": str(exc)}
            print(f"[{itype}] error: {exc}")

    return results


def fetch_miro_boards(access_token):
    url = "https://api.miro.com/v2/boards?limit=50"
    req = urllib.request.Request(
        url,
        headers={"Authorization": f"Bearer {access_token}"},
        method="GET",
    )
    with urllib.request.urlopen(req) as resp:
        data = json.loads(resp.read().decode("utf-8"))

    return [{"id": b["id"], "name": b["name"]} for b in data.get("data", [])]


def refresh_jira_token(config):
    """Exchange a Jira refresh token for new access + refresh tokens."""
    body = json.dumps({
        "grant_type": "refresh_token",
        "client_id": config["client_id"],
        "client_secret": config["client_secret"],
        "refresh_token": config["refresh_token"],
    }).encode("utf-8")
    req = urllib.request.Request(
        "https://auth.atlassian.com/oauth/token",
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req) as resp:
        data = json.loads(resp.read())
    return data["access_token"], data.get("refresh_token", config["refresh_token"])


def fetch_jira_projects(access_token, cloud_id):
    """Fetch all projects from a Jira Cloud site."""
    url = f"https://api.atlassian.com/ex/jira/{cloud_id}/rest/api/2/project"
    req = urllib.request.Request(
        url,
        headers={
            "Authorization": f"Bearer {access_token}",
            "User-Agent": "Jotto-Integration/1.0",
        },
        method="GET",
    )
    with urllib.request.urlopen(req) as resp:
        projects = json.loads(resp.read())
    return [{"key": p["key"], "name": p["name"]} for p in projects]


def fetch_jira_issue_types(access_token, cloud_id, project_key):
    """Fetch valid issue types for a Jira project."""
    url = f"https://api.atlassian.com/ex/jira/{cloud_id}/rest/api/2/project/{project_key}"
    req = urllib.request.Request(
        url,
        headers={
            "Authorization": f"Bearer {access_token}",
            "User-Agent": "Jotto-Integration/1.0",
        },
        method="GET",
    )
    with urllib.request.urlopen(req) as resp:
        data = json.loads(resp.read())
    return [{"id": t["id"], "name": t["name"]} for t in data.get("issueTypes", [])
            if not t.get("subtask")]


def fetch_confluence_spaces(access_token, cloud_id):
    """Fetch spaces from a Confluence Cloud site (v2 API)."""
    url = f"https://api.atlassian.com/ex/confluence/{cloud_id}/wiki/api/v2/spaces?limit=50"
    req = urllib.request.Request(
        url,
        headers={
            "Authorization": f"Bearer {access_token}",
            "User-Agent": "Jotto-Integration/1.0",
        },
        method="GET",
    )
    with urllib.request.urlopen(req) as resp:
        data = json.loads(resp.read())
    return [{"id": s["id"], "key": s.get("key", ""), "name": s["name"]} for s in data.get("results", [])]


def fetch_google_drive_folders(credentials_config):
    from google.oauth2.credentials import Credentials
    from googleapiclient.discovery import build

    creds = Credentials(
        token=credentials_config.get("token"),
        refresh_token=credentials_config["refresh_token"],
        client_id=credentials_config["client_id"],
        client_secret=credentials_config["client_secret"],
        token_uri="https://oauth2.googleapis.com/token",
    )

    if creds.expired or not creds.valid:
        from google.auth.transport.requests import Request
        creds.refresh(Request())

    service = build("drive", "v3", credentials=creds)
    results = service.files().list(
        q="mimeType='application/vnd.google-apps.folder' and trashed=false",
        fields="files(id,name)",
    ).execute()

    return [{"id": f["id"], "name": f["name"]} for f in results.get("files", [])]
