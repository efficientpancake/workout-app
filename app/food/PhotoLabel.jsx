"use client";

import { useRef, useState } from "react";
import { readLabelPhotos } from "../../lib/nutrition";

// "Take a photo of the label": pick or take up to 3 photos, Claude reads the
// numbers, and onFood(food) gets them. Used on every Add food screen and on
// Edit. hint and barcode help it name the food.
export default function PhotoLabel({ onFood, hint = "", barcode = null, label = "Take a photo of the label", className = "btn big photo-btn" }) {
  const input = useRef(null);
  const [reading, setReading] = useState(false);
  const [status, setStatus] = useState("");

  const read = async (files) => {
    if (!files?.length) return;
    setReading(true);
    setStatus("Reading the label. This takes about 10 seconds...");
    try {
      const r = await readLabelPhotos(files, { name: hint, barcode });
      if (r.found) {
        setStatus("");
        onFood(r.food);
      } else {
        setStatus("Couldn't read a nutrition label in that photo. Try again closer up, with the label flat and in good light.");
      }
    } catch (err) {
      setStatus(err.message);
    }
    setReading(false);
    if (input.current) input.current.value = "";
  };

  return (
    <>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => read(e.target.files)} />
      <button type="button" className={className} disabled={reading} onClick={() => input.current?.click()}>
        {reading ? "Reading the label..." : label}
      </button>
      {status && <p className="muted small">{status}</p>}
    </>
  );
}
