// Export your log as spreadsheet files (CSV, which Numbers, Excel and Google
// Sheets all open), to look at trends:
//   daily totals   one row per day: calories eaten, exercise, net, nutrients
//   every food     one row per thing you logged
//   top foods      what you eat most, and how many calories it adds up to
import { listActivities, listDaysOff, listFoodBetween, localDate } from "./db";
import { describeAmount } from "./nutrition";

const EVERYTHING = "2000-01-01";

function shift(date, days) {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + days);
  return localDate(d);
}

// A CSV cell: quoted when it has a comma, quote or line break.
const cell = (v) => {
  if (v == null) return "";
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const toCsv = (rows) => rows.map((r) => r.map(cell).join(",")).join("\n") + "\n";
const num = (v) => (v == null || v === "" || isNaN(Number(v)) ? null : Number(v));
const r1 = (v) => Math.round(v * 10) / 10;
const weekday = (date) => new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { weekday: "short" });
const timeOf = (iso) => (iso ? new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "");

// Builds the three files for the last `days` days (or everything).
export async function buildExport(days, target) {
  const to = localDate();
  const from = days ? shift(to, -(days - 1)) : EVERYTHING;
  const [food, moves, daysOff] = await Promise.all([listFoodBetween(from, to), listActivities(from, to), listDaysOff()]);

  // Daily totals.
  const byDay = new Map();
  const day = (d) => {
    if (!byDay.has(d))
      byDay.set(d, { eaten: 0, burned: 0, protein: 0, carbs: 0, sugar: 0, fat: 0, fiber: 0, salt: 0, foods: 0, exercise: [] });
    return byDay.get(d);
  };
  for (const e of food) {
    const t = day(e.eaten_on);
    t.eaten += num(e.calories) || 0;
    for (const k of ["protein", "carbs", "sugar", "fat", "fiber", "salt"]) t[k] += num(e[k]) || 0;
    if (e.food?.source !== "supplement") t.foods++;
  }
  for (const m of moves) {
    const t = day(m.done_on);
    t.burned += num(m.calories) || 0;
    t.exercise.push(m.name);
  }
  for (const d of daysOff) if (d >= from && d <= to) day(d);
  const daily = [
    [
      "Date", "Day", "Calories eaten", "Exercise calories", "Net calories", "Target (today's)",
      "Protein (g)", "Carbs (g)", "Sugar (g)", "Fat (g)", "Fiber (g)", "Salt (g)", "Foods logged", "Exercise", "Day off",
    ],
    ...[...byDay.keys()].sort().map((d) => {
      const t = byDay.get(d);
      // A day off is left blank, so it doesn't pull averages down.
      if (daysOff.has(d)) return [d, weekday(d), ...Array(11).fill(""), t.exercise.join("; "), "Yes"];
      return [
        d, weekday(d), Math.round(t.eaten), Math.round(t.burned), Math.round(t.eaten - t.burned), target || "",
        r1(t.protein), r1(t.carbs), r1(t.sugar), r1(t.fat), r1(t.fiber), r1(t.salt), t.foods, t.exercise.join("; "), "",
      ];
    }),
  ];

  // Every food.
  const foods = [
    ["Date", "Day", "Time logged", "Food", "Brand", "Amount", "Calories", "Protein (g)", "Carbs (g)", "Sugar (g)", "Fat (g)", "Fiber (g)", "Salt (g)", "Type"],
    ...food.map((e) => [
      e.eaten_on, weekday(e.eaten_on), timeOf(e.created_at), e.food?.name, e.food?.brand,
      e.food ? describeAmount(e.food, e.amount, e.unit) : "",
      num(e.calories) == null ? "" : Math.round(e.calories), num(e.protein), num(e.carbs), num(e.sugar), num(e.fat), num(e.fiber), num(e.salt),
      e.food?.source === "supplement" ? "Supplement" : "Food",
    ]),
  ];

  // What you eat most.
  const counts = new Map();
  for (const e of food) {
    if (e.food?.source === "supplement") continue;
    const name = e.food?.name || "Unknown";
    const c = counts.get(name) || { times: 0, calories: 0, protein: 0, days: new Set() };
    c.times++;
    c.calories += num(e.calories) || 0;
    c.protein += num(e.protein) || 0;
    c.days.add(e.eaten_on);
    counts.set(name, c);
  }
  const top = [
    ["Food", "Times logged", "Days eaten", "Total calories", "Average calories each time", "Total protein (g)"],
    ...[...counts.entries()]
      .sort((a, b) => b[1].times - a[1].times || b[1].calories - a[1].calories)
      .map(([name, c]) => [name, c.times, c.days.size, Math.round(c.calories), Math.round(c.calories / c.times), r1(c.protein)]),
  ];

  const tag = days ? `last-${days}-days` : "all";
  return {
    from: [...byDay.keys()].sort()[0] || from,
    to,
    dayCount: byDay.size,
    foodCount: food.length,
    files: [
      { name: `fifth-gear-daily-totals-${tag}-${to}.csv`, csv: toCsv(daily) },
      { name: `fifth-gear-every-food-${tag}-${to}.csv`, csv: toCsv(foods) },
      { name: `fifth-gear-top-foods-${tag}-${to}.csv`, csv: toCsv(top) },
    ],
  };
}

// On iPhone, opens the share sheet (Save to Files, AirDrop, Mail...). On a
// computer, downloads the files.
export async function saveFiles(files) {
  const asFiles = files.map((f) => new File([f.csv], f.name, { type: "text/csv" }));
  if (navigator.canShare?.({ files: asFiles })) {
    try {
      await navigator.share({ files: asFiles, title: "Fifth Gear export" });
      return "shared";
    } catch (e) {
      if (e?.name === "AbortError") return "cancelled";
    }
  }
  for (const f of asFiles) {
    const url = URL.createObjectURL(f);
    const a = document.createElement("a");
    a.href = url;
    a.download = f.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    await new Promise((r) => setTimeout(r, 300));
  }
  return "downloaded";
}
