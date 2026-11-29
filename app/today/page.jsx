"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  addActivity,
  addFood,
  caloriesByDay,
  deleteActivity,
  deleteFood,
  getProfile,
  listFavorites,
  listActivities,
  listFood,
  listMeals,
  listPlan,
  localDate,
  recentFoods,
  updatePlanItem,
} from "../../lib/db";
import { EFFORT, describeAmount, estimateBurn, totalsFor } from "../../lib/nutrition";
import { coachTips } from "../../lib/coach";
import { planItemFood, shiftDate, weekStart } from "../../lib/meals";
import { dayStatus } from "../../lib/draft";
import { targetValue } from "../../lib/targets";
import Nutrients from "./Nutrients";
import Supplements, { VITAMIN_D } from "./Supplements";

// One day at a glance: calories left in big type, what's planned next, and
// everything you logged.
const sum = (rows, key) => rows.reduce((a, r) => a + (Number(r[key]) || 0), 0);

export default function Today() {
  const [date, setDate] = useState(null);
  const [profile, setProfile] = useState(undefined);
  const [entries, setEntries] = useState([]);
  const [byDay, setByDay] = useState({});
  const [foods, setFoods] = useState([]);
  const [planned, setPlanned] = useState([]);
  const [mealsById, setMealsById] = useState(new Map());
  const [busy, setBusy] = useState(false);
  const [moves, setMoves] = useState([]);
  const [week, setWeek] = useState([]);
  const [error, setError] = useState("");
  const router = useRouter();

  useEffect(() => {
    setDate(new URLSearchParams(window.location.search).get("date") || localDate());
    getProfile().then(setProfile).catch((e) => setError(e.message));
    listMeals()
      .then((m) => setMealsById(new Map(m.map((x) => [x.id, x]))))
      .catch(() => {});
    // Your usual foods, for the coach's top-up suggestions.
    Promise.all([listFavorites(), recentFoods(50)])
      .then(([fav, rec]) => setFoods([...fav, ...rec]))
      .catch(() => {});
  }, []);

  const loadDay = (d) => {
    listFood(d).then(setEntries).catch((e) => setError(e.message));
    listPlan(d, d).then(setPlanned).catch(() => {});
    caloriesByDay(shiftDate(d, -40), d).then(setByDay).catch(() => {});
    loadMoves(d);
  };

  const loadMoves = (d) => {
    listActivities(d, d).then(setMoves).catch(() => {});
    const monday = weekStart(d);
    listActivities(monday, shiftDate(monday, 6)).then(setWeek).catch(() => {});
  };

  useEffect(() => {
    if (date) loadDay(date);
  }, [date]);

  const go = (days) => {
    const next = shiftDate(date, days);
    setDate(next);
    const url = next === localDate() ? "/today" : `/today?date=${next}`;
    window.history.replaceState(null, "", url);
  };

  const remove = async (entry) => {
    if (!window.confirm(`Remove ${entry.food.name}?`)) return;
    try {
      await deleteFood(entry.id);
      setEntries((list) => list.filter((e) => e.id !== entry.id));
      caloriesByDay(shiftDate(date, -40), date).then(setByDay).catch(() => {});
    } catch (e) {
      setError(e.message);
    }
  };

  const logPlanned = async (item, food) => {
    setBusy(true);
    try {
      await addFood({ eaten_on: item.plan_on, food, amount: item.amount, unit: item.unit, ...totalsFor(food, item.amount, item.unit) });
      await updatePlanItem(item.id, { logged: true });
      loadDay(date);
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };

  // Open the food ready to add, at the suggested amount.
  const addPick = (p) => {
    try {
      sessionStorage.setItem("fgf-pick", JSON.stringify({ food: p.food, amount: p.amount, unit: p.unit }));
    } catch {}
    router.push("/food");
  };

  const addSupplement = async (food) => {
    try {
      await addFood({ eaten_on: date, food, amount: 1, unit: "serving", ...totalsFor(food, 1, "serving") });
      loadDay(date);
      Promise.all([listFavorites(), recentFoods(50)])
        .then(([fav, rec]) => setFoods([...fav, ...rec]))
        .catch(() => {});
    } catch (e) {
      setError(e.message);
    }
  };

  if (!date || profile === undefined) return <main className="screen" />;

  const isToday = date === localDate();
  const label = isToday
    ? "Today"
    : new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });

  const meals = entries.filter((e) => e.food.source !== "supplement");
  const supplements = entries.filter((e) => e.food.source === "supplement");
  const eaten = Math.round(sum(entries, "calories"));
  const target = profile?.calorie_target;
  const left = target ? target - eaten : null;
  const status = target ? dayStatus(eaten, target) : "under";

  const next = planned
    .filter((p) => !p.logged)
    .map((p) => ({ item: p, food: planItemFood(p, mealsById) }))
    .find((r) => r.food);
  const nextCal = next ? totalsFor(next.food, next.item.amount, next.item.unit).calories : null;

  return (
    <main className="screen form-screen">
      <div className="day-nav">
        <button className="link-btn plain-left" onClick={() => go(-1)} aria-label="Previous day">
          ‹ Back
        </button>
        <h1 className="run-title">{label}</h1>
        <button className="link-btn plain-left" onClick={() => go(1)} disabled={isToday} aria-label="Next day">
          Next ›
        </button>
      </div>

      {!profile ? (
        <div className="card">
          <p className="big-number">Set your target</p>
          <p className="muted">Enter your stats once and the app works out how much to eat each day to lose weight.</p>
          <Link className="btn go big link-as-btn" href="/profile">
            Set up
          </Link>
        </div>
      ) : (
        <section className="left-board" aria-label="Calories">
          <p className="left-label">{left >= 0 ? "Calories left" : "Calories over"}</p>
          <p className={`left-number ${left < 0 ? "over" : ""}`}>
            {Math.abs(left).toLocaleString()}
            <span className="unit">cal</span>
          </p>
          <div className="day-bar" role="img" aria-label={`${eaten} of ${target} calories eaten`}>
            <span className={status} style={{ width: `${Math.min(100, (eaten / target) * 100)}%` }} />
          </div>
          <p className="left-meta">
            <span>{eaten.toLocaleString()} eaten</span>
            <span>Target {target.toLocaleString()}</span>
          </p>
          <div className="macros">
            <Bar className="macro" value={sum(entries, "protein")} goal={targetValue(profile, "protein")} label="Protein" unit=" g" />
            <Bar className="macro" value={sum(entries, "fiber")} goal={targetValue(profile, "fiber")} label="Fiber" unit=" g" />
          </div>
        </section>
      )}

      {next && (
        <section className="card next-up">
          <h2>Next on your plan</h2>
          <div className="next-row">
            <p className="next-name">{next.food.name}</p>
            {nextCal != null && (
              <span className="tag">
                {nextCal.toLocaleString()}
                <small>cal</small>
              </span>
            )}
          </div>
          <p className="muted small">{describeAmount(next.food, next.item.amount, next.item.unit)}</p>
          <div className="next-actions">
            <button className="btn go" disabled={busy} onClick={() => logPlanned(next.item, next.food)}>
              {busy ? "Logging..." : "Log it"}
            </button>
            <Link className="link-btn plain-left" href="/plan">
              See the plan
            </Link>
          </div>
        </section>
      )}

      <Link className="btn go big link-as-btn" href={isToday ? "/food" : `/food?date=${date}`}>
        Add food
      </Link>

      <Exercise
        date={date}
        isToday={isToday}
        moves={moves}
        week={week}
        weight={profile?.weight_kg}
        onChange={() => loadMoves(date)}
        onError={setError}
      />

      {profile && (
        <section className="card coach">
          <h2>Coach</h2>
          <ul>
            {coachTips({ profile, entries, byDay, foods, date, isToday }).map((t, i) => (
              <li key={i} className={t.kind}>
                {t.text}
                {t.picks?.map((p) => (
                  <button key={p.food.name} className="coach-pick" onClick={() => addPick(p)}>
                    <span className="coach-pick-name">{p.food.name}</span>
                    <span className="coach-pick-nums">
                      {fmtG(p.grams)} g {t.text.includes("fiber") ? "fiber" : "protein"} for {Math.round(p.calories)} cal
                    </span>
                  </button>
                ))}
              </li>
            ))}
          </ul>
        </section>
      )}

      {profile && isToday && (
        <Link className="btn big link-as-btn ask-coach" href="/coach">
          Ask the coach
        </Link>
      )}

      {profile && (
        <Nutrients
          profile={profile}
          entries={entries}
          isToday={isToday}
          vitaminDLogged={supplements.some((e) => e.food.name === VITAMIN_D.name)}
          onLogVitaminD={() => addSupplement(VITAMIN_D)}
        />
      )}

      <Supplements
        items={supplements}
        recent={foods.filter((f) => f.food.source === "supplement")}
        isToday={isToday}
        onAdd={addSupplement}
        onRemove={remove}
      />

      <h2 className="list-title">Eaten {isToday ? "today" : "this day"}</h2>
      {meals.length > 0 ? (
        <div className="card">
          <ul className="entry-list">
            {meals.map((e) => (
              <li key={e.id}>
                <div>
                  <span className="fl-name">{e.food.name}</span>
                  <span className="muted small">{describeAmount(e.food, e.amount, e.unit)}</span>
                </div>
                <div className="entry-right">
                  <span>{Math.round(e.calories || 0)}</span>
                  <button className="remove" onClick={() => remove(e)} aria-label={`Remove ${e.food.name}`}>
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <p className="muted small">
            Carbs {Math.round(sum(meals, "carbs"))} g · Sugar {Math.round(sum(meals, "sugar"))} g · Fat{" "}
            {Math.round(sum(meals, "fat"))} g
          </p>
        </div>
      ) : (
        <p className="muted">Nothing logged {isToday ? "yet today" : "this day"}.</p>
      )}

      {profile && (
        <Link className="link-btn plain" href="/profile">
          Edit your target
        </Link>
      )}
      {error && <p className="error">{error}</p>}
    </main>
  );
}

const fmtG = (g) => (g >= 10 ? Math.round(g) : Math.round(g * 10) / 10);

// "1 hr 5 min", "45 min".
function duration(mins) {
  const m = Math.round(mins);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ""}`;
}

// What you did this day: workouts save themselves, anything else you add.
function Exercise({ date, isToday, moves, week, weight, onChange, onError }) {
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: "", minutes: "", effort: "moderate" });
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const mins = moves.reduce((a, m) => a + (Number(m.minutes) || 0), 0);
  const burn = moves.reduce((a, m) => a + (Number(m.calories) || 0), 0);
  const weekMins = week.reduce((a, m) => a + (Number(m.minutes) || 0), 0);

  const save = async (e) => {
    e.preventDefault();
    const minutes = Number(form.minutes);
    if (!form.name.trim() || !minutes) return;
    setSaving(true);
    try {
      const met = EFFORT.find((x) => x.id === form.effort)?.met;
      await addActivity({
        done_on: date,
        name: form.name.trim(),
        minutes,
        calories: estimateBurn(minutes, weight, met),
        source: "manual",
      });
      setForm({ name: "", minutes: "", effort: "moderate" });
      setAdding(false);
      onChange();
    } catch (err) {
      onError(err.message);
    }
    setSaving(false);
  };

  const remove = async (m) => {
    if (!window.confirm(`Remove ${m.name}?`)) return;
    try {
      await deleteActivity(m.id);
      onChange();
    } catch (err) {
      onError(err.message);
    }
  };

  return (
    <section className="card exercise">
      <div className="exercise-head">
        <h2>Exercise</h2>
        {!adding && (
          <button className="link-btn plain-left" onClick={() => setAdding(true)}>
            Add exercise
          </button>
        )}
      </div>

      {moves.length > 0 ? (
        <>
          <p className="exercise-total">
            {duration(mins)}
            {burn > 0 && <span className="muted"> · about {burn.toLocaleString()} cal burned</span>}
          </p>
          <ul className="entry-list">
            {moves.map((m) => (
              <li key={m.id}>
                <div>
                  <span className="fl-name">{m.name}</span>
                  <span className="muted small">
                    {duration(m.minutes || 0)}
                    {m.calories ? ` · about ${Math.round(m.calories)} cal` : ""}
                  </span>
                </div>
                <button className="remove" onClick={() => remove(m)} aria-label={`Remove ${m.name}`}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        !adding && (
          <p className="muted">
            Nothing {isToday ? "yet today" : "this day"}. Finish a workout and it shows up here.
          </p>
        )
      )}

      {adding && (
        <form onSubmit={save}>
          <label className="field">
            <span>What did you do?</span>
            <input value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Walk" autoFocus />
          </label>
          <label className="field">
            <span>Minutes</span>
            <input
              inputMode="numeric"
              value={form.minutes}
              onChange={(e) => set("minutes", e.target.value.replace(/\D/g, ""))}
              placeholder="e.g. 30"
            />
          </label>
          <label className="field">
            <span>How hard</span>
            <select value={form.effort} onChange={(e) => set("effort", e.target.value)}>
              {EFFORT.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.label}
                </option>
              ))}
            </select>
          </label>
          <div className="next-actions">
            <button className="btn go" disabled={saving || !form.name.trim() || !Number(form.minutes)}>
              {saving ? "Saving..." : "Save"}
            </button>
            <button type="button" className="link-btn plain-left" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {week.length > 0 && (
        <p className="muted small exercise-week">
          This week: {week.length} {week.length === 1 ? "session" : "sessions"}, {duration(weekMins)}
        </p>
      )}
    </section>
  );
}

function Bar({ value, goal, label, unit, className = "" }) {
  const pct = goal ? Math.min(100, (value / goal) * 100) : 0;
  return (
    <div className={`bar ${className}`}>
      <div className="bar-text">
        <span>{label}</span>
        <span>
          {Math.round(value).toLocaleString()}
          {goal ? ` / ${goal.toLocaleString()}` : ""}
          {unit}
        </span>
      </div>
      <div className="bar-track">
        <div className="bar-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
