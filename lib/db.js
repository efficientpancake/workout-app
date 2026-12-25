"use client";

import { supabaseBrowser, authConfigured } from "./supabase";

// One place for all saved data. With the Supabase keys set, everything is
// saved to Supabase (backed up, private to the signed-in user). Without them
// (localhost before setup), it's saved in this browser only, so testing never
// touches real data.
export const usingCloud = authConfigured;

const LOCAL_KEY = "fgf-local-db-v1";
const EMPTY = { profile: null, food: [], favorites: [], meals: [], plan: [], shopping: [], activities: [] };

function readLocal() {
  try {
    return { ...EMPTY, ...JSON.parse(localStorage.getItem(LOCAL_KEY) || "null") };
  } catch {
    return { ...EMPTY };
  }
}

function writeLocal(d) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(d));
  } catch {}
}

const sb = () => supabaseBrowser();

function check({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}

// Today's date in your own time zone, as YYYY-MM-DD.
export function localDate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// ---- Profile ----

export async function getProfile() {
  if (!usingCloud) return readLocal().profile;
  return check(await sb().from("profiles").select("*").maybeSingle());
}

export async function saveProfile(profile) {
  if (!usingCloud) {
    const d = readLocal();
    d.profile = { ...profile };
    writeLocal(d);
    return d.profile;
  }
  const {
    data: { user },
  } = await sb().auth.getUser();
  const row = { ...profile, user_id: user.id, updated_at: new Date().toISOString() };
  return check(await sb().from("profiles").upsert(row).select().single());
}

// ---- Food log ----

export async function listFood(date) {
  if (!usingCloud) {
    return readLocal()
      .food.filter((f) => f.eaten_on === date)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  }
  return check(
    await sb().from("food_entries").select("*").eq("eaten_on", date).order("created_at")
  );
}

export async function addFood(entry) {
  if (!usingCloud) {
    const d = readLocal();
    const row = { ...entry, id: crypto.randomUUID(), created_at: new Date().toISOString() };
    d.food.push(row);
    writeLocal(d);
    return row;
  }
  return check(await sb().from("food_entries").insert(entry).select().single());
}

// Fix an entry: the amount, the day, or the food's numbers.
export async function updateFood(id, patch) {
  if (!usingCloud) {
    const d = readLocal();
    d.food = d.food.map((f) => (f.id === id ? { ...f, ...patch } : f));
    writeLocal(d);
    return d.food.find((f) => f.id === id);
  }
  return check(await sb().from("food_entries").update(patch).eq("id", id).select().single());
}

export async function deleteFood(id) {
  if (!usingCloud) {
    const d = readLocal();
    d.food = d.food.filter((f) => f.id !== id);
    writeLocal(d);
    return;
  }
  check(await sb().from("food_entries").delete().eq("id", id));
}

// Every food entry between two dates (inclusive), oldest first, for the
// export. Reads in pages of 1,000 so long histories come back whole.
export async function listFoodBetween(from, to) {
  if (!usingCloud) {
    return readLocal()
      .food.filter((f) => f.eaten_on >= from && f.eaten_on <= to)
      .sort((a, b) => a.eaten_on.localeCompare(b.eaten_on) || a.created_at.localeCompare(b.created_at));
  }
  const out = [];
  for (let start = 0; ; start += 1000) {
    const page = check(
      await sb()
        .from("food_entries")
        .select("*")
        .gte("eaten_on", from)
        .lte("eaten_on", to)
        .order("eaten_on")
        .order("created_at")
        .range(start, start + 999)
    );
    out.push(...page);
    if (page.length < 1000) return out;
  }
}

// Calories logged per day between two dates (inclusive), for the coach's
// weekly average and logging streak. Returns { "YYYY-MM-DD": calories }.
export async function caloriesByDay(from, to) {
  let rows;
  if (!usingCloud) {
    rows = readLocal().food.filter((f) => f.eaten_on >= from && f.eaten_on <= to);
  } else {
    rows = check(
      await sb().from("food_entries").select("eaten_on, calories").gte("eaten_on", from).lte("eaten_on", to)
    );
  }
  const out = {};
  for (const r of rows) out[r.eaten_on] = (out[r.eaten_on] || 0) + (Number(r.calories) || 0);
  return out;
}

// One key per food, so the same product is recognized in recents and favorites.
export function foodKey(food) {
  if (food.mealId) return `meal:${food.mealId}`;
  return food.barcode || `${food.name}|${food.brand || ""}`.toLowerCase();
}

// ---- Favorites ----

export async function listFavorites() {
  if (!usingCloud) return [...readLocal().favorites].sort((a, b) => a.food.name.localeCompare(b.food.name));
  const rows = check(await sb().from("favorites").select("*"));
  return rows.sort((a, b) => a.food.name.localeCompare(b.food.name));
}

export async function addFavorite(food, amount, unit) {
  if (!usingCloud) {
    const d = readLocal();
    const row = { id: crypto.randomUUID(), food, amount, unit, created_at: new Date().toISOString() };
    d.favorites = d.favorites.filter((f) => foodKey(f.food) !== foodKey(food)).concat(row);
    writeLocal(d);
    return row;
  }
  return check(await sb().from("favorites").insert({ food, amount, unit }).select().single());
}

export async function removeFavorite(id) {
  if (!usingCloud) {
    const d = readLocal();
    d.favorites = d.favorites.filter((f) => f.id !== id);
    writeLocal(d);
    return;
  }
  check(await sb().from("favorites").delete().eq("id", id));
}

// The foods you've logged lately, newest first, one per food, with the
// amount you used last time. For one-tap re-adding.
export async function recentFoods(limit = 25) {
  let rows;
  if (!usingCloud) {
    rows = [...readLocal().food].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 200);
  } else {
    rows = check(
      await sb()
        .from("food_entries")
        .select("food, amount, unit, created_at")
        .order("created_at", { ascending: false })
        .limit(200)
    );
  }
  const seen = new Set();
  const out = [];
  for (const r of rows) {
    const k = foodKey(r.food);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ food: r.food, amount: r.amount, unit: r.unit });
    if (out.length >= limit) break;
  }
  return out;
}

// ---- Meals, weekly plan, shopping list ----
// Small helpers so each table works the same way locally and in the cloud.

const newRow = (row) => ({ ...row, id: crypto.randomUUID(), created_at: new Date().toISOString() });

async function insertRows(table, localKey, rows) {
  if (!usingCloud) {
    const d = readLocal();
    const made = rows.map(newRow);
    d[localKey].push(...made);
    writeLocal(d);
    return made;
  }
  return check(await sb().from(table).insert(rows).select());
}

async function updateRow(table, localKey, id, patch) {
  if (!usingCloud) {
    const d = readLocal();
    d[localKey] = d[localKey].map((r) => (r.id === id ? { ...r, ...patch } : r));
    writeLocal(d);
    return d[localKey].find((r) => r.id === id);
  }
  return check(await sb().from(table).update(patch).eq("id", id).select().single());
}

async function deleteRows(table, localKey, ids) {
  if (!ids.length) return;
  if (!usingCloud) {
    const d = readLocal();
    d[localKey] = d[localKey].filter((r) => !ids.includes(r.id));
    writeLocal(d);
    return;
  }
  check(await sb().from(table).delete().in("id", ids));
}

export async function listMeals() {
  const rows = usingCloud ? check(await sb().from("meals").select("*")) : [...readLocal().meals];
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

// Saves a new meal, or updates it if it has an id.
// cups: how many cups it makes, if you measured it (null if not). It's only
// sent when it matters, so meals still save before the cups column exists.
export async function saveMeal({ id, name, servings, items, cups = null, hadCups = false }) {
  const row = { name, servings, items };
  if (cups || hadCups) row.cups = cups || null;
  try {
    if (id) return await updateRow("meals", "meals", id, row);
    return (await insertRows("meals", "meals", [row]))[0];
  } catch (e) {
    if (/cups/.test(e.message)) {
      throw new Error("Saving cups needs one small database update first. Save it in servings for now.");
    }
    throw e;
  }
}

// Deleting a meal also takes it off the plan.
export async function deleteMeal(id) {
  if (!usingCloud) {
    const d = readLocal();
    d.plan = d.plan.filter((p) => p.meal_id !== id);
    writeLocal(d);
  }
  return deleteRows("meals", "meals", [id]);
}

export async function listPlan(from, to) {
  const rows = usingCloud
    ? check(await sb().from("plan_items").select("*").gte("plan_on", from).lte("plan_on", to))
    : readLocal().plan.filter((p) => p.plan_on >= from && p.plan_on <= to);
  return rows.sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export const addPlanItem = async (item) => (await insertRows("plan_items", "plan", [item]))[0];
export const updatePlanItem = (id, patch) => updateRow("plan_items", "plan", id, patch);
export const deletePlanItem = (id) => deleteRows("plan_items", "plan", [id]);

export async function listShopping() {
  const rows = usingCloud ? check(await sb().from("shopping_items").select("*")) : [...readLocal().shopping];
  return rows.sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export const addShopping = (rows) => insertRows("shopping_items", "shopping", rows);
export const updateShopping = (id, patch) => updateRow("shopping_items", "shopping", id, patch);
export const deleteShopping = (ids) => deleteRows("shopping_items", "shopping", ids);

// ---- Exercise ----

// A day off from tracking is kept as a row in activities with this source.
// It isn't exercise, so listActivities leaves it out.
const DAY_OFF = "day-off";

async function dayOffRows() {
  return usingCloud
    ? check(await sb().from("activities").select("id, done_on").eq("source", DAY_OFF))
    : readLocal().activities.filter((a) => a.source === DAY_OFF);
}

// Every day you took off, as a Set of "YYYY-MM-DD".
export async function listDaysOff() {
  return new Set((await dayOffRows()).map((a) => a.done_on));
}

export async function setDayOff(date, on) {
  const ids = (await dayOffRows()).filter((a) => a.done_on === date).map((a) => a.id);
  if (!on) return deleteRows("activities", "activities", ids);
  if (!ids.length) await insertRows("activities", "activities", [{ done_on: date, name: "Day off", minutes: null, calories: null, source: DAY_OFF }]);
}

export async function listActivities(from, to) {
  const rows = usingCloud
    ? check(await sb().from("activities").select("*").gte("done_on", from).lte("done_on", to))
    : readLocal().activities.filter((a) => a.done_on >= from && a.done_on <= to);
  return rows.filter((a) => a.source !== DAY_OFF).sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export const addActivity = async (row) => (await insertRows("activities", "activities", [row]))[0];
export const deleteActivity = (id) => deleteRows("activities", "activities", [id]);

export async function signOut() {
  if (usingCloud) await sb().auth.signOut();
  window.location.replace("/login");
}
