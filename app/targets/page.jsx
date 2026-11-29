"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getProfile } from "../../lib/db";
import { DISCLAIMER, ENERGY, GROUPS, REFERENCE_KCAL, SCALE_WITH_CALORIES, SOURCES, ageOf, targetsFor } from "../../lib/targets";
import { fmtAmount } from "../today/Nutrients";

// Where every target comes from: the number for you, what it's based on,
// and the source.
export default function Targets() {
  const [profile, setProfile] = useState(undefined);

  useEffect(() => {
    getProfile()
      .then(setProfile)
      .catch(() => setProfile(null));
  }, []);

  if (profile === undefined) return <main className="screen" />;

  const rows = targetsFor(profile);
  const age = ageOf(profile);
  const kcal = profile?.calorie_target || REFERENCE_KCAL;
  const source = (id) => SOURCES[id];

  return (
    <main className="screen form-screen targets-page">
      <Link className="link-btn plain-left back-link" href="/today">
        ‹ Today
      </Link>
      <h1 className="run-title">About these targets</h1>

      <div className="card">
        <p>{DISCLAIMER}</p>
        <p className="muted small">
          They're the UK government's recommendations for adult women{age != null ? `, set for your age (${age})` : ""}.
          {SCALE_WITH_CALORIES &&
            ` Carbs, fat, saturated fat and sugar are set as a share of calories, so they're worked out from your ${kcal.toLocaleString()}-calorie target.`}
        </p>
      </div>

      <div className="card vitd-card">
        <h2>Vitamin D</h2>
        <p>
          Vitamin D is hard to get from food alone. UK guidance advises a 10 µg supplement every day, especially from October to March.
          Log it under Supplements on Today and it counts toward your total.
        </p>
      </div>

      <section className="card target-list">
        <h2>{ENERGY.label}</h2>
        <p className="tl-value">
          {kcal.toLocaleString()} calories <span className="muted">(your target)</span>
        </p>
        <p className="muted small">{ENERGY.basis}</p>
        <p className="muted small">
          Source: <a href={source(ENERGY.source).url} target="_blank" rel="noreferrer">{source(ENERGY.source).name}</a>
        </p>
      </section>

      {GROUPS.map((g) => (
        <section key={g} className="card target-list">
          <h2>{g}</h2>
          <ul>
            {rows
              .filter((r) => r.group === g)
              .map((r) => (
                <li key={r.key}>
                  <p className="tl-value">
                    <strong>{r.label}</strong>: {r.kind === "min" ? "at least" : "no more than"} {fmtAmount(r.target)} {r.unit}
                    <span className="nr-kind">{r.kind === "min" ? "minimum" : "maximum"}</span>
                  </p>
                  {r.basisText && <p className="muted small">{r.basisText}</p>}
                  {r.info && <p className="muted small">{r.info}</p>}
                  <p className="muted small">
                    Source: <a href={source(r.source).url} target="_blank" rel="noreferrer">{source(r.source).name}</a>
                  </p>
                </li>
              ))}
          </ul>
        </section>
      ))}

      <section className="card target-list">
        <h2>Other sources</h2>
        <p className="muted small">
          <a href={SOURCES.bnf.url} target="_blank" rel="noreferrer">{SOURCES.bnf.name}</a> summarizes these same recommendations for women.
        </p>
        <p className="muted small">
          When a food has no value for a nutrient, it counts as unknown, not zero, so your totals aren't falsely low. This is common for vitamin D, B12 and iodine.
        </p>
      </section>
    </main>
  );
}
