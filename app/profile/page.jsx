"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getProfile, saveProfile, signOut, usingCloud } from "../../lib/db";
import {
  ACTIVITY,
  PACES_KG,
  PACES_LB,
  cmToFtIn,
  ftInToCm,
  kgToLb,
  lbToKg,
  suggestTargets,
} from "../../lib/nutrition";
import Export from "./Export";
import { DEFAULT_PROTEIN_PER_KG, OFFICIAL_PROTEIN_G, ageOf } from "../../lib/targets";

// Your stats and daily goals. The form shows kg/cm or lb/ft; everything is
// saved in kg and cm.
const BLANK = {
  units: "metric",
  sex: "",
  age: "",
  birth: "",
  cm: "",
  ft: "",
  inches: "",
  weight: "",
  activity: "",
  pace: 0.5,
  calories: "",
  proteinMode: false,
  perKg: String(DEFAULT_PROTEIN_PER_KG),
};

// Pace choices in kg per week for the current units (1 lb is 0.454 kg).
const paceOptions = (units) => (units === "imperial" ? PACES_LB.map(lbToKg) : PACES_KG);
const paceIndexFor = (units, pace) =>
  Math.max(0, paceOptions(units).findIndex((p) => Math.abs(p - Number(pace)) < 0.01));

export default function Profile() {
  const [form, setForm] = useState(BLANK);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const imperial = form.units === "imperial";

  // The form converted to the saved (metric) shape.
  const stats = useMemo(() => {
    const height_cm = imperial ? (form.ft !== "" ? ftInToCm(form.ft, form.inches) : null) : Number(form.cm) || null;
    const weight_kg = form.weight === "" ? null : imperial ? lbToKg(Number(form.weight)) : Number(form.weight);
    return {
      units: form.units,
      sex: form.sex || null,
      age: form.birth ? ageOf({ birth_date: form.birth }) : Number(form.age) || null,
      birth_date: form.birth || null,
      protein_per_kg: form.proteinMode && Number(form.perKg) > 0 ? Number(form.perKg) : null,
      height_cm: height_cm ? Math.round(height_cm * 10) / 10 : null,
      weight_kg: weight_kg ? Math.round(weight_kg * 10) / 10 : null,
      activity: form.activity || null,
      pace_kg_week: Number(form.pace) || 0,
    };
  }, [form, imperial]);

  const suggested = suggestTargets(stats);

  useEffect(() => {
    getProfile()
      .then((p) => {
        if (!p) return;
        const s = suggestTargets(p);
        const { ft, inches } = p.height_cm ? cmToFtIn(p.height_cm) : { ft: "", inches: "" };
        const keep = (saved, sug) => (saved && saved !== sug ? String(saved) : "");
        setForm({
          units: p.units || "metric",
          sex: p.sex || "",
          age: p.birth_date ? "" : ageOf(p) ?? "",
          birth: p.birth_date || "",
          cm: p.height_cm ? String(Math.round(p.height_cm)) : "",
          ft: p.height_cm ? String(ft) : "",
          inches: p.height_cm ? String(inches) : "",
          weight: p.weight_kg
            ? String(p.units === "imperial" ? Math.round(kgToLb(p.weight_kg) * 10) / 10 : p.weight_kg)
            : "",
          activity: p.activity || "",
          pace: p.pace_kg_week ?? 0.5,
          calories: keep(p.calorie_target, s?.calories),
          proteinMode: !!p.protein_per_kg,
          perKg: String(p.protein_per_kg || DEFAULT_PROTEIN_PER_KG),
        });
      })
      .catch((e) => setMessage(e.message))
      .finally(() => setLoaded(true));
  }, []);

  // Switching units converts what's already typed.
  const switchUnits = (units) => {
    if (units === form.units) return;
    setForm((f) => {
      const next = { ...f, units };
      if (units === "imperial") {
        if (f.cm) Object.assign(next, Object.fromEntries(Object.entries(cmToFtIn(Number(f.cm))).map(([k, v]) => [k, String(v)])));
        if (f.weight) next.weight = String(Math.round(kgToLb(Number(f.weight)) * 10) / 10);
      } else {
        if (f.ft !== "") next.cm = String(Math.round(ftInToCm(f.ft, f.inches)));
        if (f.weight) next.weight = String(Math.round(lbToKg(Number(f.weight)) * 10) / 10);
      }
      // Keep the same pace button selected in the new units.
      next.pace = paceOptions(units)[paceIndexFor(f.units, f.pace)];
      return next;
    });
  };

  const save = async (e) => {
    e.preventDefault();
    if (!suggested) {
      setMessage("Fill in every stat above so the app can work out your target.");
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      await saveProfile({
        ...stats,
        calorie_target: Number(form.calories) || suggested.calories,
        protein_target: suggested.protein,
        fiber_target: suggested.fiber,
      });
      window.location.assign("/today");
    } catch (err) {
      setMessage(
        /birth_date|protein_per_kg/.test(err.message)
          ? "Supabase needs two new columns first. Run the new lines at the end of supabase/schema.sql in the SQL Editor, then save again."
          : err.message
      );
      setSaving(false);
    }
  };

  const paces = imperial ? PACES_LB : PACES_KG;
  const paceValue = (i) => paceOptions(form.units)[i];
  const paceIndex = paceIndexFor(form.units, form.pace);

  if (!loaded) return <main className="screen" />;

  return (
    <main className="screen form-screen">
      <div className="run-head">
        <Link className="link-btn plain-left" href="/today">Back</Link>
        {usingCloud && (
          <button className="link-btn plain-left" onClick={signOut}>Sign out</button>
        )}
      </div>
      <h1 className="run-title">Your goals</h1>

      <form onSubmit={save}>
        <div className="seg">
          <button type="button" className={!imperial ? "on" : ""} onClick={() => switchUnits("metric")}>kg, cm</button>
          <button type="button" className={imperial ? "on" : ""} onClick={() => switchUnits("imperial")}>lb, ft</button>
        </div>

        <label className="field">
          <span>Sex (for the calorie formula)</span>
          <select value={form.sex} onChange={(e) => set("sex", e.target.value)}>
            <option value="">Choose</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
          </select>
        </label>

        <label className="field">
          <span>Date of birth</span>
          <input type="date" value={form.birth} onChange={(e) => set("birth", e.target.value)} />
        </label>
        {!form.birth && (
          <label className="field">
            <span>Or your age</span>
            <input inputMode="numeric" value={form.age} onChange={(e) => set("age", e.target.value.replace(/\D/g, ""))} />
          </label>
        )}
        <p className="muted small">Your date of birth keeps age-based targets up to date (iron changes at 50).</p>

        {imperial ? (
          <div className="field">
            <span>Height</span>
            <div className="pair">
              <label><input inputMode="numeric" value={form.ft} onChange={(e) => set("ft", e.target.value.replace(/\D/g, ""))} /> ft</label>
              <label><input inputMode="numeric" value={form.inches} onChange={(e) => set("inches", e.target.value.replace(/\D/g, ""))} /> in</label>
            </div>
          </div>
        ) : (
          <label className="field">
            <span>Height (cm)</span>
            <input inputMode="numeric" value={form.cm} onChange={(e) => set("cm", e.target.value.replace(/\D/g, ""))} />
          </label>
        )}

        <label className="field">
          <span>Weight ({imperial ? "lb" : "kg"})</span>
          <input inputMode="decimal" value={form.weight} onChange={(e) => set("weight", e.target.value.replace(/[^\d.]/g, ""))} />
        </label>

        <label className="field">
          <span>How active are you?</span>
          <select value={form.activity} onChange={(e) => set("activity", e.target.value)}>
            <option value="">Choose</option>
            {ACTIVITY.map((a) => (
              <option key={a.id} value={a.id}>{a.label}</option>
            ))}
          </select>
          <p className="muted small">
            Exercise you log on Today is added back to your calories. Picking "Mostly sitting" here keeps it from counting twice.
          </p>
        </label>

        <div className="field">
          <span>Weight loss per week</span>
          <div className="seg">
            {paces.map((p, i) => (
              <button
                type="button"
                key={p}
                className={i === paceIndex ? "on" : ""}
                onClick={() => set("pace", paceValue(i))}
              >
                {p === 0 ? "Maintain" : `${p} ${imperial ? "lb" : "kg"}`}
              </button>
            ))}
          </div>
        </div>

        <div className="card">
          {suggested ? (
            <>
              <p className="big-number">{suggested.calories.toLocaleString()} calories a day</p>
              <p className="muted">
                Suggested. You'd maintain your weight at about {suggested.maintain.toLocaleString()}.
                {suggested.hitFloor && " This is the lowest target the app will suggest."}
              </p>
              <p className="muted small">
                An estimate from a standard formula, not medical advice. Adjust it if your weight isn't moving after a few weeks.
              </p>
            </>
          ) : (
            <p className="muted">Fill in your stats to see a suggested daily target.</p>
          )}
        </div>

        <p className="muted">Your daily goals. Leave a box empty to use the suggestion.</p>
        <label className="field">
          <span>Calories</span>
          <input inputMode="numeric" placeholder={suggested ? String(suggested.calories) : ""} value={form.calories} onChange={(e) => set("calories", e.target.value.replace(/\D/g, ""))} />
        </label>
        <div className="field">
          <span>Protein</span>
          <label className="check-row">
            <input type="checkbox" checked={form.proteinMode} onChange={(e) => set("proteinMode", e.target.checked)} />
            Use a higher personal goal
          </label>
          {form.proteinMode ? (
            <>
              <div className="pair">
                <label>
                  <input inputMode="decimal" value={form.perKg} onChange={(e) => set("perKg", e.target.value.replace(/[^\d.]/g, ""))} />
                  g per kg of body weight
                </label>
              </div>
              <p className="muted small">
                {stats.weight_kg && Number(form.perKg) > 0
                  ? `${Math.round(stats.weight_kg * Number(form.perKg))} g a day at your weight. 1.0 to 1.2 g per kg is a common goal while losing weight.`
                  : "Enter your weight above to see it in grams."}
              </p>
            </>
          ) : (
            <p className="muted small">The official UK minimum, {OFFICIAL_PROTEIN_G} g a day.</p>
          )}
        </div>
        <p className="muted small">
          Fiber and every other nutrient follow the UK recommendations. <Link href="/targets">See all targets</Link>
        </p>

        <button className="btn go big" disabled={saving}>{saving ? "Saving..." : "Save goals"}</button>
        {message && <p className="error">{message}</p>}
      </form>

      <Export target={Number(form.calories) || suggested?.calories || null} />
    </main>
  );
}
