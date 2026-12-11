// How much one US cup of a food weighs, so any food can be measured in cups.
// Claude gives the typical weight from standard food data; the app marks it
// as an estimate and saves it with the food, so each food asks only once.
// Protected by the sign-in lock like every other page.
import Anthropic from "@anthropic-ai/sdk";
import { MODEL, errorResponse, readLabel } from "../../../lib/label-ai";

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["grams"],
  properties: { grams: { type: "number" } },
};

const SYSTEM = `You give the typical weight in grams of one level US cup (240 ml) of a food, as served (for example dry cereal as poured, cooked rice, milk). Use standard food composition data like the USDA's. If the product's serving label is given and shows a cup amount with grams, use that. If the food can't sensibly be measured in cups (a whole sandwich, a pizza slice), answer -1.`;

export const maxDuration = 30;
let client = null;

export async function POST(request) {
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ error: "nokey" }, { status: 503 });
  let body = {};
  try {
    body = await request.json();
  } catch {}
  const name = String(body.name || "").trim().slice(0, 120);
  if (!name) return Response.json({ error: "empty" }, { status: 400 });
  const brand = String(body.brand || "").trim().slice(0, 80);
  const label = String(body.servingLabel || "").trim().slice(0, 80);

  client ??= new Anthropic();
  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 1000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `Food: ${name}${brand ? `\nBrand: ${brand}` : ""}${label ? `\nServing label: ${label}` : ""}`,
        },
      ],
    });
    const out = readLabel(response.content.filter((b) => b.type === "text").map((b) => b.text).join(""));
    const grams = Number(out?.grams);
    if (!(grams > 0 && grams < 2000)) return Response.json({ grams: null });
    return Response.json({ grams: Math.round(grams) });
  } catch (err) {
    return errorResponse(err, "cup-weight");
  }
}
