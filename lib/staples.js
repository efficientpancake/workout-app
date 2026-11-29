// Everyday foods the coach can suggest even if you've never logged them.
// Numbers are per 100 g from the USDA's FoodData Central (Survey foods),
// with one usual portion as a serving. The USDA id is kept so any number
// can be checked at fdc.nal.usda.gov.
const usda = (usdaId, name, servingLabel, servingGrams, n) => ({
  food: {
    name,
    brand: null,
    barcode: null,
    usdaId,
    basis: "per100g",
    servingGrams,
    servingLabel,
    source: "usda",
    nutrients: {
      kcal: n.kcal,
      protein: n.protein,
      carbs: n.carbs,
      sugar: n.sugar,
      fat: n.fat,
      fiber: n.fiber,
      salt: Math.round(((n.sodiumMg * 2.5) / 1000) * 10) / 10,
    },
  },
  amount: 1,
  unit: "serving",
});

export const PROTEIN_STAPLES = [
  usda(2705424, "Greek yogurt, fat-free, plain", "1 pot (170 g)", 170, { kcal: 59, protein: 10.3, carbs: 3.6, sugar: 3.3, fat: 0.4, fiber: 0, sodiumMg: 36 }),
  usda(2707170, "Egg whites, cooked", "3 egg whites (99 g)", 99, { kcal: 52, protein: 10.7, carbs: 2.4, sugar: 0.7, fat: 0, fiber: 0, sodiumMg: 281 }),
  usda(2706363, "Shrimp, steamed or boiled", "3 oz (85 g)", 85, { kcal: 90, protein: 17.2, carbs: 1.2, sugar: 0, fat: 1.3, fiber: 0, sodiumMg: 248 }),
  usda(2705756, "Cottage cheese, low fat", "Half a cup (113 g)", 113, { kcal: 82, protein: 11, carbs: 4.3, sugar: 4.1, fat: 2.3, fiber: 0, sodiumMg: 321 }),
  usda(2706109, "Turkey breast, roasted, no skin", "1 large slice (85 g)", 85, { kcal: 139, protein: 28.8, carbs: 0, sugar: 0, fat: 2.1, fiber: 0, sodiumMg: 467 }),
  usda(2705956, "Chicken breast, roasted, no skin", "1 small breast (105 g)", 105, { kcal: 161, protein: 30.2, carbs: 0, sugar: 0, fat: 3.5, fiber: 0, sodiumMg: 360 }),
];

export const FIBER_STAPLES = [];
