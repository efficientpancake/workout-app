// "Photo of your meal" and "Describe it": Claude looks at a photo of what
// you're eating, or reads what you typed ("one large poached egg and a cup of
// skim milk"), and lists each food with its amount and nutrition. You review
// and adjust before anything is saved.
// Runs only when you send a photo. Protected by the sign-in lock like every
// other page.
import Anthropic from "@anthropic-ai/sdk";
import { MODEL, errorResponse, readLabel } from "../../../lib/label-ai";

const NUM = { type: "number" };
const ITEM = {
  type: "object",
  additionalProperties: false,
  required: ["name", "quantity", "portion", "grams", "kcal", "protein", "carbs", "sugar", "fat", "satFat", "fiber", "salt"],
  properties: {
    name: { type: "string" },
    quantity: NUM,
    portion: { type: "string" },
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

const SYSTEM = `You estimate the nutrition of what someone ate, from photos, a description, or both.

List each separate food as its own item (for example "Egg, poached", "Skim milk", "Caesar dressing"). For each, give the amount in an everyday unit: quantity and portion, where portion is a singular household unit like "large egg", "cup", "tbsp", "tsp", "slice", "piece", "medium banana" or "bar". Use the person's own words when they give them ("a cup of skim milk" is quantity 1, portion "cup"; "two eggs" is quantity 2, portion "large egg" unless they say a size). For photos, judge size from the plate, bowl, cutlery, hands or packaging. grams is the total weight of the whole amount (quantity x one portion). Then give typical nutrition PER 100 g for that food as prepared (cooked, dressed, fried and so on): kcal, and grams of protein, carbs, sugar, fat, satFat (saturated fat), fiber and salt. Use standard food composition values like the USDA's; do not invent unusual numbers.

If the description is a recipe or a whole batch (the ingredients of a pot of chili, a soup, a casserole), list every ingredient in the full amount given, as listed (raw ground turkey is raw, a can of beans is the drained or undrained can as they say), and never scale it down to one portion: the person will say how much the batch made. Leave out water.

Include cooking oil, butter, sauces and dressings as their own items when the food looks fried, glossy or dressed, because they add a lot of calories. If the user adds a note (for example "cooked in olive oil" or "I only ate half"), follow it: it overrides what the photo suggests.

Use -1 for any number you can't reasonably estimate. If there is no food in the photos or description, set found to false and items to []. Keep note to one short sentence about the biggest uncertainty (for example portion size or a hidden sauce), or "".`;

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
  const note = String(body.note || "").trim().slice(0, 600);
  if (!images.length && !note) return Response.json({ error: "empty" }, { status: 400 });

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
            {
              type: "text",
              text: images.length ? (note ? `Estimate this meal. My note: ${note}` : "Estimate this meal.") : `Estimate what I ate: ${note}`,
            },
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
        const quantity = r1(it.quantity) || 1;
        const portion = String(it.portion || "").trim().slice(0, 40);
        const each = Math.round((grams / quantity) * 10) / 10;
        return {
          food: {
            name: String(it.name || "Food").slice(0, 80),
            brand: null,
            barcode: null,
            basis: "per100g",
            servingGrams: portion ? each : grams,
            servingLabel: portion ? `1 ${portion}` : null,
            // lib/nutrition.js turns this into the unit picker's portion.
            portionTexts: portion ? [{ text: portion, grams: each }] : [],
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
          quantity: portion ? quantity : null,
        };
      })
      .filter(Boolean);
    if (!meal.found || !foods.length) return Response.json({ found: false });
    return Response.json({ found: true, items: foods, note: meal.note || null });
  } catch (err) {
    return errorResponse(err, "meal-photo");
  }
}
