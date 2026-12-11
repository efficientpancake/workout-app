"use client";

import { useState } from "react";
import { convertAmount, cupWeight, unitOptions } from "../../lib/nutrition";

// How much: a number and a unit (egg, cup, tbsp, serving, grams, ounces).
// Switching units keeps the same amount of food, so 1 egg becomes 50 g.
// Every food offers cups: if it has no cup size yet, picking cups asks for
// an estimate and hands the food back with it (onFoodChange).
export default function AmountPicker({ food, amount, unit, onChange, onFoodChange, compact = false }) {
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState("");
  const options = unitOptions(food).filter((o) => !o.lookup || onFoodChange);
  // An older entry can use a unit the food no longer lists; keep it working.
  if (!options.some((o) => o.value === unit)) options.unshift({ value: unit, label: unit === "serving" ? "serving" : unit.replace(/^p:/, "") });

  const switchUnit = async (next) => {
    if (next === unit) return;
    setError("");
    const option = options.find((o) => o.value === next);
    if (option?.lookup) {
      setLooking(true);
      try {
        const withCup = { ...food, cupGrams: await cupWeight(food) };
        onFoodChange(withCup);
        onChange(String(convertAmount(withCup, amount || 1, unit, next)), next);
      } catch (e) {
        setError(e.message);
      }
      setLooking(false);
      return;
    }
    onChange(String(convertAmount(food, amount || 1, unit, next)), next);
  };

  return (
    <>
      <div className={`amount-picker ${compact ? "compact" : ""}`}>
        <input
          inputMode="decimal"
          value={amount}
          onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ""), unit)}
          aria-label="Amount"
        />
        {options.length > 1 ? (
          <select value={unit} onChange={(e) => switchUnit(e.target.value)} aria-label="Unit" disabled={looking}>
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
      {looking && <p className="muted small">Working out how much a cup weighs...</p>}
      {error && <p className="error">{error}</p>}
    </>
  );
}
