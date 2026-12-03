// "Photo of your meal": Claude looks at a photo of what you're eating and
// estimates each food on the plate, its weight, and its nutrition. These are
// estimates, so you review and adjust them before anything is saved.
// Runs only when you send a photo. Protected by the sign-in lock like every
// other page.
import Anthropic from "@anthropic-ai/sdk";
import { MODEL, errorResponse, readLabel } from "../../../lib/label-ai";

const NUM = { type: "number" };
const ITEM = {
  type: "object",
  additionalProperties: false,
  required: ["name", "grams", "kcal", "protein", "carbs", "sugar", "fat", "satFat", "fiber", "salt"],
  properties: {
    name: { type: "string" },
    grams: NUM,
    kcal: NUM,
    protein: NUM,
    carbs: NUM,
    sugar: NUM,
    fat: NUM,
    satFat: NUM,
    fiber: NUM,
    salt: NUM,
  },
};
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["found", "items", "note"],
  properties: {
    found: { type: "boolean" },
    items: { type: "array", items: ITEM },
    note: { type: "string" },
  },
};

const SYSTEM = `You estimate the nutrition of a meal from photos.

List each separate food you can see as its own item (for example "Grilled chicken breast", "White rice", "Caesar dressing"). For each, estimate the weight in grams of the portion shown, judging size from the plate, bowl, cutlery, hands or packaging. Then give typical nutrition PER 100 g for that food as prepared (cooked, dressed, fried and so on): kcal, and grams of protein, carbs, sugar, fat, satFat (saturated fat), fiber and salt. Use standard food composition values like the USDA's; do not invent unusual numbers.

Include cooking oil, butter, sauces and dressings as their own items when the food looks fried, glossy or dressed, because they add a lot of calories. If the user adds a note (for example "cooked in olive oil" or "I only ate half"), follow it: it overrides what the photo suggests.

Use -1 for any number you can't reasonably estimate. If the photos show no food, set found to false and items to []. Keep note to one short sentence about the biggest uncertainty (for example portion size or a hidden sauce), or "".`;

export const maxDuration = 60;

const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
let client = null;

const r1 = (v) => (typeof v === "number" && isFinite(v) && v >= 0 ? Math.round(v * 10) / 10 : null);

export async function POST(request) {
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ error: "nokey" }, { status: 503 });

  let body = {};
  try {
    body = await request.json();
  } catch {}
  const images = (Array.isArray(body.images) ? body.images : [])
    .slice(0, 3)
    .map((src) => /^data:([^;]+);base64,(.+)$/.exec(String(src || "")))
    .filter((m) => m && TYPES.includes(m[1]));
  if (!images.length) return Response.json({ error: "empty" }, { status: 400 });
  const note = String(body.note || "").trim().slice(0, 300);

  client ??= new Anthropic();
  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 6000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: [
            ...images.map((m) => ({ type: "image", source: { type: "base64", media_type: m[1], data: m[2] } })),
            { type: "text", text: note ? `Estimate this meal. My note: ${note}` : "Estimate this meal." },
          ],
        },
      ],
    });

    if (response.stop_reason === "refusal") return Response.json({ error: "failed", detail: "declined" }, { status: 502 });
    const texts = response.content.filter((b) => b.type === "text").map((b) => b.text);
    const meal = readLabel(texts.join(""));
    if (!meal) return Response.json({ error: "failed", detail: `unreadable answer (${response.stop_reason})` }, { status: 502 });

    // Into the app's food shape: per 100 g, with the estimated portion as the
    // serving, so changing the grams scales everything.
    const foods = (meal.items || [])
      .map((it) => {
        const grams = r1(it.grams);
        const kcal = r1(it.kcal);
        if (!grams || kcal == null) return null;
        return {
          food: {
            name: String(it.name || "Food").slice(0, 80),
            brand: null,
            barcode: null,
            basis: "per100g",
            servingGrams: grams,
            servingLabel: null,
            source: "estimate",
            nutrients: {
              kcal: Math.round(kcal),
              protein: r1(it.protein),
              carbs: r1(it.carbs),
              sugar: r1(it.sugar),
              fat: r1(it.fat),
              satFat: r1(it.satFat),
              fiber: r1(it.fiber),
              salt: r1(it.salt),
            },
          },
          grams: Math.round(grams),
        };
      })
      .filter(Boolean);
    if (!meal.found || !foods.length) return Response.json({ found: false });
    return Response.json({ found: true, items: foods, note: meal.note || null });
  } catch (err) {
    return errorResponse(err, "meal-photo");
  }
}
