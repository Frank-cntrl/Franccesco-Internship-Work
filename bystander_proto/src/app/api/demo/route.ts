import { NextRequest, NextResponse } from "next/server";

// In-memory store for demo encrypted chunks (resets on server restart)
const sessions = new Map<
  string,
  { chunks: string[]; key: string; createdAt: number }
>();

// POST — save encrypted session
export async function POST(req: NextRequest) {
  const { sessionId, chunks, key } = await req.json();
  sessions.set(sessionId, { chunks, key, createdAt: Date.now() });

  // Clean up sessions older than 1 hour
  const oneHour = 60 * 60 * 1000;
  for (const [id, session] of sessions) {
    if (Date.now() - session.createdAt > oneHour) {
      sessions.delete(id);
    }
  }

  return NextResponse.json({ status: "saved", sessionId });
}

// GET — retrieve encrypted session
export async function GET(req: NextRequest) {
  const sessionId = req.nextUrl.searchParams.get("id");
  if (!sessionId) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  const session = sessions.get(sessionId);
  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  // Return chunks but NOT the key — the key comes from the QR code / link
  return NextResponse.json({
    sessionId,
    chunks: session.chunks,
  });
}
