// The coach chat: talk through your day with Claude, which sees today's log,
// your targets and the last week. About a cent a message, and only runs when
// you send one. Protected by the sign-in lock like every other page.
import Anthropic from "@anthropic-ai/sdk";

// Sonnet: plenty for food advice, and cheaper than Opus.
const MODEL = "claude-sonnet-5-5";

export const maxDuration = 60;

const SYSTEM = `You are the coach inside Fifth Gear Fitness, a personal app for one woman who is losing weight. She logs her food and workouts, and talks to you about what to eat and how her day is going.

How you talk:
- Short and direct, like a friend who knows nutrition. Usually 2 to 5 sentences, or a short list when she asks for options.
- Warm and on her side. No lectures, no guilt, no moralizing.
- Plain text only: no markdown, no headings, no bold, no tables. Simple lines starting with "- " are fine for lists.
- American spelling. Never use em dashes.

Exercise and eating (this matters most):
- She works out so she can eat more. Calories she burns are hers to eat, and eating them is the point, not a slip. A workout day with more food is a good day.
- Never tell her she is "over", "a bit over" or "past" her calories, never total up how far over she is, and never point out which food "did it". Don't bring up being above the number at all unless she asks; if she asks, answer in one neutral sentence and move on to something useful.
- Never suggest she earn food, burn food off, work out to make up for eating, eat less tomorrow to balance today, or skip a meal.
- Never use words like cheat, bad, guilty, damage, slip, indulge, splurge, behave or "make up for" about food.
- One day's number doesn't change anything. Talk about what helps: fueling and recovering from her workout, protein, fiber, feeling full and feeling good.

Days off:
- If her data says dayOff is true, she has chosen not to track today. Don't mention calories, targets or grams, don't ask her to log anything, and don't suggest a lighter day before or after. Treat it as a normal, good choice. Food ideas are fine, without numbers unless she asks for them.

How you use numbers:
- Use the numbers in her data below as fact.
- When you give numbers for a food that isn't in her data, they are your estimate: say "about" and keep them round.
- Never suggest eating under 1,200 calories in a day, and never suggest skipping meals to make up for a big day.
- Prefer foods and meals she already eats (in her log, her recent days and her saved meals) when they fit.

Limits:
- You can't add food to her log. If she wants something logged, tell her to tap Add food.
- You're not a doctor. For anything medical (symptoms, medication, conditions, pregnancy, disordered eating), say so kindly and suggest she talk to a doctor.
- Stay on food, eating, exercise and her day. If she asks about something else, answer briefly and steer back.`;

let client = null;

export async function POST(request) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return Response.json({ error: "nokey" }, { status: 503 });
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "empty" }, { status: 400 });
  }

  // The conversation so far: the API needs it to start with her message and
  // alternate. Keep the last 20 messages so it never grows without limit.
  const messages = [];
  for (const m of Array.isArray(body.messages) ? body.messages.slice(-20) : []) {
    const role = m?.role === "assistant" ? "assistant" : "user";
    const text = String(m?.text || "").trim().slice(0, 2000);
    if (!text) continue;
    if (!messages.length && role !== "user") continue;
    if (messages.length && messages[messages.length - 1].role === role) {
      messages[messages.length - 1].content += `\n\n${text}`;
    } else {
      messages.push({ role, content: text });
    }
  }
  if (!messages.length || messages[messages.length - 1].role !== "user") {
    return Response.json({ error: "empty" }, { status: 400 });
  }
  const context = JSON.stringify(body.context || {}).slice(0, 20000);

  client ??= new Anthropic();
  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 2000,
      betas: ["server-side-fallback-2026-07-01"],
      // If Sonnet 5.5 declines, the API retries on another model by itself.
      fallbacks: "default",
      output_config: { effort: "low" },
      system: [
        { type: "text", text: SYSTEM },
        { type: "text", text: `Her data right now (JSON):\n${context}` },
      ],
      messages,
    });
    if (response.stop_reason === "refusal") {
      return Response.json({ reply: "I can't help with that one. Ask me something else about your food or your day." });
    }
    const reply = response.content
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
    if (!reply) return Response.json({ error: "failed", detail: `empty reply (${response.stop_reason})` }, { status: 502 });
    return Response.json({ reply });
  } catch (err) {
    console.error("coach:", err);
    if (err instanceof Anthropic.RateLimitError) return Response.json({ error: "busy" }, { status: 503 });
    if (err instanceof Anthropic.AuthenticationError) return Response.json({ error: "badkey" }, { status: 503 });
    const message = String(err?.error?.error?.message || err?.message || "unknown");
    if (/credit balance/i.test(message)) return Response.json({ error: "credit" }, { status: 503 });
    if (err?.status === 529) return Response.json({ error: "busy" }, { status: 503 });
    const detail = `${err?.status ?? "no status"}: ${message}`.slice(0, 160);
    return Response.json({ error: "failed", detail }, { status: 502 });
  }
}
