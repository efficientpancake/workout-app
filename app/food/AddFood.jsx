"use client";

import { useState } from "react";
import { NUTRIENTS, describeAmount, nutrientsFor, totalsFor } from "../../lib/nutrition";
import AmountPicker from "./AmountPicker";

const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "the source";
  }
};

// Pick how much you ate, see the totals, add it.
export default function AddFood({ food: picked, initial, onAdd, onCancel, busy, addLabel = "Add", photo = null }) {
  // The food can gain a cup size while you choose (see AmountPicker).
  const [food, setFood] = useState(picked);
  const [amount, setAmount] = useState(String(initial.amount));
  const [unit, setUnit] = useState(initial.unit);
  const [name, setName] = useState(food.name === "Unnamed food" ? "" : food.name);
  const fromPhoto = food.source === "photo";
  const totals = totalsFor(food, amount, unit);
  // Saturated fat isn't one of the saved totals, so work it out for the screen.
  const satFat = nutrientsFor(food, amount, unit).satFat;
  const shown = { ...totals, satFat: satFat == null ? null : Math.round(satFat * 10) / 10 };
  const valid = Number(amount) > 0 && (!fromPhoto || name.trim());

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
      {food.source === "usda" && !food.barcode && (
        <p className="muted small">A typical recipe from the USDA. Your best guess at the amount is fine.</p>
      )}
      {food.source === "usda" && food.barcode && (
        <p className="muted small">From the USDA's database of packaged foods. Check the numbers against the label if you can.</p>
      )}

      <AmountPicker
        food={food}
        onFoodChange={setFood}
        amount={amount}
        unit={unit}
        onChange={(a, u) => {
          setAmount(a);
          setUnit(u);
        }}
      />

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
          onAdd({ amount: Number(amount), unit, totals, label: describeAmount(food, amount, unit), name: fromPhoto ? name.trim() : undefined, food })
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
