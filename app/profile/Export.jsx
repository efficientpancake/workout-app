"use client";

import { useState } from "react";
import { buildExport, saveFiles } from "../../lib/export";

const RANGES = [
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: null, label: "Everything" },
];

// Export your log as spreadsheet files to look at trends.
export default function Export({ target }) {
  const [days, setDays] = useState(30);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const run = async () => {
    setBusy(true);
    setMessage("");
    try {
      const r = await buildExport(days, target);
      if (!r.foodCount) {
        setMessage("Nothing logged in that time yet.");
      } else {
        const how = await saveFiles(r.files);
        if (how !== "cancelled") {
          setMessage(`Exported ${r.dayCount} ${r.dayCount === 1 ? "day" : "days"} and ${r.foodCount} foods, ${r.from} to ${r.to}.`);
        }
      }
    } catch (e) {
      setMessage(`Couldn't export (${e.message}). Try again.`);
    }
    setBusy(false);
  };

  return (
    <section className="card export-card">
      <h2>Export your data</h2>
      <p className="muted small">
        Three spreadsheet files: daily totals (calories eaten, exercise, net, nutrients), every food you logged, and the foods you eat
        most. They open in Numbers, Excel or Google Sheets.
      </p>
      <div className="seg">
        {RANGES.map((r) => (
          <button key={r.label} type="button" className={days === r.days ? "on" : ""} onClick={() => setDays(r.days)}>
            {r.label}
          </button>
        ))}
      </div>
      <button type="button" className="btn go big" onClick={run} disabled={busy}>
        {busy ? "Getting your data..." : "Export"}
      </button>
      {message && <p className="muted small">{message}</p>}
    </section>
  );
}
