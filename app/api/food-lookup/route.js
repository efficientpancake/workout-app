// "Look it up online": when the free food databases don't have a food (or
// have it with no nutrition), Claude searches the web for its nutrition label
// and sends back the numbers for you to check before saving.
// Costs a few cents per lookup, so it only runs when you tap the button.
// Protected by the sign-in lock like every other page.
import Anthropic from "@anthropic-ai/sdk";
import { LABEL_RULES, MODEL, SCHEMA, errorResponse, labelFromResponse, toFood } from "../../../lib/label-ai";

const SYSTEM = `You find the nutrition label for one food and report its numbers.

Search the web for the food the user names. Prefer, in this order: the brand's own website, a large supermarket's product page (Tesco, Sainsbury's, Waitrose, Ocado, Walmart, Target and similar), then a reputable nutrition site. Copy the numbers from the label as printed. Never estimate or average numbers yourself: if you can't find a label, set found to false.

${LABEL_RULES}

If several flavors or sizes exist and the user didn't say which, pick the most common one and name it exactly in name, and say so in note. sourceUrl is the page the numbers came from; sourceName is that site's name. Keep note to one short sentence, or "".`;

// A web search can take 20-40 seconds; give it room before Vercel cuts it off.
export const maxDuration = 60;

let client = null;

export async function POST(request) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return Response.json({ error: "nokey" }, { status: 503 });
  }
  let query = "";
  try {
    query = String((await request.json()).query || "").trim().slice(0, 120);
  } catch {}
  if (!query) return Response.json({ error: "empty" }, { status: 400 });

  client ??= new Anthropic();
  const messages = [{ role: "user", content: `Find the nutrition label for: ${query}` }];

  try {
    let response;
    // A long search can pause partway; send it back so it carries on.
    for (let i = 0; i < 4; i++) {
      response = await client.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        // If Sonnet 5.5 declines, the API retries on another model by itself.
        fallbacks: "default",
        output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
        system: SYSTEM,
        tools: [
          { type: "web_search_20260209", name: "web_search", max_uses: 3 },
          { type: "web_fetch_20260209", name: "web_fetch", max_uses: 2, max_content_tokens: 8000 },
        ],
        messages,
      });
      if (response.stop_reason !== "pause_turn") break;
      messages.push({ role: "assistant", content: response.content });
    }

    if (response.stop_reason === "refusal") return Response.json({ error: "failed", detail: "declined" }, { status: 502 });
    const label = labelFromResponse(response);
    if (!label) {
      console.error("food-lookup: unreadable answer", response.stop_reason);
      return Response.json({ error: "failed", detail: `unreadable answer (${response.stop_reason})` }, { status: 502 });
    }
    if (!label.found) return Response.json({ found: false });
    const food = toFood(label);
    if (!food) return Response.json({ found: false });
    return Response.json({ found: true, food, sourceUrl: label.sourceUrl || null, sourceName: label.sourceName || null, note: label.note || null });
  } catch (err) {
    return errorResponse(err, "food-lookup");
  }
}
