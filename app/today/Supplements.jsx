"use client";

import { useState } from "react";
import { TARGETS } from "../../lib/targets";

// Supplements, kept apart from food but counted in the day's totals. Each is
// saved as a food entry marked source "supplement", one serving per dose.
export const VITAMIN_D = supplementFood("Vitamin D", { vitD: 10 });

export function supplementFood(name, nutrients) {
  return {
    name,
    brand: null,
    barcode: null,
    basis: "perServing",
    servingGrams: null,
    servingLabel: null,
    source: "supplement",
    nutrients,
  };
}

// The usual supplement nutrients first; the rest behind "More".
const COMMON = ["vitD", "b12", "iron", "calcium", "folate", "magnesium", "zinc", "iodine", "vitC"];
const byKey = Object.fromEntries(TARGETS.map((t) => [t.key, t]));
const MACROS = [
  { key: "kcal", label: "Calories", unit: "cal" },
  { key: "protein", label: "Protein", unit: "g" },
  { key: "carbs", label: "Carbs", unit: "g" },
  { key: "fat", label: "Fat", unit: "g" },
];

export function describeDose(food) {
  const n = food.nutrients || {};
  const parts = [];
  for (const m of MACROS) if (n[m.key]) parts.push(`${n[m.key]} ${m.unit}${m.key === "kcal" ? "" : ` ${m.label.toLowerCase()}`}`);
  for (const t of TARGETS) if (!MACROS.some((m) => m.key === t.key) && n[t.key]) parts.push(`${t.label} ${n[t.key]} ${t.unit}`);
  return parts.join(", ");
}

export default function Supplements({ items, recent, isToday, onAdd, onRemove }) {
  const [mode, setMode] = useState(null); // null | "form"
  const [name, setName] = useState("");
  const [values, setValues] = useState({});
  const [more, setMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setValues((s) => ({ ...s, [k]: v.replace(/[^\d.]/g, "") }));

  const start = (preset) => {
    setName(preset);
    setValues({});
    setMore(false);
    setMode("form");
  };

  const add = async (food) => {
    setSaving(true);
    try {
      await onAdd(food);
      setMode(null);
    } finally {
      setSaving(false);
    }
  };

  const submit = (e) => {
    e.preventDefault();
    const nutrients = {};
    for (const [k, v] of Object.entries(values)) if (v !== "" && !isNaN(Number(v))) nutrients[k] = Number(v);
    if (!name.trim() || !Object.keys(nutrients).length) return;
    add(supplementFood(name.trim(), nutrients));
  };

  const field = (key, label, unit) => (
    <label className="field" key={key}>
      <span>
        {label} ({unit})
      </span>
      <input inputMode="decimal" value={values[key] ?? ""} onChange={(e) => set(key, e.target.value)} />
    </label>
  );

  const recentOther = recent.filter((r) => !items.some((i) => i.food.name === r.food.name));
  const hasValues = Object.values(values).some((v) => v !== "");

  return (
    <section className="card supplements">
      <div className="exercise-head">
        <h2>Supplements</h2>
        {mode === null && (
          <button className="link-btn plain-left" onClick={() => start("")}>
            Add supplement
          </button>
        )}
      </div>

      {items.length > 0 ? (
        <ul className="entry-list">
          {items.map((e) => (
            <li key={e.id}>
              <div>
                <span className="fl-name">{e.food.name}</span>
                <span className="muted small">{describeDose(e.food)}</span>
              </div>
              <button className="remove" onClick={() => onRemove(e)} aria-label={`Remove ${e.food.name}`}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : (
        mode === null && <p className="muted">None {isToday ? "yet today" : "this day"}.</p>
      )}

      {mode === null && (
        <div className="supp-quick">
          {!items.some((i) => i.food.name === VITAMIN_D.name) && (
            <button className="btn small-btn" disabled={saving} onClick={() => add(VITAMIN_D)}>
              Vitamin D, 10 µg
            </button>
          )}
          {recentOther
            .filter((r) => r.food.name !== VITAMIN_D.name)
            .slice(0, 4)
            .map((r) => (
              <button key={r.food.name} className="btn small-btn" disabled={saving} onClick={() => add(r.food)}>
                {r.food.name}
              </button>
            ))}
          <button className="btn small-btn" onClick={() => start("Protein powder")}>
            Protein powder
          </button>
        </div>
      )}

      {mode === "form" && (
        <form onSubmit={submit} className="supp-form">
          <label className="field">
            <span>Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Multivitamin" autoFocus={!name} />
          </label>
          <p className="muted small">For one dose. Fill in what's on the label; leave the rest empty.</p>
          {MACROS.map((m) => field(m.key, m.label, m.unit))}
          {COMMON.map((k) => field(k, byKey[k].label, byKey[k].unit))}
          {more
            ? TARGETS.filter((t) => !COMMON.includes(t.key) && !MACROS.some((m) => m.key === t.key)).map((t) => field(t.key, t.label, t.unit))
            : (
              <button type="button" className="link-btn plain-left" onClick={() => setMore(true)}>
                More nutrients
              </button>
            )}
          <div className="next-actions">
            <button className="btn go" disabled={saving || !name.trim() || !hasValues}>
              {saving ? "Saving..." : "Add"}
            </button>
            <button type="button" className="link-btn plain-left" onClick={() => setMode(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
