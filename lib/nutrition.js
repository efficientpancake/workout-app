// Calorie target math, unit conversions, and food lookups.

// ---- Units ----

export const KG_PER_LB = 0.45359237;
export const CM_PER_IN = 2.54;

export const kgToLb = (kg) => kg / KG_PER_LB;
export const lbToKg = (lb) => lb * KG_PER_LB;

export function cmToFtIn(cm) {
  const totalIn = cm / CM_PER_IN;
  let ft = Math.floor(totalIn / 12);
  let inches = Math.round(totalIn - ft * 12);
  if (inches === 12) {
    ft += 1;
    inches = 0;
  }
  return { ft, inches };
}

export const ftInToCm = (ft, inches) => (Number(ft) * 12 + Number(inches || 0)) * CM_PER_IN;

// ---- Calorie target ----

export const ACTIVITY = [
  { id: "sedentary", label: "Mostly sitting, little exercise", factor: 1.2 },
  { id: "light", label: "Exercise 1 to 3 days a week", factor: 1.375 },
  { id: "moderate", label: "Exercise 3 to 5 days a week", factor: 1.55 },
  { id: "very", label: "Exercise 6 or 7 days a week", factor: 1.725 },
];

// Weekly loss options, stored in kg. Shown as kg or lb.
export const PACES_KG = [0, 0.25, 0.5, 0.75];
export const PACES_LB = [0, 0.5, 1, 1.5];

// A common rule of thumb: about 7,700 calories per kg of body fat
// (about 3,500 per lb). An estimate, not exact.
const KCAL_PER_KG = 7700;

// Mifflin-St Jeor resting calories.
export function restingCalories({ sex, weight_kg, height_cm, age }) {
  const base = 10 * weight_kg + 6.25 * height_cm - 5 * age;
  return sex === "male" ? base + 5 : base - 161;
}

// Suggested daily targets from your stats. Returns null until the stats are
// filled in.
export function suggestTargets(p) {
  const { sex, weight_kg, height_cm, age, activity, pace_kg_week } = p;
  if (!sex || !weight_kg || !height_cm || !age || !activity) return null;
  const factor = ACTIVITY.find((a) => a.id === activity)?.factor ?? 1.2;
  const maintain = restingCalories(p) * factor;
  const deficit = ((pace_kg_week || 0) * KCAL_PER_KG) / 7;
  const floor = sex === "male" ? 1500 : 1200;
  const calories = Math.max(floor, Math.round((maintain - deficit) / 10) * 10);
  return {
    maintain: Math.round(maintain / 10) * 10,
    calories,
    hitFloor: maintain - deficit < floor,
    // UK targets (lib/targets.js): 45 g protein unless you set a personal
    // goal in g per kg, and 30 g fiber.
    protein: p.protein_per_kg ? Math.round(weight_kg * p.protein_per_kg) : 45,
    fiber: 30,
  };
}

// ---- Food amounts ----

export const NUTRIENTS = [
  { key: "protein", label: "Protein", unit: "g" },
  { key: "carbs", label: "Carbs", unit: "g" },
  { key: "sugar", label: "Sugar", unit: "g" },
  { key: "fat", label: "Fat", unit: "g" },
  { key: "satFat", label: "Saturated fat", unit: "g" },
  { key: "fiber", label: "Fiber", unit: "g" },
  { key: "salt", label: "Salt", unit: "g" },
];

// ---- Units ----
// An amount's unit is one of:
//   "g", "oz"            weight
//   "serving"            the food's own serving (servingGrams / servingLabel)
//   "p:<label>"          a household portion, like "p:large egg" or "p:cup",
//                        from portionsFor(food)

const OZ = 28.35;
const SIZES = ["extra large", "jumbo", "large", "medium", "small"];
const UNIT_WORDS = {
  cup: "cup", cups: "cup", c: "cup",
  tablespoon: "tbsp", tablespoons: "tbsp", tbsp: "tbsp", tbs: "tbsp", tbl: "tbsp",
  teaspoon: "tsp", teaspoons: "tsp", tsp: "tsp",
  slice: "slice", slices: "slice", piece: "piece", pieces: "piece", pc: "piece",
  bar: "bar", bars: "bar", egg: "egg", eggs: "egg", cookie: "cookie", cookies: "cookie",
  scoop: "scoop", scoops: "scoop", packet: "packet", packets: "packet", pouch: "pouch",
  container: "container", can: "can", bottle: "bottle", link: "link", links: "link",
  patty: "patty", patties: "patty", sandwich: "sandwich", bowl: "bowl", wrap: "wrap",
};

// "1", "2/3", "1 1/2", "1.5" -> a number.
function parseQty(text) {
  const t = text.trim();
  let m = /^(\d+)\s+(\d+)\/(\d+)$/.exec(t);
  if (m) return Number(m[1]) + Number(m[2]) / Number(m[3]);
  m = /^(\d+)\/(\d+)$/.exec(t);
  if (m) return Number(m[1]) / Number(m[2]);
  const n = Number(t);
  return isFinite(n) && n > 0 ? n : null;
}

// The food's own noun for size portions: "Egg, whole, boiled" -> "egg", so
// "large" reads "large egg".
function nounOf(food) {
  const w = String(food.name || "").split(/[,(]/)[0].trim().split(/\s+/)[0]?.toLowerCase() || "";
  if (!w) return "";
  return w.endsWith("ies") ? `${w.slice(0, -3)}y` : w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w;
}

// "1 large", "1 cup, chopped", "1 tablespoon" -> "large egg", "cup", "tbsp".
function portionLabel(text, food) {
  let label = text.replace(/\(.*?\)/g, "").split(",")[0].trim().toLowerCase();
  if (UNIT_WORDS[label]) return UNIT_WORDS[label];
  if (SIZES.includes(label)) return `${label} ${nounOf(food)}`.trim();
  return label;
}

// Every household portion the food has: the USDA's own list, plus the one
// printed on a label (like "2/3 cup (55 g)" -> 1 cup = 82.5 g).
export function portionsFor(food) {
  const out = [];
  const add = (label, grams, estimated = false) => {
    if (!label || !(grams > 0) || /^(g|grams?|oz|ml|serving)$/.test(label)) return;
    if (out.some((p) => p.label === label)) return;
    out.push({ label, grams: Math.round(grams * 10) / 10, ...(estimated ? { estimated: true } : {}) });
  };
  for (const p of food.portions || []) add(p.label, p.grams);
  for (const p of food.portionTexts || []) add(portionLabel(p.text, food), p.grams);
  const m = /^\s*(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)\s*([a-z][a-z .-]*?)\s*(?:\(|,|$)/i.exec(food.servingLabel || "");
  if (m) {
    const qty = parseQty(m[1]);
    const inParens = /\(\s*(\d+(?:\.\d+)?)\s*g\b/i.exec(food.servingLabel || "");
    const grams = inParens ? Number(inParens[1]) : food.servingGrams;
    if (qty && grams) add(portionLabel(m[2], food), grams / qty);
  }
  // A cup weight Claude estimated for this food (see cupWeight below).
  if (food.cupGrams > 0) add("cup", food.cupGrams, true);
  // Tablespoons and teaspoons follow from a cup: 16 tbsp or 48 tsp.
  const cup = out.find((p) => p.label === "cup");
  if (cup) {
    add("tbsp", cup.grams / 16, cup.estimated);
    add("tsp", cup.grams / 48, cup.estimated);
  }
  return out;
}

// Cups need to know what a cup of this food weighs. Foods that can be
// measured in grams can get it.
export const canEstimateCup = (food) =>
  !portionsFor(food).some((p) => p.label === "cup") && (food.basis === "per100g" || food.servingGrams > 0);

// Asks Claude what one cup of this food typically weighs, in grams.
export async function cupWeight(food) {
  const res = await fetch("/api/cup-weight", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: food.name, brand: food.brand, servingLabel: food.servingLabel }),
  });
  const data = await res.json().catch(() => null);
  if (data?.grams > 0) return data.grams;
  if (data?.error === "nokey") throw new Error("Cup sizes need the Anthropic API key in Vercel.");
  if (data?.error === "credit") throw new Error("Your Anthropic account is out of credit. Add some under Billing at console.anthropic.com.");
  throw new Error("Couldn't work out a cup of this food. Try grams or servings, or try again.");
}

// How many cups a batch you cooked makes, estimated from its ingredients
// ({ food, amount, unit } each). Returns { cups, grams, note }.
export async function batchYield(name, items) {
  const lines = items.map((it) => {
    const g = gramsPerUnit(it.food, it.unit);
    const amount = describeAmount(it.food, it.amount, it.unit);
    return `${it.food.name}: ${amount}${g && !/\(\d+ g\)/.test(amount) ? ` (${Math.round(g * Number(it.amount))} g)` : ""}`;
  });
  const res = await fetch("/api/batch-yield", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, items: lines }),
  });
  const data = await res.json().catch(() => null);
  if (data?.cups > 0) return data;
  if (data?.error === "nokey") throw new Error("Estimates need the Anthropic API key in Vercel.");
  if (data?.error === "credit") throw new Error("Your Anthropic account is out of credit. Add some under Billing at console.anthropic.com.");
  throw new Error("Couldn't estimate how much it makes. Try again, or put in your best guess.");
}

// Grams in one of a unit, or null if the food doesn't say.
export function gramsPerUnit(food, unit) {
  if (unit === "g") return 1;
  if (unit === "oz") return OZ;
  if (unit === "serving") return food.servingGrams || null;
  if (unit?.startsWith("p:")) return portionsFor(food).find((p) => p.label === unit.slice(2))?.grams || null;
  return null;
}

// The units to offer for a food, most useful first.
export function unitOptions(food) {
  // A saved meal measured in cups: cups, or the meal's own servings.
  if (food.cupServings) {
    const opts = [{ value: "p:cup", label: "cups" }];
    if (food.cupServings !== 1) opts.push({ value: "serving", label: "servings" });
    return opts;
  }
  const portions = portionsFor(food);
  const opts = portions.map((p) => ({
    value: `p:${p.label}`,
    label: `${p.label} (${p.estimated ? "about " : ""}${fmtNum(p.grams)} g)`,
  }));
  // Every food can be measured in cups: one without a cup size gets an
  // estimate the first time you pick it.
  if (canEstimateCup(food)) opts.push({ value: "p:cup", label: "cups", lookup: true });
  const servingIsPortion = food.servingGrams && portions.some((p) => Math.abs(p.grams - food.servingGrams) < 0.5);
  if (food.basis === "perServing" || (food.servingGrams && !servingIsPortion)) {
    const size = food.servingLabel || (food.servingGrams ? `${fmtNum(food.servingGrams)} g` : "");
    opts.push({ value: "serving", label: size ? `serving, ${size}` : "serving" });
  }
  if (food.basis === "per100g" || food.servingGrams) {
    opts.push({ value: "g", label: "grams" }, { value: "oz", label: "ounces" });
  }
  return opts;
}

// Same amount of food in another unit: 1 large egg -> 50 g.
export function convertAmount(food, amount, from, to) {
  if (food.cupServings && from !== to) {
    const v = to === "p:cup" ? Number(amount) / food.cupServings : Number(amount) * food.cupServings;
    return Math.round(v * 100) / 100;
  }
  const a = gramsPerUnit(food, from);
  const b = gramsPerUnit(food, to);
  if (!a || !b) return to === "g" ? 100 : 1;
  const v = (Number(amount) || 0) * (a / b);
  return to === "g" ? Math.round(v) : Math.round(v * 100) / 100;
}

const fmtNum = (v) => String(Math.round(v * 10) / 10);

// How many "basis units" the chosen amount is. A food's nutrients are stored
// either per 100 g or per serving.
function factorFor(food, amount, unit) {
  const n = Number(amount) || 0;
  // A saved meal measured in cups: nutrients are per serving.
  if (food.cupServings && unit === "p:cup") return n * food.cupServings;
  const per = unit === "serving" ? null : gramsPerUnit(food, unit);
  if (food.basis === "per100g") {
    if (per) return (n * per) / 100;
    return ((food.servingGrams || 100) * n) / 100;
  }
  // perServing: weights only work when the serving's weight is known.
  if (per && food.servingGrams) return (n * per) / food.servingGrams;
  return n;
}

export function totalsFor(food, amount, unit) {
  const f = factorFor(food, amount, unit);
  const round1 = (v) => (v == null ? null : Math.round(v * f * 10) / 10);
  return {
    calories: food.nutrients.kcal == null ? null : Math.round(food.nutrients.kcal * f),
    protein: round1(food.nutrients.protein),
    carbs: round1(food.nutrients.carbs),
    sugar: round1(food.nutrients.sugar),
    fat: round1(food.nutrients.fat),
    fiber: round1(food.nutrients.fiber),
    salt: round1(food.nutrients.salt),
  };
}

// Every nutrient a food can carry, by key (see lib/targets.js for units).
export const ALL_NUTRIENT_KEYS = [
  "kcal", "protein", "carbs", "sugar", "fat", "satFat", "fiber", "salt",
  "potassium", "calcium", "iron", "magnesium", "zinc", "phosphorus", "copper", "selenium", "iodine",
  "vitA", "thiamin", "riboflavin", "niacin", "b6", "folate", "b12", "vitC", "vitD",
];

// Every nutrient for an amount of a food. null means the food has no value
// for it (unknown), which is different from 0.
export function nutrientsFor(food, amount, unit) {
  const f = factorFor(food, amount, unit);
  const out = {};
  for (const k of ALL_NUTRIENT_KEYS) {
    const v = food.nutrients?.[k];
    out[k] = v == null || v === "" || isNaN(Number(v)) ? null : Number(v) * f;
  }
  return out;
}

// A day's totals for every nutrient: { key: { amount, known, unknown } }.
// amount is null when no entry has a value; known/unknown count entries.
export function dayNutrients(entries) {
  const out = Object.fromEntries(ALL_NUTRIENT_KEYS.map((k) => [k, { amount: null, known: 0, unknown: 0 }]));
  for (const e of entries) {
    const n = nutrientsFor(e.food, e.amount, e.unit);
    // A supplement only has what its label lists; the rest is none, not unknown.
    const supplement = e.food.source === "supplement";
    for (const k of ALL_NUTRIENT_KEYS) {
      if (n[k] == null && supplement) continue;
      if (n[k] == null) out[k].unknown++;
      else {
        out[k].known++;
        out[k].amount = (out[k].amount || 0) + n[k];
      }
    }
  }
  return out;
}

// Default amount when you pick a food: one of something you can count (a
// large egg, a slice), else a cup, else 1 serving, else 100 g. Packaged
// foods start at 1 serving as printed on the label.
const VOLUME = ["cup", "tbsp", "tsp", "fl oz"];
export function defaultAmount(food) {
  if (food.cupServings) return { amount: 1, unit: "p:cup" };
  const portions = food.source === "usda" ? portionsFor(food) : [];
  const count = portions.find((p) => !VOLUME.includes(p.label));
  const cup = portions.find((p) => p.label === "cup");
  const pick = count || cup;
  if (pick) return { amount: 1, unit: `p:${pick.label}` };
  if (food.basis === "perServing" || food.servingGrams) return { amount: 1, unit: "serving" };
  return { amount: 100, unit: "g" };
}

// "cup" -> "cups", "large egg" -> "large eggs"; tbsp and tsp stay the same.
function plural(label, amount) {
  if (Number(amount) === 1 || /^(tbsp|tsp|fl oz|oz)$/.test(label)) return label;
  if (/(ch|sh|s|x)$/.test(label)) return `${label}es`;
  if (/[^aeiou]y$/.test(label)) return `${label.slice(0, -1)}ies`;
  return `${label}s`;
}

// For USDA dishes, the name of one serving when it's a plain measure like
// "1 cup", so amounts read "1.5 cups" instead of "1.5 servings".
const MEASURES = ["cup", "piece", "slice", "tablespoon", "teaspoon", "sandwich", "bowl", "patty", "link", "egg"];
export function servingWord(food, amount = 2) {
  const m = food.source === "usda" && /^1 ([a-z]+)\b/i.exec(food.servingLabel || "");
  const word = m && MEASURES.includes(m[1].toLowerCase()) ? m[1].toLowerCase() : null;
  if (!word) return null;
  if (Number(amount) === 1) return word;
  return word === "patty" ? "patties" : word === "sandwich" ? "sandwiches" : `${word}s`;
}

export function describeAmount(food, amount, unit) {
  if (unit === "g") return `${amount} g`;
  if (unit === "oz") return `${amount} oz`;
  if (unit?.startsWith("p:")) {
    const label = unit.slice(2);
    const g = gramsPerUnit(food, unit);
    return `${amount} ${plural(label, amount)}${g ? ` (${Math.round(g * Number(amount))} g)` : ""}`;
  }
  const word = servingWord(food, amount);
  if (word) return `${amount} ${word} (${Math.round(food.servingGrams * Number(amount))} g)`;
  const s = Number(amount) === 1 ? "serving" : "servings";
  if (food.servingGrams) return `${amount} ${s} (${Math.round(food.servingGrams * Number(amount))} g)`;
  if (food.servingLabel) return `${amount} × ${food.servingLabel}`;
  return `${amount} ${s}`;
}

// ---- Open Food Facts (free public food database, no key) ----

const OFF = "https://world.openfoodfacts.org";
const FIELDS = "code,product_name,generic_name,brands,serving_size,serving_quantity,nutriments";

const num = (v) => (v === undefined || v === null || v === "" || isNaN(Number(v)) ? null : Number(v));

// Turns an Open Food Facts product into our food shape. Null if it has no
// calorie info.
export function fromOpenFoodFacts(p) {
  const n = p.nutriments || {};
  const pick = (suffix) => ({
    kcal: num(n[`energy-kcal${suffix}`]) ?? (num(n[`energy${suffix}`]) != null ? num(n[`energy${suffix}`]) / 4.184 : null),
    protein: num(n[`proteins${suffix}`]),
    carbs: num(n[`carbohydrates${suffix}`]),
    sugar: num(n[`sugars${suffix}`]),
    fat: num(n[`fat${suffix}`]),
    fiber: num(n[`fiber${suffix}`]),
    salt: num(n[`salt${suffix}`]) ?? (num(n[`sodium${suffix}`]) != null ? num(n[`sodium${suffix}`]) * 2.5 : null),
    satFat: num(n[`saturated-fat${suffix}`]),
    ...micros(n, suffix),
  });
  const per100 = pick("_100g");
  const perServing = pick("_serving");
  const servingGrams = num(p.serving_quantity);
  const name = (p.product_name || p.generic_name || "").trim() || "Unnamed product";
  const brand = (Array.isArray(p.brands) ? p.brands[0] || "" : (p.brands || "").split(",")[0]).trim() || null;
  const base = { name, brand, barcode: p.code || null, servingLabel: p.serving_size || null, source: "openfoodfacts" };

  if (per100.kcal != null) {
    return { ...base, basis: "per100g", servingGrams: servingGrams || null, nutrients: round(per100) };
  }
  if (perServing.kcal != null) {
    return { ...base, basis: "perServing", servingGrams: servingGrams || null, nutrients: round(perServing) };
  }
  return null;
}

// Open Food Facts names for vitamins and minerals, and how to turn its grams
// into our unit (mg x1000, µg x1,000,000).
const OFF_MICROS = [
  ["potassium", "potassium", 1e3],
  ["calcium", "calcium", 1e3],
  ["iron", "iron", 1e3],
  ["magnesium", "magnesium", 1e3],
  ["zinc", "zinc", 1e3],
  ["phosphorus", "phosphorus", 1e3],
  ["copper", "copper", 1e3],
  ["selenium", "selenium", 1e6],
  ["iodine", "iodine", 1e6],
  ["vitA", "vitamin-a", 1e6],
  ["thiamin", "vitamin-b1", 1e3],
  ["riboflavin", "vitamin-b2", 1e3],
  ["niacin", "vitamin-pp", 1e3],
  ["b6", "vitamin-b6", 1e3],
  ["folate", "vitamin-b9", 1e6],
  ["b12", "vitamin-b12", 1e6],
  ["vitC", "vitamin-c", 1e3],
  ["vitD", "vitamin-d", 1e6],
];

function micros(n, suffix) {
  const out = {};
  for (const [key, off, scale] of OFF_MICROS) {
    const v = num(n[`${off}${suffix}`]);
    if (v != null) out[key] = v * scale;
  }
  return out;
}

// Two decimals for small amounts (copper, B vitamins), one otherwise.
function round(nutrients) {
  const out = {};
  for (const [k, v] of Object.entries(nutrients)) {
    out[k] = v == null ? null : Math.abs(v) < 10 ? Math.round(v * 100) / 100 : Math.round(v * 10) / 10;
  }
  return out;
}

// Look up one barcode. Returns { food } or { notFound: true } or { noCalories, name }.
export async function lookupBarcode(code) {
  // 1. Open Food Facts (worldwide, free). 2. If it doesn't know the code or
  // has no calories for it, the USDA's branded foods (most US groceries).
  let off = { notFound: true };
  try {
    const res = await fetch(`${OFF}/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.status === 1 && data.product) {
        const food = fromOpenFoodFacts({ ...data.product, code });
        if (food) return { food };
        off = { noCalories: true, name: data.product.product_name || null };
      }
    } else if (res.status !== 404) off = { failed: true };
  } catch {
    off = { failed: true };
  }
  try {
    const res = await fetch(`/api/barcode-usda?code=${encodeURIComponent(code)}`, { signal: AbortSignal.timeout(12000) });
    const data = await res.json().catch(() => null);
    if (data?.food) return { food: data.food };
    if (data?.notFound) return off.failed ? { notFound: true } : off;
    if (data?.error === "busy") return { ...off, usdaBusy: true };
  } catch {}
  if (off.failed) throw new Error("The food databases didn't respond. Check your signal and scan again.");
  return off;
}

// Search by name in both databases at once: the USDA's everyday dishes and
// basic foods (app/api/usda-search), and Open Food Facts' packaged foods
// (app/api/food-search, since it blocks searches straight from a browser).
// Returns { dishes, packaged, trouble }. If one database fails, you still get
// the other; trouble says what went wrong.
export async function searchFoods(query) {
  const q = encodeURIComponent(query);
  const get = async (url, key) => {
    const res = await fetch(url);
    if (res.status === 503) throw new Error("busy");
    if (!res.ok) throw new Error("failed");
    return (await res.json())[key] || [];
  };
  const [usda, off] = await Promise.allSettled([
    get(`/api/usda-search?q=${q}`, "foods"),
    get(`/api/food-search?q=${q}`, "products"),
  ]);
  const dishes = usda.status === "fulfilled" ? usda.value : [];
  const packaged = off.status === "fulfilled" ? off.value.map(fromOpenFoodFacts).filter(Boolean) : [];
  const failed = [usda, off].filter((r) => r.status === "rejected");
  if (failed.length === 2) {
    throw new Error(
      failed.some((r) => r.reason?.message === "busy")
        ? "The food databases are busy. Wait a minute and search again, or scan the barcode."
        : "The food databases didn't respond. Try again."
    );
  }
  const trouble = failed.length
    ? usda.status === "rejected"
      ? "The dishes database didn't answer, so these are packaged foods only."
      : "The packaged foods database didn't answer, so these are dishes only."
    : "";
  return { dishes, packaged, trouble };
}

// Find a food's nutrition label on the web (app/api/food-lookup), for foods
// the free databases don't have. Returns { found, food }.
export async function lookupOnline(query) {
  const res = await fetch("/api/food-lookup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  const data = await res.json().catch(() => null);
  if (!data) {
    // Not the app's own answer: usually Vercel stopping a slow lookup.
    throw new Error(`Online lookup took too long or was cut off (${res.status}). Try again.`);
  }
  if (data.error === "nokey") throw new Error("Online lookup isn't set up yet. It needs an Anthropic API key in Vercel, then a redeploy.");
  if (data.error === "badkey") throw new Error("Anthropic didn't accept the API key in Vercel. Check it was pasted in full, then redeploy.");
  if (data.error === "credit") throw new Error("Your Anthropic account is out of credit. Add some under Billing at console.anthropic.com.");
  if (data.error === "busy") throw new Error("Online lookup is busy. Wait a minute and try again.");
  if (!res.ok) throw new Error(`Online lookup didn't work (${data.detail || res.status}). Try again, or add it yourself.`);
  return data;
}

// Photo of the label: Claude reads the numbers off your photos (up to 3,
// for example the label and the front of the pack). name and barcode help
// when the barcode was found without nutrition. Returns { found, food, note }.
export async function readLabelPhotos(files, { name, barcode } = {}) {
  return sendPhotos("/api/label-photo", files, { name, barcode }, "Label photos", "read the photo");
}

// Photo of your meal: Claude estimates each food on the plate and its weight.
// Returns { found, items: [{ food, grams }], note }.
export async function estimateMealPhotos(files, note = "") {
  return sendPhotos("/api/meal-photo", files || [], { note }, "Meal estimates", "estimate the meal");
}

async function sendPhotos(url, files, extra, feature, verb) {
  const images = await Promise.all([...files].slice(0, 3).map(shrinkPhoto));
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ images, ...extra }),
  });
  const data = await res.json().catch(() => null);
  if (!data) throw new Error(`That took too long or was cut off (${res.status}). Try again.`);
  if (data.error === "nokey") throw new Error(`${feature} aren't set up yet. They need an Anthropic API key in Vercel, then a redeploy.`);
  if (data.error === "badkey") throw new Error("Anthropic didn't accept the API key in Vercel. Check it was pasted in full, then redeploy.");
  if (data.error === "credit") throw new Error("Your Anthropic account is out of credit. Add some under Billing at console.anthropic.com.");
  if (data.error === "busy") throw new Error("Claude is busy. Wait a minute and try again.");
  if (!res.ok) throw new Error(`Couldn't ${verb} (${data.detail || res.status}). Try again, or add it yourself.`);
  return data;
}

// Phone photos are big. Shrink to 1,568 px on the long side (the most the
// model uses) as a JPEG, so the upload is quick and fits Vercel's limit.
function shrinkPhoto(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1568 / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That photo couldn't be opened. Try taking it again."));
    };
    img.src = url;
  });
}

// ---- Exercise burn ----

// Effort levels for exercise you add by hand, as METs (how hard the body
// works compared with sitting still). App workouts count as hard.
export const EFFORT = [
  { id: "easy", label: "Easy (walking, stretching)", met: 3.5 },
  { id: "moderate", label: "Moderate (steady cardio, weights)", met: 5 },
  { id: "hard", label: "Hard (intervals, running)", met: 8 },
];

// Walking pace for steps: speed in meters a second and effort in METs, the
// same three paces as omnicalculator.com/sports/steps-to-calories.
export const PACES = [
  { id: "slow", label: "Slow", speed: 0.9, met: 2.8 },
  { id: "average", label: "Average", speed: 1.34, met: 3.5 },
  { id: "fast", label: "Fast", speed: 1.79, met: 5.0 },
];

// Steps: step length is about height x 0.414, so steps become a distance, and
// the pace turns that into minutes. Without a height, assume 100 steps a
// minute.
export function stepsBurn(steps, weight_kg, height_cm, pace = "average") {
  if (!steps) return null;
  const p = PACES.find((x) => x.id === pace) || PACES[1];
  const minutes = height_cm ? (steps * (height_cm / 100) * 0.414) / p.speed / 60 : steps / 100;
  return estimateBurn(minutes, weight_kg, p.met);
}

// Rough EXTRA calories burned: (METs - 1) x 3.5 x kg / 200, per minute. The
// "- 1" leaves out what your body burns at rest, which your calorie target
// already counts, so adding exercise back doesn't count it twice. An estimate.
export function estimateBurn(minutes, weight_kg, met = 8) {
  if (!minutes || !weight_kg) return null;
  return Math.round(((met - 1) * 3.5 * weight_kg * minutes) / 200);
}
