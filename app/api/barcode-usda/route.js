// Looks up a barcode in the USDA's branded foods (FoodData Central), which
// has most US packaged foods. Used when Open Food Facts doesn't know a
// barcode or has no calories for it. Goes through the app's server so the
// USDA key stays out of the browser. Protected by the sign-in lock.
const USDA_SEARCH = "https://api.nal.usda.gov/fdc/v1/foods/search";

const IDS = {
  kcal: [1008, 2047, 2048],
  protein: [1003],
  carbs: [1005],
  sugar: [2000, 1063],
  fat: [1004],
  satFat: [1258],
  fiber: [1079],
  sodiumMg: [1093],
};

// "KIND HEALTHY GRAINS" -> "Kind Healthy Grains"
const title = (s) => String(s || "").toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).trim();
const digits = (s) => String(s || "").replace(/\D/g, "").replace(/^0+/, "");

function toFood(f, code) {
  // Some foods list a nutrient twice; the first is per 100 g.
  const byId = new Map();
  for (const n of f.foodNutrients || []) if (!byId.has(n.nutrientId)) byId.set(n.nutrientId, n.value);
  const get = (ids) => {
    for (const id of ids) if (byId.has(id)) return byId.get(id);
    return null;
  };
  const kcal = get(IDS.kcal);
  if (kcal == null) return null;
  const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
  const sodium = get(IDS.sodiumMg);
  const grams = /^(g|grm)$/i.test(f.servingSizeUnit || "") && f.servingSize > 0 ? Math.round(f.servingSize * 10) / 10 : null;
  // "3/4 cup (20g) (age 1-3 years)" -> "3/4 cup"
  const household = String(f.householdServingFullText || "").replace(/\s*\(.*$/, "").trim();
  return {
    name: title(f.description) || "Unnamed food",
    brand: title(f.brandName || f.brandOwner) || null,
    barcode: code,
    usdaId: f.fdcId,
    // Branded foods list nutrients per 100 g.
    basis: "per100g",
    servingGrams: grams,
    servingLabel: grams ? (household ? `${household} (${grams} g)` : `${grams} g`) : null,
    source: "usda",
    nutrients: {
      kcal: Math.round(kcal),
      protein: r1(get(IDS.protein)),
      carbs: r1(get(IDS.carbs)),
      sugar: r1(get(IDS.sugar)),
      fat: r1(get(IDS.fat)),
      satFat: r1(get(IDS.satFat)),
      fiber: r1(get(IDS.fiber)),
      salt: sodium == null ? null : r1((sodium * 2.5) / 1000),
    },
  };
}

export async function GET(request) {
  const code = new URL(request.url).searchParams.get("code") || "";
  if (!/^\d{6,14}$/.test(code)) return Response.json({ error: "badcode" }, { status: 400 });
  try {
    const res = await fetch(`${USDA_SEARCH}?api_key=${encodeURIComponent(process.env.USDA_API_KEY || "DEMO_KEY")}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // The USDA matches barcodes only as stored (often 14 digits with leading
      // zeros), so ask for every length a scanned code could be stored as.
      body: JSON.stringify({
        query: [12, 13, 14]
          .map((n) => digits(code).padStart(n, "0"))
          .filter((c, i, all) => c.length <= 14 && all.indexOf(c) === i)
          .map((c) => `gtinUpc:${c}`)
          .join(" OR "),
        dataType: ["Branded"],
        pageSize: 10,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (res.status === 429) return Response.json({ error: "busy" }, { status: 503 });
    if (!res.ok) return Response.json({ error: "failed" }, { status: 502 });
    const foods = (await res.json()).foods || [];
    // Barcodes are stored with or without leading zeros (UPC vs EAN).
    const match = foods.find((f) => digits(f.gtinUpc) === digits(code));
    const food = match ? toFood(match, code) : null;
    return Response.json(food ? { food } : { notFound: true });
  } catch {
    return Response.json({ error: "failed" }, { status: 502 });
  }
}
