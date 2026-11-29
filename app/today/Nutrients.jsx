"use client";

import { useState } from "react";
import Link from "next/link";
import { dayNutrients } from "../../lib/nutrition";
import { DISCLAIMER, GROUPS, statusOf, targetsFor } from "../../lib/targets";

// Every UK target for the day: what you've met, what's below the minimum,
// what's over the limit, and what today's foods have no data for.
export const fmtAmount = (v) => (v == null ? "?" : v >= 100 ? Math.round(v).toLocaleString() : String(Math.round(v * 10) / 10));

export function nutrientRows(profile, entries) {
  const totals = dayNutrients(entries);
  return targetsFor(profile).map((t) => {
    const d = totals[t.key];
    // Nothing logged yet counts as 0, not unknown.
    const amount = entries.length === 0 ? 0 : d.amount;
    return { ...t, amount, known: d.known, unknown: d.unknown, status: statusOf(t, amount) };
  });
}

const STATUS_TEXT = { below: "Below minimum", met: "Met", over: "Over limit", "soft-over": "Over (total sugars)", unknown: "Unknown" };

export default function Nutrients({ profile, entries, isToday, onLogVitaminD, vitaminDLogged }) {
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState(null);
  const rows = nutrientRows(profile, entries);

  const below = rows.filter((r) => r.status === "below");
  const over = rows.filter((r) => r.status === "over");
  const unknown = rows.filter((r) => r.status === "unknown");
  const vitD = rows.find((r) => r.key === "vitD");

  return (
    <section className="card nutrients">
      <h2>Nutrients</h2>

      {entries.length === 0 ? (
        <p className="muted">Log some food and this shows which UK targets you've met.</p>
      ) : (
        <ul className="nutrient-summary">
          {over.length > 0 && (
            <li className="over">
              <strong>Over the limit:</strong> {over.map((r) => r.label).join(", ")}
            </li>
          )}
          {below.length > 0 && (
            <li className="below">
              <strong>Below the minimum:</strong> {below.map((r) => r.label).join(", ")}
            </li>
          )}
          {unknown.length > 0 && (
            <li className="unknown">
              <strong>No data from {isToday ? "today's" : "this day's"} foods:</strong> {unknown.map((r) => r.label).join(", ")}
            </li>
          )}
          {!over.length && !below.length && !unknown.length && <li className="met">Every target met.</li>}
        </ul>
      )}

      {vitD && vitD.status !== "met" && (
        <div className="vitd-note">
          <p>UK advice: take a 10 µg vitamin D supplement every day, especially October to March. It's hard to get from food alone.</p>
          {isToday && !vitaminDLogged && (
            <button className="btn small-btn go" onClick={onLogVitaminD}>
              Log vitamin D, 10 µg
            </button>
          )}
        </div>
      )}

      <button className="link-btn plain-left nutrients-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {open ? "Hide the full list" : "Show all nutrients"}
      </button>

      {open &&
        GROUPS.map((g) => (
          <div key={g} className="nutrient-group">
            <h3>{g}</h3>
            <ul className="nutrient-rows">
              {rows
                .filter((r) => r.group === g)
                .map((r) => (
                  <li key={r.key} className={r.status}>
                    <div className="nr-top">
                      <span className="nr-name">
                        {r.label}
                        <span className="nr-kind">{r.kind === "min" ? "min" : "max"}</span>
                        {r.info && (
                          <button
                            className="nr-info"
                            onClick={() => setInfo(info === r.key ? null : r.key)}
                            aria-expanded={info === r.key}
                            aria-label={`About ${r.label}`}
                          >
                            i
                          </button>
                        )}
                      </span>
                      <span className="nr-nums">
                        {r.status === "unknown" ? (
                          "Unknown"
                        ) : (
                          <>
                            {fmtAmount(r.amount)} / {fmtAmount(r.target)} {r.unit}
                            <span className="nr-pct">{Math.round((r.amount / r.target) * 100)}%</span>
                          </>
                        )}
                      </span>
                    </div>
                    <div className="nr-track" role="img" aria-label={`${r.label}: ${STATUS_TEXT[r.status]}`}>
                      {r.status !== "unknown" && <span style={{ width: `${Math.min(100, (r.amount / r.target) * 100)}%` }} />}
                    </div>
                    {r.unknown > 0 && r.known > 0 && (
                      <p className="nr-partial">
                        Only {r.known} of {r.known + r.unknown} items have data, so this may be higher.
                      </p>
                    )}
                    {info === r.key && <p className="nr-infotext">{r.info}</p>}
                  </li>
                ))}
            </ul>
          </div>
        ))}

      <p className="muted small nutrients-foot">
        {DISCLAIMER} <Link href="/targets">About these targets</Link>
      </p>
    </section>
  );
}
