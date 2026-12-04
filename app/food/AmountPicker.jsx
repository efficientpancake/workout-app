"use client";

import { convertAmount, unitOptions } from "../../lib/nutrition";

// How much: a number and a unit (egg, cup, tbsp, serving, grams, ounces).
// Switching units keeps the same amount of food, so 1 egg becomes 50 g.
export default function AmountPicker({ food, amount, unit, onChange, compact = false }) {
  const options = unitOptions(food);
  // An older entry can use a unit the food no longer lists; keep it working.
  if (!options.some((o) => o.value === unit)) options.unshift({ value: unit, label: unit === "serving" ? "serving" : unit.replace(/^p:/, "") });

  const switchUnit = (next) => {
    if (next === unit) return;
    onChange(String(convertAmount(food, amount || 1, unit, next)), next);
  };

  return (
    <div className={`amount-picker ${compact ? "compact" : ""}`}>
      <input
        inputMode="decimal"
        value={amount}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ""), unit)}
        aria-label="Amount"
      />
      {options.length > 1 ? (
        <select value={unit} onChange={(e) => switchUnit(e.target.value)} aria-label="Unit">
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : (
        <span className="muted">{options[0]?.label || "servings"}</span>
      )}
    </div>
  );
}
