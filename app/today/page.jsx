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
  listDaysOff,
  listFood,
  listMeals,
  listPlan,
  localDate,
  recentFoods,
  setDayOff,
  updateFood,
  updatePlanItem,
} from "../../lib/db";
import { EFFORT, PACES, describeAmount, estimateBurn, stepsBurn, totalsFor } from "../../lib/nutrition";
import { coachTips } from "../../lib/coach";
import { planItemFood, shiftDate, weekStart } from "../../lib/meals";
import { dayStatus } from "../../lib/draft";
import { targetValue } from "../../lib/targets";
import Nutrients from "./Nutrients";
import Supplements, { VITAMIN_D } from "./Supplements";
import EditEntry from "./EditEntry";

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
  const [editing, setEditing] = useState(null);
  const [daysOff, setDaysOff] = useState(null); // Set of dates, null while loading
  const router = useRouter();

  useEffect(() => {
    setDate(new URLSearchParams(window.location.search).get("date") || localDate());
    getProfile().then(setProfile).catch((e) => setError(e.message));
    listDaysOff()
      .then(setDaysOff)
      .catch((e) => {
        setDaysOff(new Set());
        setError(e.message);
      });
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

  const saveEdit = async (patch) => {
    await updateFood(editing.id, patch);
    setEditing(null);
    loadDay(date);
    window.scrollTo({ top: 0 });
  };

  const removeEditing = async () => {
    const entry = editing;
    if (!window.confirm(`Remove ${entry.food.name}?`)) return;
    try {
      await deleteFood(entry.id);
      setEditing(null);
      loadDay(date);
    } catch (e) {
      setError(e.message);
    }
  };

  const toggleDayOff = async (on) => {
    setBusy(true);
    setError("");
    try {
      await setDayOff(date, on);
      setDaysOff(await listDaysOff());
      window.scrollTo({ top: 0 });
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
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

  if (!date || profile === undefined || !daysOff) return <main className="screen" />;

  if (editing) {
    return (
      <main className="screen form-screen">
        <EditEntry
          key={editing.id}
          entry={editing}
          onSave={saveEdit}
          onRemove={removeEditing}
          onCancel={() => setEditing(null)}
        />
      </main>
    );
  }

  const isToday = date === localDate();
  const label = isToday
    ? "Today"
    : new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });

  const meals = entries.filter((e) => e.food.source !== "supplement");
  const supplements = entries.filter((e) => e.food.source === "supplement");
  const eaten = Math.round(sum(entries, "calories"));
  // Exercise earns calories back: what counts is eaten minus burned.
  const burned = Math.round(sum(moves, "calories"));
  const net = eaten - burned;
  const target = profile?.calorie_target;
  const left = target ? target - net : null;
  const status = target ? dayStatus(net, target) : "under";

  const next = planned
    .filter((p) => !p.logged)
    .map((p) => ({ item: p, food: planItemFood(p, mealsById) }))
    .find((r) => r.food);
  const off = daysOff.has(date);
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

      {off ? (
        <section className="left-board day-off" aria-label="Day off">
          <p className="day-off-title">Day off</p>
          <p className="muted">
            No calorie tracking {isToday ? "today" : "this day"}. It won't count in your averages or break your streak.
            {entries.length > 0 && " What you logged is saved, just not counted."}
          </p>
          <button className="btn big" disabled={busy} onClick={() => toggleDayOff(false)}>
            Track this day instead
          </button>
        </section>
      ) : !profile ? (
        <div className="card">
          <p className="big-number">Set your target</p>
          <p className="muted">Enter your stats once and the app works out how much to eat each day to lose weight.</p>
          <Link className="btn go big link-as-btn" href="/profile">
            Set up
          </Link>
        </div>
      ) : (
        <section className="left-board" aria-label="Calories">
          <div className="left-head">
            <p className="left-label">{left >= 0 ? "Calories left" : "Calories over"}</p>
            <Link className="goals-link" href="/profile">
              Your goals ›
            </Link>
          </div>
          <p className={`left-number ${left < 0 ? "over" : ""}`}>
            {Math.abs(left).toLocaleString()}
            <span className="unit">cal</span>
          </p>
          <div className="day-bar" role="img" aria-label={`${net} of ${target} calories used`}>
            <span className={status} style={{ width: `${Math.max(0, Math.min(100, (net / target) * 100))}%` }} />
          </div>
          <p className="left-meta">
            <span>{eaten.toLocaleString()} eaten</span>
            <span>Target {target.toLocaleString()}</span>
          </p>
          {burned > 0 && (
            <p className="left-net">
              − {burned.toLocaleString()} exercise = <strong>{net.toLocaleString()} net</strong>
            </p>
          )}
          <div className="macros">
            <Bar className="macro" value={sum(entries, "protein")} goal={targetValue(profile, "protein")} label="Protein" unit=" g" />
            <Bar className="macro" value={sum(entries, "fiber")} goal={targetValue(profile, "fiber")} label="Fiber" unit=" g" />
          </div>
        </section>
      )}

      {next && !off && (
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

      {!off && (
        <>
          <Link className="btn go big link-as-btn" href={isToday ? "/food" : `/food?date=${date}`}>
            {isToday ? "Add food" : `Add food to ${label}`}
          </Link>
          <button className="btn big day-off-btn" disabled={busy} onClick={() => toggleDayOff(true)}>
            Day off
          </button>
        </>
      )}

      <Exercise
        date={date}
        isToday={isToday}
        hideCalories={off}
        moves={moves}
        week={week}
        weight={profile?.weight_kg}
        height={profile?.height_cm}
        onChange={() => loadMoves(date)}
        onError={setError}
      />

      {!off && <h2 className="list-title">Eaten {isToday ? "today" : "this day"}</h2>}
      {off ? null : meals.length > 0 ? (
        <div className="card">
          <ul className="entry-list">
            {meals.map((e) => (
              <li key={e.id}>
                <button className="entry-main" onClick={() => setEditing(e)} aria-label={`Edit ${e.food.name}`}>
                  <span className="fl-name">{e.food.name}</span>
                  <span className="muted small">{describeAmount(e.food, e.amount, e.unit)}</span>
                </button>
                <div className="entry-right">
                  <span>{Math.round(e.calories || 0)}</span>
                  <button className="edit-btn" onClick={() => setEditing(e)} aria-label={`Edit ${e.food.name}`}>
                    Edit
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

      {profile && !off && (
        <section className="card coach">
          <h2>Coach</h2>
          <ul>
            {coachTips({ profile, entries, byDay, foods, date, isToday, burned, daysOff }).map((t, i) => (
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

      {profile && !off && (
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

      {profile && (
        <Link className="link-btn plain" href="/profile">
          Your goals: weight, height, age and targets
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
function Exercise({ date, isToday, hideCalories = false, moves, week, weight, height, onChange, onError }) {
  const [adding, setAdding] = useState(false);
  const blank = { by: "minutes", name: "", minutes: "", steps: "", pace: "average", effort: "moderate", calories: "" };
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const digits = (k) => (e) => set(k, e.target.value.replace(/\D/g, ""));

  const mins = moves.reduce((a, m) => a + (Number(m.minutes) || 0), 0);
  const burn = moves.reduce((a, m) => a + (Number(m.calories) || 0), 0);
  const weekMins = week.reduce((a, m) => a + (Number(m.minutes) || 0), 0);

  // The app's estimate, unless you type in your own number.
  const steps = Number(form.steps);
  const minutes = Number(form.minutes);
  const estimate =
    form.by === "steps"
      ? stepsBurn(steps, weight, height, form.pace)
      : estimateBurn(minutes, weight, EFFORT.find((x) => x.id === form.effort)?.met);
  const calories = form.calories !== "" ? Number(form.calories) : estimate;
  const name = form.name.trim() || (form.by === "steps" && steps ? `Walked ${steps.toLocaleString()} steps` : "");
  const ready = name && (form.by === "steps" ? steps > 0 : minutes > 0);

  const save = async (e) => {
    e.preventDefault();
    if (!ready) return;
    setSaving(true);
    try {
      await addActivity({
        done_on: date,
        name,
        minutes: form.by === "steps" ? null : minutes,
        calories: calories || null,
        source: "manual",
      });
      setForm(blank);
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
            {mins > 0 && duration(mins)}
            {burn > 0 && !hideCalories && (
              <span className="muted">
                {mins > 0 ? " · " : ""}about {burn.toLocaleString()} cal burned, added back to your day
              </span>
            )}
          </p>
          <ul className="entry-list">
            {moves.map((m) => (
              <li key={m.id}>
                <div>
                  <span className="fl-name">{m.name}</span>
                  <span className="muted small">
                    {[m.minutes ? duration(m.minutes) : null, m.calories && !hideCalories ? `about ${Math.round(m.calories)} cal` : null]
                      .filter(Boolean)
                      .join(" · ")}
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
            Nothing {isToday ? "yet today" : "this day"}. Finish a workout and it shows up here, or add steps or anything else.
          </p>
        )
      )}

      {adding && (
        <form onSubmit={save}>
          <div className="field">
            <span>Count it by</span>
            <div className="seg">
              <button type="button" className={form.by === "minutes" ? "on" : ""} onClick={() => set("by", "minutes")}>
                Minutes
              </button>
              <button type="button" className={form.by === "steps" ? "on" : ""} onClick={() => set("by", "steps")}>
                Steps
              </button>
            </div>
          </div>
          {form.by === "steps" ? (
            <>
              <label className="field">
                <span>How many steps?</span>
                <input inputMode="numeric" value={form.steps} onChange={digits("steps")} placeholder="e.g. 5000" autoFocus />
              </label>
              <div className="field">
                <span>Pace</span>
                <div className="seg">
                  {PACES.map((p) => (
                    <button type="button" key={p.id} className={form.pace === p.id ? "on" : ""} onClick={() => set("pace", p.id)}>
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <>
              <label className="field">
                <span>What did you do?</span>
                <input value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Yoga" autoFocus />
              </label>
              <label className="field">
                <span>Minutes</span>
                <input inputMode="numeric" value={form.minutes} onChange={digits("minutes")} placeholder="e.g. 30" />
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
            </>
          )}
          <label className="field">
            <span>Calories burned</span>
            <input
              inputMode="numeric"
              value={form.calories}
              onChange={digits("calories")}
              placeholder={estimate ? `About ${estimate}` : ""}
            />
            <p className="muted small">
              {estimate
                ? `The app estimates about ${estimate} extra calories, on top of what you'd burn sitting still.${
                    form.by === "steps" && !height ? " Add your height under Your goals to make it more accurate." : ""
                  } If your watch shows active calories, type that number here instead.`
                : weight
                  ? "Fill in the boxes above for an estimate, or type your own number."
                  : "Add your weight under Your goals for an estimate, or type your own number."}
            </p>
          </label>
          <div className="next-actions">
            <button className="btn go" disabled={saving || !ready}>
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
          This week: {week.length} {week.length === 1 ? "session" : "sessions"}
          {weekMins > 0 && `, ${duration(weekMins)}`}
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
