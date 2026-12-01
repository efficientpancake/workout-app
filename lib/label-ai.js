// Shared by the two features that ask Claude to read a nutrition label:
// "Look it up online" (app/api/food-lookup) and "Photo of the label"
// (app/api/label-photo). Server only.
import Anthropic from "@anthropic-ai/sdk";

// Sonnet: plenty for reading a nutrition label, and cheaper than Opus.
export const MODEL = "claude-sonnet-5-5";

// No "number or null" types: the API limits those, so a missing value is -1
// and a missing piece of text is "".
const NUM = { type: "number" };
const NUTRIENTS = {
  type: "object",
  additionalProperties: false,
  required: ["kcal", "protein", "carbs", "sugar", "fat", "satFat", "fiber", "salt"],
  properties: { kcal: NUM, protein: NUM, carbs: NUM, sugar: NUM, fat: NUM, satFat: NUM, fiber: NUM, salt: NUM },
};

export const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["found", "name", "brand", "servingLabel", "servingGrams", "per100g", "perServing", "sourceUrl", "sourceName", "note"],
  properties: {
    found: { type: "boolean" },
    name: { type: "string" },
    brand: { type: "string" },
    servingLabel: { type: "string" },
    servingGrams: NUM,
    per100g: NUTRIENTS,
    perServing: NUTRIENTS,
    sourceUrl: { type: "string" },
    sourceName: { type: "string" },
    note: { type: "string" },
  },
};

// How to turn a label into numbers, the same for both features.
export const LABEL_RULES = `Fill in per100g and perServing when the label gives them (UK and EU labels usually give per 100 g; US labels give per serving). Units: kcal for energy (if only kJ is printed, divide by 4.184), grams for everything else. satFat is saturated fat ("of which saturates"). Salt in grams: if only sodium is given, salt = sodium x 2.5 (convert mg to g first). Use -1 for any number the label doesn't show (if the label has no per 100 g column, set every per100g value to -1; same for perServing), and "" for any text you don't have. servingLabel is the serving as printed (for example "45 g" or "2/3 cup (55 g)"), and servingGrams is its weight in grams.`;

// The JSON label, even if Claude wrote a few words around it.
export function readLabel(text) {
  try {
    return JSON.parse(text);
  } catch {}
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

export function labelFromResponse(response) {
  const texts = response.content.filter((b) => b.type === "text").map((b) => b.text);
  return readLabel(texts.join("")) || readLabel(texts[texts.length - 1] || "");
}

// The same short error codes for both, so the screen can say what to do.
export function errorResponse(err, tag) {
  console.error(`${tag}:`, err);
  if (err instanceof Anthropic.RateLimitError) return Response.json({ error: "busy" }, { status: 503 });
  if (err instanceof Anthropic.AuthenticationError) return Response.json({ error: "badkey" }, { status: 503 });
  const message = String(err?.error?.error?.message || err?.message || "unknown");
  if (/credit balance/i.test(message)) return Response.json({ error: "credit" }, { status: 503 });
  if (err?.status === 529) return Response.json({ error: "busy" }, { status: 503 });
  // Shown on screen so a screenshot tells us what went wrong.
  const detail = `${err?.status ?? "no status"}: ${message}`.slice(0, 160);
  return Response.json({ error: "failed", detail }, { status: 502 });
}

const r1 = (v) => (typeof v === "number" && isFinite(v) && v >= 0 ? Math.round(v * 10) / 10 : null);
const clean = (n) =>
  n && {
    kcal: r1(n.kcal) == null ? null : Math.round(n.kcal),
    protein: r1(n.protein),
    carbs: r1(n.carbs),
    sugar: r1(n.sugar),
    fat: r1(n.fat),
    satFat: r1(n.satFat),
    fiber: r1(n.fiber),
    salt: r1(n.salt),
  };

// Into the app's food shape. Per 100 g when the label has it (so grams work),
// otherwise per serving. extra overrides fields like source or barcode.
export function toFood(l, extra = {}) {
  const per100 = clean(l.per100g);
  const perServing = clean(l.perServing);
  const grams = r1(l.servingGrams);
  const base = {
    name: l.name || "Unnamed food",
    brand: l.brand || null,
    barcode: null,
    servingLabel: l.servingLabel || null,
    source: "web",
    sourceUrl: l.sourceUrl || null,
    ...extra,
  };
  if (per100?.kcal != null) return { ...base, basis: "per100g", servingGrams: grams, nutrients: per100 };
  if (perServing?.kcal != null) return { ...base, basis: "perServing", servingGrams: grams, nutrients: perServing };
  return null;
}
