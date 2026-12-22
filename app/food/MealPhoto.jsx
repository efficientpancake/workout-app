"use client";

import { useEffect, useState } from "react";
import { batchYield, estimateMealPhotos, portionsFor, totalsFor } from "../../lib/nutrition";
import AmountPicker from "./AmountPicker";
import MealYield from "../plan/MealYield";
import { saveMeal } from "../../lib/db";

// Photo of your meal, or Describe it: Claude lists each food with an amount
// in everyday units (1 large egg, 1 cup), you fix anything that looks off,
// and add them all. With files it's a photo; without, you type it.
// onSaveMeal(meal), if given, offers to save the foods as a meal in Your
// meals: a pot of chili you made, so next time it's one tap.
export default function MealPhoto({ files = [], initialNote = "", onAdd, onCancel, onSaveMeal }) {
  const typing = !files.length;
  const [previews, setPreviews] = useState([]);
  const [note, setNote] = useState(initialNote);
  const [phase, setPhase] = useState("note"); // note | estimating | review
  const [items, setItems] = useState([]);
  const [hint, setHint] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false); // the Save to Your meals form is open
  const [mealName, setMealName] = useState("");
  const [makes, setMakes] = useState("");
  const [makesUnit, setMakesUnit] = useState("cups");

  useEffect(() => {
    const urls = [...files].slice(0, 3).map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);

  const estimate = async () => {
    if (typing && !note.trim()) return;
    setPhase("estimating");
    setError("");
    try {
      const r = await estimateMealPhotos(files, note);
      if (!r.found) {
        setError(typing ? "Couldn't tell what food that is. Try naming each food and how much." : "Couldn't spot any food in that photo. Try again with the whole plate in view.");
        setPhase("note");
        return;
      }
      setItems(
        r.items.map((it) => {
          const portion = portionsFor(it.food)[0];
          return portion && it.quantity
            ? { food: it.food, name: it.food.name, amount: String(it.quantity), unit: `p:${portion.label}`, on: true }
            : { food: it.food, name: it.food.name, amount: String(it.grams), unit: "g", on: true };
        })
      );
      setHint(r.note || "");
      setPhase("review");
    } catch (e) {
      setError(e.message);
      setPhase("note");
    }
  };

  const update = (i, patch) => setItems((list) => list.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  const foodOf = (it) => ({ ...it.food, name: it.name.trim() || it.food.name });
  const chosen = items.filter((it) => it.on && Number(it.amount) > 0);
  const sum = (key) => chosen.reduce((a, it) => a + (totalsFor(foodOf(it), it.amount, it.unit)[key] || 0), 0);

  const addAll = async () => {
    setBusy(true);
    setError("");
    try {
      await onAdd(chosen.map((it) => ({ food: foodOf(it), amount: Number(it.amount), unit: it.unit })));
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  const makesN = Number(makes);
  const saveAsMeal = async () => {
    setBusy(true);
    setError("");
    try {
      const meal = await saveMeal({
        name: mealName.trim(),
        servings: makesN,
        cups: makesUnit === "cups" ? makesN : null,
        items: chosen.map((it) => ({ food: foodOf(it), amount: Number(it.amount), unit: it.unit })),
      });
      await onSaveMeal(meal);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <div className="add-food meal-photo">
      <div className="run-head">
        <button className="link-btn plain-left" onClick={onCancel}>
          ‹ Cancel
        </button>
      </div>
      <h1 className="run-title">{typing ? "Describe what you ate" : "Photo of your meal"}</h1>

      {previews.length > 0 && (
        <div className="meal-previews">
          {previews.map((u) => (
            <img key={u} src={u} alt="Your meal" />
          ))}
        </div>
      )}

      {phase !== "review" && (
        <>
          <label className="field">
            <span>{typing ? "What did you eat, and how much?" : "Anything the photo can't show? (optional)"}</span>
            <textarea
              rows={typing ? 3 : 2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                typing
                  ? "e.g. one large poached egg, a cup of skim milk and a slice of whole wheat toast with butter"
                  : "e.g. cooked in olive oil, I ate about half"
              }
              disabled={phase === "estimating"}
              autoFocus={typing}
            />
          </label>
          {typing && onSaveMeal && (
            <p className="muted small">
              Cooked a big batch, like chili? List everything that went in the pot, then save it as a meal. Next time it's in Your meals.
            </p>
          )}
          <button className="btn go big" onClick={estimate} disabled={phase === "estimating" || (typing && !note.trim())}>
            {phase === "estimating" ? "Working it out. This takes about 20 seconds..." : "Estimate the calories"}
          </button>
        </>
      )}

      {phase === "review" && (
        <>
          <p className="muted small">
            {typing ? "These are typical values for each food, so they're estimates." : "These are estimates from the photo, so they can be off, mostly on portion size and hidden oil or sauce."}{" "}
            Fix the amounts or names, untick anything you didn't eat, then add.
          </p>
          {hint && <p className="muted small">{hint}</p>}

          <ul className="meal-items">
            {items.map((it, i) => {
              const t = totalsFor(foodOf(it), it.amount, it.unit);
              return (
                <li key={i} className={it.on ? "" : "off"}>
                  <label className="meal-check">
                    <input type="checkbox" checked={it.on} onChange={(e) => update(i, { on: e.target.checked })} />
                    <span className="sr-only">Include {it.name}</span>
                  </label>
                  <div className="meal-item-body">
                    <input className="meal-name" value={it.name} onChange={(e) => update(i, { name: e.target.value })} aria-label="Food name" />
                    <AmountPicker
                      compact
                      food={it.food}
                      amount={it.amount}
                      unit={it.unit}
                      onChange={(a, u) => update(i, { amount: a, unit: u })}
                      onFoodChange={(food) => update(i, { food })}
                    />
                    <div className="meal-item-nums">
                      <span className="meal-item-cal">{t.calories ?? "?"} cal</span>
                      <span className="muted small">{t.protein ?? "?"} g protein</span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="card">
            <p className="big-number">{Math.round(sum("calories"))} calories</p>
            <p className="muted">
              Protein {Math.round(sum("protein"))} g · Carbs {Math.round(sum("carbs"))} g · Fat {Math.round(sum("fat"))} g · Fiber{" "}
              {Math.round(sum("fiber"))} g
            </p>
          </div>

          {saving ? (
            <div className="card save-meal">
              <p className="list-title">Save to Your meals</p>
              <label className="field">
                <span>Name</span>
                <input value={mealName} onChange={(e) => setMealName(e.target.value)} placeholder="e.g. Turkey chili" autoFocus />
              </label>
              <MealYield
                label="How much did it make?"
                amount={makes}
                unit={makesUnit}
                onAmount={setMakes}
                onUnit={setMakesUnit}
                estimate={() =>
                  batchYield(
                    mealName.trim(),
                    chosen.map((it) => ({ food: foodOf(it), amount: Number(it.amount), unit: it.unit }))
                  )
                }
              />
              {makesN > 0 && (
                <p className="big-number">
                  {Math.round(sum("calories") / makesN)} calories a {makesUnit === "cups" ? "cup" : "serving"}
                </p>
              )}
              <button className="btn go big" onClick={saveAsMeal} disabled={busy || !mealName.trim() || !(makesN > 0) || !chosen.length}>
                {busy ? "Saving..." : "Save, then pick how much you ate"}
              </button>
              <button className="link-btn plain" onClick={() => setSaving(false)} disabled={busy}>
                Not now
              </button>
            </div>
          ) : (
            <>
              <button className="btn go big" onClick={addAll} disabled={busy || !chosen.length}>
                {busy ? "Adding..." : `Add ${chosen.length} ${chosen.length === 1 ? "food" : "foods"}`}
              </button>
              {onSaveMeal && (
                <button className="btn big" onClick={() => setSaving(true)} disabled={busy || !chosen.length}>
                  Save as a meal you made
                </button>
              )}
            </>
          )}
          <button className="link-btn plain" onClick={() => setPhase("note")} disabled={busy}>
            {typing ? "Change what I typed" : "Estimate again"}
          </button>
        </>
      )}

      {error && <p className="error">{error}</p>}
    </div>
  );
}
