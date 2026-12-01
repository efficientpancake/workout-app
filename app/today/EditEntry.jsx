"use client";

import { useState } from "react";
import { NUTRIENTS, nutrientsFor, servingWord, totalsFor } from "../../lib/nutrition";
import { localDate } from "../../lib/db";
import PhotoLabel from "../food/PhotoLabel";

const labelValues = (nutrients) => {
  const out = {};
  for (const k of ["kcal", ...NUTRIENTS.map((n) => n.key)]) {
    const v = nutrients?.[k];
    out[k] = v == null ? "" : String(v);
  }
  return out;
};

// Fix a logged food: how much, which day, its name, or the label numbers.
export default function EditEntry({ entry, onSave, onRemove, onCancel }) {
  // The food as logged, or as read from a new photo of its label.
  const [original, setOriginal] = useState(entry.food);
  const [name, setName] = useState(original.name);
  const [day, setDay] = useState(entry.eaten_on);
  const [amount, setAmount] = useState(String(entry.amount));
  const [unit, setUnit] = useState(entry.unit);
  const [fixLabel, setFixLabel] = useState(false);
  const [label, setLabel] = useState(() => labelValues(entry.food.nutrients));
  const [photoNote, setPhotoNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const setNum = (setter) => (e) => setter(e.target.value.replace(/[^\d.]/g, ""));
  const canUseGrams = original.basis === "per100g";
  const word = servingWord(original);
  const servingsLabel = word ? word[0].toUpperCase() + word.slice(1) : "Servings";
  const labelBasis = canUseGrams ? "per 100 g" : "per serving";

  // The food with any label fixes applied. Blank means unknown, not zero.
  const nutrients = { ...original.nutrients };
  for (const [k, v] of Object.entries(label)) nutrients[k] = v === "" ? null : Number(v);
  const food = { ...original, name: name.trim() || original.name, nutrients };
  const totals = totalsFor(food, amount, unit);
  const satFat = nutrientsFor(food, amount, unit).satFat;
  const shown = { ...totals, satFat: satFat == null ? null : Math.round(satFat * 10) / 10 };
  const valid = Number(amount) > 0 && day && name.trim();

  const switchUnit = (u) => {
    if (u === unit) return;
    setUnit(u);
    if (u === "g") setAmount(String(original.servingGrams ? Math.round(original.servingGrams * (Number(amount) || 1)) : 100));
    else setAmount("1");
  };

  // New numbers from a photo. If the label counts differently (per 100 g vs
  // per serving), the amount resets to 1 serving so it can't be misread.
  const fromPhoto = (p) => {
    const next = { ...original, basis: p.basis, servingGrams: p.servingGrams, servingLabel: p.servingLabel, nutrients: p.nutrients, source: "photo" };
    if (p.basis !== original.basis || (unit === "g" && p.basis !== "per100g")) {
      setUnit("serving");
      setAmount("1");
    }
    setOriginal(next);
    setLabel(labelValues(p.nutrients));
    setFixLabel(true);
    setPhotoNote("Numbers updated from your photo. Check them against the label, then save.");
  };

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await onSave({ food, amount: Number(amount), unit, eaten_on: day, ...totals });
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <div className="add-food edit-entry">
      <h2 className="food-name">Edit {original.name}</h2>

      <label className="field">
        <span>Food</span>
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>

      <label className="field">
        <span>Day</span>
        <input type="date" value={day} max={localDate()} onChange={(e) => setDay(e.target.value)} />
      </label>

      <div className="field">
        <span>How much</span>
        <div className="amount-row">
          <input inputMode="decimal" value={amount} onChange={setNum(setAmount)} aria-label="Amount" />
          {canUseGrams ? (
            <div className="seg">
              <button
                type="button"
                className={unit === "serving" ? "on" : ""}
                onClick={() => switchUnit("serving")}
                disabled={!original.servingGrams}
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

      {fixLabel ? (
        <div className="card label-fix">
          <h3>Label numbers, {labelBasis}</h3>
          <p className="muted small">Leave a box empty if the label doesn't say.</p>
          <div className="nutrient-inputs">
            <label className="field">
              <span>Calories</span>
              <input inputMode="decimal" value={label.kcal} onChange={(e) => setLabel((s) => ({ ...s, kcal: e.target.value.replace(/[^\d.]/g, "") }))} />
            </label>
            {NUTRIENTS.map((n) => (
              <label className="field" key={n.key}>
                <span>
                  {n.label} ({n.unit})
                </span>
                <input
                  inputMode="decimal"
                  value={label[n.key]}
                  onChange={(e) => setLabel((s) => ({ ...s, [n.key]: e.target.value.replace(/[^\d.]/g, "") }))}
                />
              </label>
            ))}
          </div>
        </div>
      ) : (
        <button type="button" className="link-btn plain-left" onClick={() => setFixLabel(true)}>
          Fix the calories or nutrients
        </button>
      )}

      <PhotoLabel label="Fill in the numbers from a photo of the label" className="btn big photo-btn" hint={name} onFood={fromPhoto} />
      {photoNote && <p className="muted small">{photoNote}</p>}

      <button className="btn go big" disabled={!valid || busy} onClick={save}>
        {busy ? "Saving..." : "Save changes"}
      </button>
      {error && <p className="error">{error}</p>}
      <div className="next-actions edit-actions">
        <button type="button" className="link-btn plain-left" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="remove" onClick={onRemove}>
          Remove
        </button>
      </div>
    </div>
  );
}
