"use client";

import { useState } from "react";
import { NUTRIENTS, describeAmount, nutrientsFor, servingWord, totalsFor } from "../../lib/nutrition";

const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "the source";
  }
};

// Pick how much you ate, see the totals, add it.
export default function AddFood({ food, initial, onAdd, onCancel, busy, addLabel = "Add", photo = null }) {
  const [amount, setAmount] = useState(String(initial.amount));
  const [unit, setUnit] = useState(initial.unit);
  const [name, setName] = useState(food.name === "Unnamed food" ? "" : food.name);
  const fromPhoto = food.source === "photo";
  const canUseGrams = food.basis === "per100g";
  const totals = totalsFor(food, amount, unit);
  // Saturated fat isn't one of the saved totals, so work it out for the screen.
  const satFat = nutrientsFor(food, amount, unit).satFat;
  const shown = { ...totals, satFat: satFat == null ? null : Math.round(satFat * 10) / 10 };
  const valid = Number(amount) > 0 && (!fromPhoto || name.trim());
  // "Cups" instead of "Servings" when one serving is 1 cup.
  const word = servingWord(food);
  const servingsLabel = word ? word[0].toUpperCase() + word.slice(1) : "Servings";

  const switchUnit = (u) => {
    if (u === unit) return;
    setUnit(u);
    if (u === "g") setAmount(String(food.servingGrams ? Math.round(food.servingGrams * (Number(amount) || 1)) : 100));
    else setAmount("1");
  };

  return (
    <div className="add-food">
      {fromPhoto ? (
        <>
          <label className="field">
            <span>Food name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Protein bar" />
          </label>
          <p className="muted small">Read from your photo. Check the numbers against the label before you add it.</p>
        </>
      ) : (
        <h2 className="food-name">{food.name}</h2>
      )}
      {food.brand && <p className="muted">{food.brand}</p>}
      {food.servingLabel && !word && <p className="muted small">Serving: {food.servingLabel}</p>}
      {food.source === "web" && (
        <p className="muted small">
          Found online
          {food.sourceUrl && (
            <>
              {" at "}
              <a href={food.sourceUrl} target="_blank" rel="noreferrer">
                {hostOf(food.sourceUrl)}
              </a>
            </>
          )}
          . Check it against the bag if you have it.
        </p>
      )}
      {food.source === "usda" && (
        <p className="muted small">A typical recipe from the USDA. Your best guess at the amount is fine.</p>
      )}

      <div className="amount-row">
        <input
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
          aria-label="Amount"
        />
        {canUseGrams ? (
          <div className="seg">
            <button
              type="button"
              className={unit === "serving" ? "on" : ""}
              onClick={() => switchUnit("serving")}
              disabled={!food.servingGrams}
            >
              {servingsLabel}
            </button>
            <button type="button" className={unit === "g" ? "on" : ""} onClick={() => switchUnit("g")}>
              Grams
            </button>
          </div>
        ) : (
          <span className="muted">servings</span>
        )}
      </div>

      <div className="card">
        <p className="big-number">{totals.calories ?? "?"} calories</p>
        <div className="nutrient-grid">
          {NUTRIENTS.map((n) => (
            <div key={n.key}>
              <span className="muted">{n.label}</span>
              <span>{shown[n.key] == null ? "–" : `${shown[n.key]} ${n.unit}`}</span>
            </div>
          ))}
        </div>
      </div>

      {photo}

      <button
        className="btn go big"
        disabled={!valid || busy}
        onClick={() =>
          onAdd({ amount: Number(amount), unit, totals, label: describeAmount(food, amount, unit), name: fromPhoto ? name.trim() : undefined })
        }
      >
        {busy ? "Adding..." : addLabel}
      </button>
      <button type="button" className="link-btn plain" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}
