"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import FoodPicker from "./FoodPicker";
import { addFood, listMeals, localDate } from "../../lib/db";
import { mealToFood } from "../../lib/meals";
import { defaultAmount } from "../../lib/nutrition";

// Add food to a day: scan, search, your meals, favorites, recent, or type it in.
export default function Food() {
  const [date, setDate] = useState(null);
  const [meals, setMeals] = useState([]);
  const [initialPick, setInitialPick] = useState(null);
  const router = useRouter();

  useEffect(() => {
    setDate(new URLSearchParams(window.location.search).get("date") || localDate());
    listMeals().then(setMeals).catch(() => {});
    // A food the coach suggested, to open ready to add.
    try {
      const raw = sessionStorage.getItem("fgf-pick");
      if (raw) {
        sessionStorage.removeItem("fgf-pick");
        setInitialPick(JSON.parse(raw));
      }
    } catch {}
  }, []);

  if (!date) return <main className="screen form-screen" />;

  const isToday = date === localDate();
  const dayLabel = isToday
    ? "today"
    : new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });

  const changeDay = (d) => {
    if (!d) return;
    setDate(d);
    window.history.replaceState(null, "", d === localDate() ? "/food" : `/food?date=${d}`);
  };

  const mealList = meals.length
    ? [{ title: "Your meals", items: meals.map((m) => ({ food: mealToFood(m), ...defaultAmount(mealToFood(m)) })) }]
    : [];

  return (
    <main className="screen form-screen">
      <FoodPicker
        title="Add food"
        subtitle={
          <label className="day-pick">
            <span>Adding to {dayLabel}</span>
            <input type="date" value={date} max={localDate()} onChange={(e) => changeDay(e.target.value)} aria-label="Change the day" />
          </label>
        }
        onCancel={() => router.push(isToday ? "/today" : `/today?date=${date}`)}
        cancelLabel={`‹ Cancel`}
        extraLists={mealList}
        initialPick={initialPick}
        onSave={({ food, amount, unit, totals }) => addFood({ eaten_on: date, food, amount, unit, ...totals })}
        doneLink={<Link href={isToday ? "/today" : `/today?date=${date}`}>See {isToday ? "today" : "that day"}</Link>}
      />
    </main>
  );
}
