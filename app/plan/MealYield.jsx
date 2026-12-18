"use client";

// How much a meal makes: a number of servings, or of cups for a pot of
// something you measure (chili, soup, oats).
export default function MealYield({ amount, unit, onAmount, onUnit, label = "Makes how much?" }) {
  return (
    <div className="field">
      <span id="meal-yield-label">{label}</span>
      <div className="amount-picker">
        <input
          inputMode="decimal"
          value={amount}
          onChange={(e) => onAmount(e.target.value.replace(/[^\d.]/g, ""))}
          aria-labelledby="meal-yield-label"
        />
        <select value={unit} onChange={(e) => onUnit(e.target.value)} aria-label="Servings or cups">
          <option value="servings">servings</option>
          <option value="cups">cups</option>
        </select>
      </div>
      {unit === "cups" && (
        <span className="muted small">Measure the whole pot once it's cooked. Then you can log it by the cup.</span>
      )}
    </div>
  );
}
