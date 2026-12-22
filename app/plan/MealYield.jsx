"use client";

import { useState } from "react";

// How much a meal makes: a number of servings, or of cups for a pot of
// something you measure (chili, soup, oats). estimate(), if given, offers to
// work out the cups from the ingredients when you didn't measure.
export default function MealYield({ amount, unit, onAmount, onUnit, label = "Makes how much?", estimate = null }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const runEstimate = async () => {
    setBusy(true);
    setError("");
    setNote("");
    try {
      const r = await estimate();
      onUnit("cups");
      onAmount(String(r.cups));
      setNote(
        `Estimated from the ingredients: about ${r.cups} ${r.cups === 1 ? "cup" : "cups"}${r.grams ? ` (${r.grams.toLocaleString()} g)` : ""} cooked.${r.note ? ` ${r.note}` : ""} If you measure it later, change the number.`
      );
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };

  return (
    <div className="field">
      <span id="meal-yield-label">{label}</span>
      <div className="amount-picker">
        <input
          inputMode="decimal"
          value={amount}
          onChange={(e) => {
            onAmount(e.target.value.replace(/[^\d.]/g, ""));
            setNote("");
          }}
          aria-labelledby="meal-yield-label"
        />
        <select value={unit} onChange={(e) => onUnit(e.target.value)} aria-label="Servings or cups">
          <option value="servings">servings</option>
          <option value="cups">cups</option>
        </select>
      </div>
      {estimate && (
        <button type="button" className="btn big" onClick={runEstimate} disabled={busy}>
          {busy ? "Working it out. This takes about 15 seconds..." : "Don't know? Estimate it from the ingredients"}
        </button>
      )}
      {note && <span className="muted small">{note}</span>}
      {error && <span className="error">{error}</span>}
      {!note && unit === "cups" && (
        <span className="muted small">Measure the whole pot once it's cooked if you can. Then you can log it by the cup.</span>
      )}
    </div>
  );
}
