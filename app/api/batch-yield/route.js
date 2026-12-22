// How much a batch you cooked makes, when you didn't measure it: Claude
// estimates the cooked volume in cups and weight in grams from the
// ingredients. The app labels it as an estimate.
// Protected by the sign-in lock like every other page.
import Anthropic from "@anthropic-ai/sdk";
import { MODEL, errorResponse, readLabel } from "../../../lib/label-ai";

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["cups", "grams", "note"],
  properties: {
    cups: { type: "number" },
    grams: { type: "number" },
    note: { type: "string" },
  },
};

const SYSTEM = `You estimate how much a home-cooked batch makes once it's cooked, from its ingredients and their raw amounts. Give the total cooked volume in level US cups (240 ml) and the total cooked weight in grams.

Think about what cooking does: meat loses about a quarter of its weight; dry rice, pasta, oats, lentils and dried beans absorb water and roughly double to triple; vegetables shrink as they cook down; soups, chili and stews include their liquid, and simmering reduces it some. If the ingredients don't list water or broth but the dish normally has it (dried beans, rice, soup), assume the usual amount. Use typical densities (chili or stew about 250 g a cup).

If the dish isn't usually measured in cups (a casserole, a loaf, a frittata), still give your best cup estimate. Use -1 for cups or grams only if you truly can't tell. Keep note to one short sentence on the biggest uncertainty, or "".`;

export const maxDuration = 30;
let client = null;

export async function POST(request) {
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ error: "nokey" }, { status: 503 });
  let body = {};
  try {
    body = await request.json();
  } catch {}
  const name = String(body.name || "").trim().slice(0, 120);
  const items = (Array.isArray(body.items) ? body.items : [])
    .slice(0, 40)
    .map((it) => String(it || "").trim().slice(0, 160))
    .filter(Boolean);
  if (!items.length) return Response.json({ error: "empty" }, { status: 400 });

  client ??= new Anthropic();
  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 2000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `${name ? `Dish: ${name}\n` : ""}Ingredients:\n${items.map((t) => `- ${t}`).join("\n")}`,
        },
      ],
    });
    const out = readLabel(response.content.filter((b) => b.type === "text").map((b) => b.text).join(""));
    const cups = Number(out?.cups);
    if (!(cups > 0 && cups < 200)) return Response.json({ cups: null });
    const grams = Number(out?.grams);
    return Response.json({
      cups: Math.round(cups * 2) / 2 || 0.5,
      grams: grams > 0 ? Math.round(grams) : null,
      note: String(out?.note || "").slice(0, 200),
    });
  } catch (err) {
    return errorResponse(err, "batch-yield");
  }
}
