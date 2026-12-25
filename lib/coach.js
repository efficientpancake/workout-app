// The rule-based coach. No AI and no cost: it compares your day and your last
// week with your goals, and suggests top-ups from foods you already eat.
// Each tip is { kind: "good" | "warn" | "tip" | "info", text, picks? }.
// picks are foods you can tap to add: { food, amount, unit, grams, calories }.
import { totalsFor } from "./nutrition";
import { localDate } from "./db";
import { FIBER_STAPLES, PROTEIN_STAPLES } from "./staples";
import { targetValue } from "./targets";

function shift(date, days) {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + days);
  return localDate(d);
}

const sum = (rows, key) => rows.reduce((a, r) => a + (Number(r[key]) || 0), 0);
const fmt = (n) => Math.round(n).toLocaleString();

// Foods to top up a nutrient, best first: most of it per calorie, at least
// `min` grams. Your own foods come first when one fits; the built-in staples
// fill in the rest.
function topUps(yours, staples, key, min, caloriesLeft) {
  const score = (list, own) => {
    const seen = new Set();
    const out = [];
    for (const f of list) {
      if (seen.has(f.food.name)) continue;
      seen.add(f.food.name);
      const t = totalsFor(f.food, f.amount, f.unit);
      if (!t.calories || t[key] == null || t[key] < min) continue;
      out.push({ food: f.food, amount: f.amount, unit: f.unit, grams: t[key], calories: t.calories, score: t[key] / t.calories, own });
    }
    return out.sort((a, b) => b.score - a.score);
  };
  const mine = score(yours, true);
  const built = score(staples, false).filter((s) => !mine.some((m) => m.food.name === s.food.name));
  const fits = (s) => caloriesLeft > 0 && s.calories <= caloriesLeft;

  const picks = [];
  const myFit = mine.find(fits);
  if (myFit) picks.push(myFit);
  for (const s of [...built, ...mine]) {
    if (picks.length >= 2) break;
    if (fits(s) && !picks.includes(s)) picks.push(s);
  }
  if (picks.length) return { fits: true, picks };

  // Nothing fits: the best value that's still a small snack.
  const small = [...mine, ...built].filter((s) => s.calories <= 200).sort((a, b) => b.score - a.score);
  return { fits: false, picks: small.slice(0, 1) };
}

// profile: saved goals. entries: the viewed day's food. byDay: calories per
// day for recent days. foods: your favorites and recent foods.
export function coachTips({ profile, entries, byDay, foods, date, isToday, burned = 0, daysOff = new Set() }) {
  if (!profile) return [];
  const tips = [];
  // Exercise earns calories back.
  const eaten = sum(entries, "calories") - burned;
  const target = profile.calorie_target;
  const left = target ? target - eaten : null;

  if (!entries.length) {
    tips.push({
      kind: "info",
      text: isToday ? "Nothing logged yet today. Log your first meal and I'll start tracking." : "Nothing was logged this day.",
    });
  } else {
    // Workouts earn food: say so, and never scold about the number.
    if (burned > 0 && isToday) {
      tips.push({ kind: "good", text: `Your workout gave you about ${fmt(burned)} more calories to eat today. Enjoy them.` });
    }

    // Protein
    const protein = sum(entries, "protein");
    const proteinTarget = targetValue(profile, "protein");
    if (proteinTarget) {
      if (protein >= proteinTarget) {
        tips.push({ kind: "good", text: "Protein goal hit." });
      } else {
        const need = proteinTarget - protein;
        tips.push(nutrientTip("protein", need, left, isToday, foods, PROTEIN_STAPLES, 5,
          " Eggs, Greek yogurt, chicken, fish, tofu and lentils are all high in protein."));
      }
    }

    // Fiber
    const fiber = sum(entries, "fiber");
    const fiberTarget = targetValue(profile, "fiber");
    if (fiberTarget) {
      if (fiber >= fiberTarget) {
        tips.push({ kind: "good", text: "Fiber goal hit." });
      } else {
        const need = fiberTarget - fiber;
        tips.push(nutrientTip("fiber", need, left, isToday, foods, FIBER_STAPLES, 2,
          " Beans, lentils, oats, berries, whole grains and vegetables are all high in fiber."));
      }
    }
  }

  // Weekly average over the 7 days ending on the viewed day, counting only
  // days with something logged. Days off don't count.
  if (target) {
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = shift(date, -i);
      if (byDay[d] > 0 && !daysOff.has(d)) days.push(byDay[d]);
    }
    if (days.length >= 3) {
      const avg = days.reduce((a, b) => a + b, 0) / days.length;
      // Just the number: these days don't include workout calories, so
      // comparing them to the target would be unfair.
      tips.push({
        kind: "info",
        text: `Last 7 days: about ${fmt(avg)} calories eaten a day, on the ${days.length} days you logged.`,
      });
    } else if (isToday) {
      tips.push({ kind: "info", text: "Log a few more days and I'll show your weekly average." });
    }
  }

  // Logging streak (today only). A day off doesn't break it or add to it.
  if (isToday) {
    const loggedToday = byDay[date] > 0;
    let n = 0;
    for (let d = loggedToday ? date : shift(date, -1); byDay[d] > 0 || daysOff.has(d); d = shift(d, -1)) if (!daysOff.has(d)) n++;
    if (n >= 2) {
      tips.push(
        loggedToday
          ? { kind: "good", text: `${n} days logged in a row.` }
          : { kind: "tip", text: `${n} days logged in a row. Log today to keep it going.` }
      );
    }
  }

  return tips;
}

// "46 g protein to go, 81 calories left." plus foods to tap.
function nutrientTip(key, need, left, isToday, foods, staples, min, generic) {
  if (!isToday) return { kind: "tip", text: `${fmt(need)} g ${key} short.` };
  const head = left != null && left > 0 ? `${fmt(need)} g ${key} to go, ${fmt(left)} calories left.` : `${fmt(need)} g ${key} to go.`;
  const { fits, picks } = topUps(foods, staples, key, min, left != null ? left : Infinity);
  if (!picks.length) return { kind: "tip", text: head + generic };
  if (fits) return { kind: "tip", text: head, picks };
  const why =
    left != null && left > 0
      ? ` These are good picks for ${key}.`
      : left != null
        ? ` If you're hungry, this is a good pick.`
        : "";
  return { kind: "tip", text: head + why, picks };
}
