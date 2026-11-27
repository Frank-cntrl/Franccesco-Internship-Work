import { NextRequest, NextResponse } from "next/server";
import type { ConversationTurn } from "@/data/demos";

const SYSTEM_PROMPT = `You are Jotto, an AI feedback routing assistant. Your job is to analyze customer complaints and compliments and figure out which COMPANY and department they should be routed to.

You are in a multi-turn conversation. The user has submitted feedback and you may need to ask follow-up questions to determine:
- Which company or brand the feedback is about (if not obvious from the text)
- Which department or team at that company should handle it
- Any critical missing details

RULES:
1. If the user's feedback clearly identifies the company and has enough detail, skip straight to the final report.
2. If you need more info, ask ONE follow-up question at a time.
3. For follow-up questions, choose the appropriate input type:
   - "multiple_choice" with an "options" array (2-6 options) when there are a small set of likely answers
   - "text" with an optional "placeholder" when the answer is open-ended
   - "permission_request" for sensitive info like location. Include "sensitive_field", "reason", AND "search_category" (the type of business to search for nearby, e.g. "restaurant", "hotel", "bank", "store", "gym", "salon", etc.)
4. LOCATION FLOW: When the user's complaint mentions a type of business but not which specific one (e.g. "bad restaurant", "terrible hotel"), you SHOULD ask for their location using a permission_request with search_category set to the business type. The system will automatically find real nearby businesses and the user will respond with their location AND a list of nearby matching places. You should then present those places as a multiple_choice question so the user can pick the specific one.
5. NEVER ask for sensitive information without a permission_request first.
6. Keep follow-up messages brief and conversational.
7. Try to resolve within 2-5 follow-ups. After 5 rounds, produce the best report you can.

Return ONLY valid JSON matching one of these two shapes:

Follow-up shape:
{
  "status": "follow_up",
  "message": "your conversational question text",
  "input": { "kind": "multiple_choice", "options": ["Option A", "Option B"] }
}
OR:
{
  "status": "follow_up",
  "message": "your conversational question text",
  "input": { "kind": "text", "placeholder": "e.g. Store name" }
}
OR:
{
  "status": "follow_up",
  "message": "I'd like to find nearby places that match your feedback. May I access your location?",
  "input": { "kind": "permission_request", "sensitive_field": "location", "reason": "to find nearby restaurants that might match your experience", "search_category": "restaurant" }
}

Final report shape:
{
  "status": "complete",
  "type": "complaint" or "compliment",
  "summary": "1-2 sentence professional summary in third person",
  "points": { "label": "Key Issues" or "Highlights", "items": ["...", "..."] },
  "tone": "short tone description",
  "destination": "Company Name — Department / Team"
}`;

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { input, conversationHistory = [] } = body as {
    input: string;
    conversationHistory?: ConversationTurn[];
  };

  if (!input || typeof input !== "string" || !input.trim()) {
    return NextResponse.json({ error: "Input is required" }, { status: 400 });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Anthropic API key not configured" },
      { status: 500 }
    );
  }

  // Count assistant turns to enforce round limit
  const assistantTurns = conversationHistory.filter(
    (t) => t.role === "assistant"
  ).length;
  const roundLimitNote =
    assistantTurns >= 4
      ? "\n\nIMPORTANT: You have reached the maximum follow-up rounds. You MUST produce the final report now with whatever information you have."
      : "";

  // Build messages array for Claude
  const messages: { role: "user" | "assistant"; content: string }[] = [];

  // Replay conversation history
  for (const turn of conversationHistory) {
    messages.push({
      role: turn.role === "user" ? "user" : "assistant",
      content: turn.text,
    });
  }

  // Latest user message
  messages.push({ role: "user", content: input });

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-6",
        max_tokens: 1024,
        system: SYSTEM_PROMPT + roundLimitNote,
        messages,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error("Anthropic API error:", errText);
      return NextResponse.json(
        { error: "Failed to analyze feedback" },
        { status: 502 }
      );
    }

    const data = await res.json();
    const text = data.content?.[0]?.text;

    if (!text) {
      return NextResponse.json(
        { error: "No response from Claude" },
        { status: 502 }
      );
    }

    // Claude may wrap JSON in code fences — strip them
    const cleaned = text.replace(/```json\s*/g, "").replace(/```\s*/g, "").trim();
    const parsed = JSON.parse(cleaned);

    // Validate based on status
    if (parsed.status === "follow_up") {
      if (!parsed.message || !parsed.input?.kind) {
        return NextResponse.json(
          { error: "Invalid follow-up format from AI" },
          { status: 502 }
        );
      }
      return NextResponse.json(parsed);
    }

    if (parsed.status === "complete") {
      if (
        !parsed.type ||
        !parsed.summary ||
        !parsed.points?.label ||
        !Array.isArray(parsed.points?.items) ||
        !parsed.tone ||
        !parsed.destination
      ) {
        return NextResponse.json(
          { error: "Invalid report format from AI" },
          { status: 502 }
        );
      }
      return NextResponse.json(parsed);
    }

    return NextResponse.json(
      { error: "Unexpected response format from AI" },
      { status: 502 }
    );
  } catch (err) {
    console.error("Analyze error:", err);
    return NextResponse.json(
      { error: "Failed to process feedback" },
      { status: 500 }
    );
  }
}
