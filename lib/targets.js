// Every daily nutrient target in one place, so they're easy to update.
// UK government dietary recommendations for adult women. Each target is a
// minimum (aim to reach) or a maximum (stay under), and names its source.
//
// Foods store nutrients under the same keys (food.nutrients[key]), in the
// unit given here, per 100 g or per serving.

export const SOURCES = {
  phe: {
    name: 'Public Health England, "Government Dietary Recommendations" (2016)',
    url: "https://assets.publishing.service.gov.uk/government/uploads/system/uploads/attachment_data/file/618167/government_dietary_recommendations.pdf",
  },
  bnf: {
    name: 'British Nutrition Foundation, "Nutrition recommendations for women"',
    url: "https://www.nutrition.org.uk/life-stages/women/nutrition-recommendations-for-women/",
  },
  sacnD: {
    name: 'SACN, "Vitamin D and health" (2016)',
    url: "https://www.gov.uk/government/publications/sacn-vitamin-d-and-health-report",
  },
  sacnCarbs: {
    name: 'SACN, "Carbohydrates and Health" (2015)',
    url: "https://www.gov.uk/government/publications/sacn-carbohydrates-and-health-report",
  },
};

// The UK reference day the percentage targets are based on.
export const REFERENCE_KCAL = 2000;
export const OFFICIAL_PROTEIN_G = 45;
export const DEFAULT_PROTEIN_PER_KG = 1.2;

// Targets given as a share of energy (carbs, fat, saturated fat, free
// sugars) scale with your own calorie target. Set to false to use the fixed
// 2,000-calorie numbers instead.
export const SCALE_WITH_CALORIES = true;

const pctOfEnergy = (pct, kcalPerGram) => (kcal) => Math.round(((kcal * pct) / 100 / kcalPerGram) * 10) / 10;

// group: where it's listed. kind: "min" | "max". value(ctx) gives the
// number; ctx is { kcal, age, weightKg, proteinPerKg }. basis explains it in
// plain words. note is shown on the info screen.
export const TARGETS = [
  // Macronutrients
  {
    key: "protein",
    label: "Protein",
    unit: "g",
    group: "Macros",
    kind: "min",
    value: ({ weightKg, proteinPerKg }) =>
      proteinPerKg && weightKg ? Math.round(weightKg * proteinPerKg) : OFFICIAL_PROTEIN_G,
    basis: ({ weightKg, proteinPerKg }) =>
      proteinPerKg && weightKg
        ? `Your personal goal: ${proteinPerKg} g per kg of body weight. The official minimum is ${OFFICIAL_PROTEIN_G} g (about 0.75 g per kg).`
        : `Official minimum (RNI), about 0.75 g per kg of body weight.`,
    source: "phe",
  },
  {
    key: "fiber",
    label: "Fiber",
    unit: "g",
    group: "Macros",
    kind: "min",
    value: () => 30,
    basis: () => "At least 30 g a day for adults.",
    source: "sacnCarbs",
  },
  {
    key: "carbs",
    label: "Carbs",
    unit: "g",
    group: "Macros",
    kind: "min",
    pctEnergy: 50,
    value: ({ kcal }) => pctOfEnergy(50, 3.75)(kcal),
    basis: () => "At least 50% of your calories. 267 g on a 2,000-calorie day.",
    source: "phe",
  },

  // Limits
  {
    key: "fat",
    label: "Fat",
    unit: "g",
    group: "Limits",
    kind: "max",
    pctEnergy: 35,
    value: ({ kcal }) => pctOfEnergy(35, 9)(kcal),
    basis: () => "No more than 35% of your calories. 78 g on a 2,000-calorie day.",
    source: "phe",
  },
  {
    key: "satFat",
    label: "Saturated fat",
    unit: "g",
    group: "Limits",
    kind: "max",
    pctEnergy: 11,
    value: ({ kcal }) => pctOfEnergy(11, 9)(kcal),
    basis: () => "No more than 11% of your calories. 24 g on a 2,000-calorie day.",
    info: "UK food labels compare saturated fat to a 20 g reference intake, so a label's percentage won't match this target. The 20 g is a simplified figure for labels; this target is the dietary recommendation (11% of calories).",
    source: "phe",
  },
  {
    key: "sugar",
    label: "Sugar",
    unit: "g",
    group: "Limits",
    kind: "max",
    pctEnergy: 5,
    // Labels only give total sugars, so this can't be checked exactly.
    soft: true,
    value: ({ kcal }) => pctOfEnergy(5, 3.75)(kcal),
    basis: () => "Free sugars no more than 5% of your calories. 27 g on a 2,000-calorie day.",
    info: "The UK limit is for free sugars: added sugar, honey, syrups and fruit juice. Food labels only give total sugars, which also count the natural sugar in whole fruit and milk. So the app shows total sugars, which reads higher than your free sugars, and doesn't mark it red.",
    source: "sacnCarbs",
  },
  {
    key: "salt",
    label: "Salt",
    unit: "g",
    group: "Limits",
    kind: "max",
    value: () => 6,
    basis: () => "No more than 6 g of salt (2.4 g of sodium). Sodium is converted: salt = sodium x 2.5.",
    source: "phe",
  },

  // Minerals
  { key: "potassium", label: "Potassium", unit: "mg", group: "Minerals", kind: "min", value: () => 3500, source: "phe" },
  { key: "calcium", label: "Calcium", unit: "mg", group: "Minerals", kind: "min", value: () => 700, source: "phe" },
  {
    key: "iron",
    label: "Iron",
    unit: "mg",
    group: "Minerals",
    kind: "min",
    value: ({ age }) => (age != null && age >= 50 ? 8.7 : 14.8),
    basis: () => "14.8 mg for women aged 19 to 50; 8.7 mg from 50. Updates on its own from your date of birth.",
    source: "phe",
  },
  { key: "magnesium", label: "Magnesium", unit: "mg", group: "Minerals", kind: "min", value: () => 270, source: "phe" },
  { key: "zinc", label: "Zinc", unit: "mg", group: "Minerals", kind: "min", value: () => 7, source: "phe" },
  { key: "phosphorus", label: "Phosphorus", unit: "mg", group: "Minerals", kind: "min", value: () => 550, source: "phe" },
  { key: "copper", label: "Copper", unit: "mg", group: "Minerals", kind: "min", value: () => 1.2, source: "phe" },
  { key: "selenium", label: "Selenium", unit: "µg", group: "Minerals", kind: "min", value: () => 60, source: "phe" },
  { key: "iodine", label: "Iodine", unit: "µg", group: "Minerals", kind: "min", value: () => 140, source: "phe" },

  // Vitamins
  { key: "vitA", label: "Vitamin A", unit: "µg", group: "Vitamins", kind: "min", value: () => 600, source: "phe" },
  { key: "thiamin", label: "Thiamin (B1)", unit: "mg", group: "Vitamins", kind: "min", value: () => 0.8, source: "phe" },
  { key: "riboflavin", label: "Riboflavin (B2)", unit: "mg", group: "Vitamins", kind: "min", value: () => 1.1, source: "phe" },
  { key: "niacin", label: "Niacin (B3)", unit: "mg", group: "Vitamins", kind: "min", value: () => 13.2, source: "phe" },
  { key: "b6", label: "Vitamin B6", unit: "mg", group: "Vitamins", kind: "min", value: () => 1.2, source: "phe" },
  { key: "folate", label: "Folate", unit: "µg", group: "Vitamins", kind: "min", value: () => 200, source: "phe" },
  { key: "b12", label: "Vitamin B12", unit: "µg", group: "Vitamins", kind: "min", value: () => 1.5, source: "phe" },
  { key: "vitC", label: "Vitamin C", unit: "mg", group: "Vitamins", kind: "min", value: () => 40, source: "phe" },
  {
    key: "vitD",
    label: "Vitamin D",
    unit: "µg",
    group: "Vitamins",
    kind: "min",
    value: () => 10,
    basis: () => "10 µg a day for everyone aged 4 and over.",
    info: "Vitamin D is hard to get from food alone. UK guidance advises a 10 µg supplement every day, especially from October to March.",
    source: "sacnD",
  },
];

export const GROUPS = ["Limits", "Macros", "Minerals", "Vitamins"];

export const ENERGY = {
  key: "kcal",
  label: "Calories",
  basis: `The UK reference is ${REFERENCE_KCAL.toLocaleString()} calories a day for women. Your own target (set on Your goals) replaces it.`,
  source: "phe",
};

export const DISCLAIMER =
  "These are UK population reference values (RNIs), set to cover the needs of 97.5% of people. They aren't personalized medical advice.";

// Age today from a date of birth, or from a saved age moved forward by the
// time since it was saved.
export function ageOf(profile, now = new Date()) {
  if (profile?.birth_date) {
    const b = new Date(`${profile.birth_date}T12:00:00`);
    let age = now.getFullYear() - b.getFullYear();
    if (now.getMonth() < b.getMonth() || (now.getMonth() === b.getMonth() && now.getDate() < b.getDate())) age--;
    return age;
  }
  if (profile?.age == null) return null;
  const saved = profile.updated_at ? new Date(profile.updated_at) : now;
  return profile.age + Math.floor((now - saved) / (365.25 * 24 * 3600 * 1000));
}

// The numbers behind the targets for one person.
export function targetContext(profile) {
  return {
    kcal: SCALE_WITH_CALORIES ? profile?.calorie_target || REFERENCE_KCAL : REFERENCE_KCAL,
    age: ageOf(profile),
    weightKg: profile?.weight_kg ?? null,
    proteinPerKg: profile?.protein_per_kg ?? null,
  };
}

// Every target resolved for one person: [{ ...target, target: number }].
export function targetsFor(profile) {
  const ctx = targetContext(profile);
  return TARGETS.map((t) => ({ ...t, target: t.value(ctx), basisText: t.basis ? t.basis(ctx) : null }));
}

// One target's number, by key.
export const targetValue = (profile, key) => targetsFor(profile).find((t) => t.key === key)?.target ?? null;

// "below" | "met" | "over" | "unknown"
export function statusOf(t, amount) {
  if (amount == null) return "unknown";
  if (t.kind === "min") return amount >= t.target ? "met" : "below";
  if (amount > t.target) return t.soft ? "soft-over" : "over";
  return "met";
}
