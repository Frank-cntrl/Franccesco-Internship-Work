import asyncio
import json
import os
import discord
from discord import app_commands
from aiohttp import web

BOT_TOKEN = os.environ.get("DISCORD_BOT_TOKEN")  # set in .env — never hardcode
HTTP_PORT = int(os.environ.get("BOT_HTTP_PORT", "9090"))
CONFIG_PATH = os.path.join(os.path.dirname(__file__), "discord_channels.json")

intents = discord.Intents.default()
client = discord.Client(intents=intents)
tree = app_commands.CommandTree(client)


# ── Per-server channel config ─────────────────────────────

def _load_config() -> dict:
    if os.path.exists(CONFIG_PATH):
        with open(CONFIG_PATH) as f:
            return json.load(f)
    return {}


def _save_config(cfg: dict):
    with open(CONFIG_PATH, "w") as f:
        json.dump(cfg, f, indent=2)


# ── Slash commands ────────────────────────────────────────

@tree.command(name="setchannel", description="Set this channel to receive Jotto survey responses")
async def setchannel(interaction: discord.Interaction):
    cfg = _load_config()
    cfg[str(interaction.guild_id)] = {
        "channel_id": interaction.channel_id,
        "channel_name": interaction.channel.name,
        "guild_name": interaction.guild.name,
    }
    _save_config(cfg)
    await interaction.response.send_message(
        f"Jotto responses will now be posted to **#{interaction.channel.name}**.",
        ephemeral=False,
    )


@tree.command(name="status", description="Show Jotto bot status and configured channel")
async def status(interaction: discord.Interaction):
    cfg = _load_config()
    server_cfg = cfg.get(str(interaction.guild_id))

    embed = discord.Embed(title="Jotto Bot Status", color=0x5865F2)
    embed.add_field(name="Bot", value=f"Online as **{client.user.name}**", inline=False)

    if server_cfg:
        embed.add_field(
            name="Response Channel",
            value=f"<#{server_cfg['channel_id']}>",
            inline=False,
        )
    else:
        embed.add_field(
            name="Response Channel",
            value="Not configured — use `/setchannel` to set one",
            inline=False,
        )

    embed.add_field(name="Servers", value=str(len(client.guilds)), inline=True)
    await interaction.response.send_message(embed=embed)


# ── Embed builder ─────────────────────────────────────────

def _build_embed(event_type: str, payload: dict) -> discord.Embed:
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
    created_at = response_data.get("createdAt", "")

    color_map = {"text": 0xFEE75C, "video": 0x5865F2, "audio": 0x57F287}
    title = (
        "New Survey Response" if event_type == "response.created"
        else "Survey Response Updated"
    )

    embed = discord.Embed(title=title, color=color_map.get(content_type, 0x99AAB5))
    embed.add_field(name="Survey", value=survey_name, inline=True)
    embed.add_field(name="Type", value=f"`{content_type}`", inline=True)
    embed.add_field(name="Respondent", value=respondent_label, inline=True)

    if prompt_text:
        embed.add_field(name="Prompt", value=prompt_text[:200], inline=False)
    if content:
        embed.add_field(name="Response", value=content[:500], inline=False)
    if media_url:
        embed.add_field(name="Recording", value=media_url, inline=False)

    embed.set_footer(text=f"Response ID: {response_id}")

    if created_at:
        try:
            from datetime import datetime
            dt = datetime.fromisoformat(created_at.replace("Z", "+00:00"))
            embed.timestamp = dt
        except (ValueError, TypeError):
            pass

    return embed


# ── HTTP server (receives events from dispatch.py) ───────

async def handle_post(request: web.Request):
    try:
        data = await request.json()
    except Exception:
        return web.json_response({"error": "invalid json"}, status=400)

    event_type = data.get("event_type", "response.created")
    payload = data.get("payload", data)

    cfg = _load_config()
    if not cfg:
        return web.json_response({"error": "no channels configured"}, status=200)

    embed = _build_embed(event_type, payload)
    posted = 0

    for guild_id, server_cfg in cfg.items():
        channel_id = server_cfg.get("channel_id")
        if not channel_id:
            continue
        channel = client.get_channel(channel_id)
        if not channel:
            try:
                channel = await client.fetch_channel(channel_id)
            except Exception as e:
                print(f"[bot] could not reach channel {channel_id}: {e}")
                continue
        try:
            await channel.send(embed=embed)
            posted += 1
        except Exception as e:
            print(f"[bot] failed to post to {channel_id}: {e}")

    return web.json_response({"posted": posted})


async def handle_health(request: web.Request):
    return web.json_response({
        "status": "ok",
        "bot": str(client.user) if client.user else "connecting...",
        "guilds": len(client.guilds) if client.is_ready() else 0,
        "channels_configured": len(_load_config()),
    })


# ── Startup ───────────────────────────────────────────────

@client.event
async def on_ready():
    await tree.sync()
    print(f"Bot ready: {client.user} (ID: {client.user.id})")
    print(f"Servers: {[g.name for g in client.guilds]}")
    print(f"HTTP server on port {HTTP_PORT}")
    print(f"Channels configured: {len(_load_config())}")


async def main():
    app = web.Application()
    app.router.add_post("/post", handle_post)
    app.router.add_get("/health", handle_health)

    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, "0.0.0.0", HTTP_PORT)
    await site.start()
    print(f"HTTP server listening on port {HTTP_PORT}")

    async with client:
        await client.start(BOT_TOKEN)


if __name__ == "__main__":
    asyncio.run(main())
