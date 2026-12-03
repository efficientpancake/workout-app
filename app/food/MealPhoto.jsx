"use client";

import { useEffect, useState } from "react";
import { estimateMealPhotos, totalsFor } from "../../lib/nutrition";

// Photo of your meal: add a note if you like, Claude estimates each food and
// its weight, then you fix anything that looks off and add them all.
export default function MealPhoto({ files, onAdd, onCancel }) {
  const [previews, setPreviews] = useState([]);
  const [note, setNote] = useState("");
  const [phase, setPhase] = useState("note"); // note | estimating | review
  const [items, setItems] = useState([]);
  const [hint, setHint] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const urls = [...files].slice(0, 3).map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);

  const estimate = async () => {
    setPhase("estimating");
    setError("");
    try {
      const r = await estimateMealPhotos(files, note);
      if (!r.found) {
        setError("Couldn't spot any food in that photo. Try again with the whole plate in view.");
        setPhase("note");
        return;
      }
      setItems(r.items.map((it) => ({ ...it, name: it.food.name, grams: String(it.grams), on: true })));
      setHint(r.note || "");
      setPhase("review");
    } catch (e) {
      setError(e.message);
      setPhase("note");
    }
  };

  const update = (i, patch) => setItems((list) => list.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  const foodOf = (it) => ({ ...it.food, name: it.name.trim() || it.food.name });
  const chosen = items.filter((it) => it.on && Number(it.grams) > 0);
  const sum = (key) => chosen.reduce((a, it) => a + (totalsFor(foodOf(it), it.grams, "g")[key] || 0), 0);

  const addAll = async () => {
    setBusy(true);
    setError("");
    try {
      await onAdd(chosen.map((it) => ({ food: foodOf(it), amount: Number(it.grams), unit: "g" })));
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
      <h1 className="run-title">Photo of your meal</h1>

      <div className="meal-previews">
        {previews.map((u) => (
          <img key={u} src={u} alt="Your meal" />
        ))}
      </div>

      {phase !== "review" && (
        <>
          <label className="field">
            <span>Anything the photo can't show? (optional)</span>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. cooked in olive oil, I ate about half"
              disabled={phase === "estimating"}
            />
          </label>
          <button className="btn go big" onClick={estimate} disabled={phase === "estimating"}>
            {phase === "estimating" ? "Estimating. This takes about 20 seconds..." : "Estimate the calories"}
          </button>
        </>
      )}

      {phase === "review" && (
        <>
          <p className="muted small">
            These are estimates from the photo, so they can be off, mostly on portion size and hidden oil or sauce. Fix the grams or
            names, untick anything you didn't eat, then add.
          </p>
          {hint && <p className="muted small">{hint}</p>}

          <ul className="meal-items">
            {items.map((it, i) => {
              const t = totalsFor(foodOf(it), it.grams, "g");
              return (
                <li key={i} className={it.on ? "" : "off"}>
                  <label className="meal-check">
                    <input type="checkbox" checked={it.on} onChange={(e) => update(i, { on: e.target.checked })} />
                    <span className="sr-only">Include {it.name}</span>
                  </label>
                  <div className="meal-item-body">
                    <input className="meal-name" value={it.name} onChange={(e) => update(i, { name: e.target.value })} aria-label="Food name" />
                    <div className="meal-item-nums">
                      <input
                        inputMode="numeric"
                        value={it.grams}
                        onChange={(e) => update(i, { grams: e.target.value.replace(/[^\d.]/g, "") })}
                        aria-label={`Grams of ${it.name}`}
                      />
                      <span className="muted">g</span>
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

          <button className="btn go big" onClick={addAll} disabled={busy || !chosen.length}>
            {busy ? "Adding..." : `Add ${chosen.length} ${chosen.length === 1 ? "food" : "foods"}`}
          </button>
          <button className="link-btn plain" onClick={() => setPhase("note")} disabled={busy}>
            Estimate again
          </button>
        </>
      )}

      {error && <p className="error">{error}</p>}
    </div>
  );
}
