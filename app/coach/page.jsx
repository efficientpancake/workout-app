"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { caloriesByDay, getProfile, listActivities, listDaysOff, listFood, listMeals, localDate } from "../../lib/db";
import { describeAmount } from "../../lib/nutrition";
import { mealTotals, shiftDate } from "../../lib/meals";
import { targetValue } from "../../lib/targets";
import { nutrientRows } from "../today/Nutrients";

// Talk your day through with the coach. It sees today's log, your targets,
// your last week and your saved meals. The conversation stays on this phone
// and starts fresh each day.
const QUICK = [
  "What should I eat next?",
  "I'm hungry but almost at my target",
  "How did I do today?",
  "Plan my dinner",
];

const QUICK_OFF = ["Give me an easy dinner idea", "What's a good way to recover today?"];

const STORE = "fgf-coach";
const sum = (rows, key) => rows.reduce((a, r) => a + (Number(r[key]) || 0), 0);
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);

function loadChat(date) {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || "null");
    if (saved?.date === date && Array.isArray(saved.messages)) return saved.messages;
  } catch {}
  return [];
}

function saveChat(date, messages) {
  try {
    localStorage.setItem(STORE, JSON.stringify({ date, messages }));
  } catch {}
}

// Everything the coach knows, built fresh for each message.
function buildContext({ profile, entries, byDay, moves, meals, daysOff, date }) {
  const eaten = Math.round(sum(entries, "calories"));
  const burned = Math.round(sum(moves, "calories"));
  const target = profile?.calorie_target ?? null;
  const last7 = [];
  for (let i = 1; i <= 7; i++) {
    const d = shiftDate(date, -i);
    if (byDay[d] > 0 && !daysOff.has(d)) last7.push({ date: d, calories: Math.round(byDay[d]) });
  }
  const now = { today: date, timeNow: new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) };
  // On a day off the coach gets no numbers for today at all.
  if (daysOff.has(date)) {
    return {
      ...now,
      dayOff: true,
      exerciseToday: moves.map((m) => ({ name: m.name, minutes: m.minutes })),
      savedMeals: meals.map((m) => ({ name: m.name })),
    };
  }
  return {
    ...now,
    targets: {
      calories: target,
      protein_g: targetValue(profile, "protein"),
      fiber_g: targetValue(profile, "fiber"),
    },
    eatenToday: {
      calories: eaten,
      protein_g: r1(sum(entries, "protein")),
      carbs_g: r1(sum(entries, "carbs")),
      sugar_g: r1(sum(entries, "sugar")),
      fat_g: r1(sum(entries, "fat")),
      fiber_g: r1(sum(entries, "fiber")),
    },
    caloriesBurnedToday: burned,
    caloriesLeft: target != null ? target - eaten + burned : null,
    // UK daily targets (minimums to reach, maximums to stay under). amount
    // null means today's foods have no data for it, not zero.
    nutrientTargetsUK: profile
      ? nutrientRows(profile, entries).map((r) => ({
          name: r.label,
          kind: r.kind === "min" ? "minimum" : "maximum",
          target: r.target,
          unit: r.unit,
          amountToday: r.amount == null ? null : Math.round(r.amount * 10) / 10,
          status: r.status,
          itemsWithoutData: r.unknown,
        }))
      : [],
    nutrientNote: "Sugar is total sugars from labels, compared to the UK free-sugars limit, so it reads high. Vitamin D: UK advice is a 10 µg daily supplement.",
    foodsToday: entries.map((e) => ({
      supplement: e.food.source === "supplement" || undefined,
      name: e.food.name,
      amount: describeAmount(e.food, e.amount, e.unit),
      calories: Math.round(e.calories || 0),
      protein_g: r1(e.protein),
      carbs_g: r1(e.carbs),
      fat_g: r1(e.fat),
      fiber_g: r1(e.fiber),
    })),
    exerciseToday: moves.map((m) => ({ name: m.name, minutes: m.minutes, caloriesBurnedEstimate: m.calories || null })),
    exerciseNote: "Calories burned from exercise are hers to eat: caloriesLeft = target - eaten + burned. Eating them is the point of working out. Burn numbers are estimates.",
    last7DaysCalories: last7,
    savedMeals: meals.map((m) => {
      const p = mealTotals(m).perServing;
      return { name: m.name, perServing: { calories: p.calories, protein_g: p.protein, carbs_g: p.carbs, fat_g: p.fat, fiber_g: p.fiber } };
    }),
  };
}

function greeting(ctx) {
  if (ctx.dayOff) return "You're taking today off from tracking. Enjoy it. I'm here if you want to talk.";
  const left = ctx.caloriesLeft;
  const proteinToGo = ctx.targets.protein_g != null ? Math.max(0, Math.round(ctx.targets.protein_g - ctx.eatenToday.protein_g)) : null;
  const parts = [];
  if (left != null && left > 0) parts.push(`${left.toLocaleString()} calories left`);
  if (proteinToGo) parts.push(`${proteinToGo} g protein to go`);
  return parts.length ? `I can see today's log. ${parts.join(", ")}. What's on your mind?` : "I can see today's log. What's on your mind?";
}

async function askCoach(messages, context) {
  const res = await fetch("/api/coach", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages, context }),
  });
  const data = await res.json().catch(() => null);
  if (!data) throw new Error(`The coach took too long to answer (${res.status}). Try again.`);
  if (data.error === "nokey") throw new Error("The coach isn't set up yet. It needs an Anthropic API key in Vercel, then a redeploy.");
  if (data.error === "badkey") throw new Error("Anthropic didn't accept the API key in Vercel. Check it was pasted in full, then redeploy.");
  if (data.error === "credit") throw new Error("Your Anthropic account is out of credit. Add some under Billing at console.anthropic.com.");
  if (data.error === "busy") throw new Error("The coach is busy. Wait a minute and try again.");
  if (!res.ok || !data.reply) throw new Error(`The coach didn't answer (${data.detail || res.status}). Try again.`);
  return data.reply;
}

export default function Coach() {
  const [date] = useState(() => localDate());
  const [data, setData] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef(null);

  const load = async () => {
    const [profile, entries, byDay, moves, meals, daysOff] = await Promise.all([
      getProfile(),
      listFood(date),
      caloriesByDay(shiftDate(date, -7), date),
      listActivities(date, date),
      listMeals(),
      listDaysOff(),
    ]);
    const next = { profile, entries, byDay, moves, meals, daysOff };
    setData(next);
    return next;
  };

  useEffect(() => {
    setMessages(loadChat(date));
    load().catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, thinking]);

  const send = async (text) => {
    const t = text.trim();
    if (!t || thinking) return;
    setError("");
    const next = [...messages, { role: "user", text: t }];
    setMessages(next);
    saveChat(date, next);
    setDraft("");
    setThinking(true);
    try {
      // Fresh numbers each time, in case you logged something since.
      const fresh = await load().catch(() => data);
      const reply = await askCoach(next, buildContext({ ...fresh, date }));
      const done = [...next, { role: "assistant", text: reply }];
      setMessages(done);
      saveChat(date, done);
    } catch (e) {
      setError(e.message);
    }
    setThinking(false);
  };

  const ctx = data ? buildContext({ ...data, date }) : null;

  return (
    <main className="screen form-screen coach-chat">
      <Link className="link-btn plain-left back-link" href="/today">
        ‹ Today
      </Link>
      <h1 className="run-title">Coach</h1>

      <div className="chat-log" aria-live="polite">
        {ctx && <p className="bubble coach-bubble">{greeting(ctx)}</p>}
        {messages.map((m, i) =>
          m.role === "user" ? (
            <p key={i} className="bubble me-bubble">
              {m.text}
            </p>
          ) : (
            <div key={i} className="coach-reply">
              <p className="bubble coach-bubble">{m.text}</p>
              <CopyButton text={m.text} />
            </div>
          )
        )}
        {thinking && <p className="bubble coach-bubble thinking">Thinking...</p>}
        <div ref={endRef} />
      </div>

      {error && <p className="error">{error}</p>}

      <div className="quick-asks">
        {(ctx?.dayOff ? QUICK_OFF : QUICK).map((q) => (
          <button key={q} className="quick-ask" disabled={thinking || !data} onClick={() => send(q)}>
            {q}
          </button>
        ))}
      </div>

      <form
        className="chat-form"
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
      >
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(draft);
            }
          }}
          placeholder="Ask anything about food or your day"
          rows={2}
          aria-label="Message the coach"
        />
        <button className="btn go send-btn" disabled={thinking || !draft.trim() || !data}>
          Send
        </button>
      </form>

      <p className="muted small chat-note">Your food log is sent to Anthropic to answer. About 1 cent a message.</p>
    </main>
  );
}

// Copies a coach reply. Long-press selecting works too, but this is one tap.
function CopyButton({ text }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Older browsers: copy through a hidden text box.
      const box = document.createElement("textarea");
      box.value = text;
      box.setAttribute("readonly", "");
      box.style.position = "fixed";
      box.style.opacity = "0";
      document.body.appendChild(box);
      box.select();
      document.execCommand("copy");
      box.remove();
    }
    setDone(true);
    setTimeout(() => setDone(false), 2000);
  };
  return (
    <button type="button" className="copy-btn" onClick={copy} aria-live="polite">
      {done ? "Copied" : "Copy"}
    </button>
  );
}
