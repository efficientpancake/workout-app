"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Scanner from "./Scanner";
import AddFood from "./AddFood";
import ManualFood from "./ManualFood";
import PhotoLabel from "./PhotoLabel";
import MealPhoto from "./MealPhoto";
import { mealToFood } from "../../lib/meals";
import { addFavorite, foodKey, listFavorites, recentFoods, removeFavorite } from "../../lib/db";
import {
  defaultAmount,
  describeAmount,
  lookupBarcode,
  lookupOnline,
  searchFoods,
  servingWord,
  totalsFor,
} from "../../lib/nutrition";

// Find a food and pick how much: scan, search, your meals, favorites, recent,
// or type it in. Used by the Food tab (log it), and the Plan tab (add it to a
// meal or a day). onSave({ food, amount, unit, totals }) does the saving.
export default function FoodPicker({
  title,
  subtitle,
  onSave,
  onCancel,
  cancelLabel = "Back",
  extraLists = [],
  excludeMeals = false,
  addLabel = "Add",
  doneLink = null,
  initialPick = null,
}) {
  const [view, setView] = useState("list");
  const [picked, setPicked] = useState(null); // { food, initial }
  const [manualBarcode, setManualBarcode] = useState(null);
  const [recent, setRecent] = useState([]);
  const [favorites, setFavorites] = useState([]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState("");
  const [looking, setLooking] = useState(false);
  const [scanName, setScanName] = useState(null); // name the barcode had, without nutrition
  const [scanNote, setScanNote] = useState(null); // { code, text, looking } after a scan
  const [pickCount, setPickCount] = useState(0);
  const [mealFiles, setMealFiles] = useState(null);
  const [mealNote, setMealNote] = useState("");
  const mealInput = useRef(null);

  const keep = (list) => (excludeMeals ? list.filter((it) => it.food.source !== "meal") : list);

  useEffect(() => {
    recentFoods().then((r) => setRecent(r.filter((x) => x.food.source !== "supplement"))).catch(() => {});
    listFavorites().then(setFavorites).catch(() => {});
  }, []);

  const favByKey = new Map(favorites.map((f) => [foodKey(f.food), f]));

  // Star or unstar. A new favorite keeps the amount you used last time.
  const toggleFavorite = async (item) => {
    const existing = favByKey.get(foodKey(item.food));
    try {
      if (existing) await removeFavorite(existing.id);
      else {
        const { amount, unit } = item.amount ? item : defaultAmount(item.food);
        await addFavorite(item.food, amount, unit);
      }
      setFavorites(await listFavorites());
    } catch (e) {
      setStatus(e.message);
    }
  };

  const doSave = async (food, amount, unit) => {
    await onSave({ food, amount, unit, totals: totalsFor(food, amount, unit) });
    setAdded(`Added ${food.name}, ${describeAmount(food, amount, unit)}.`);
    recentFoods().then((r) => setRecent(r.filter((x) => x.food.source !== "supplement"))).catch(() => {});
  };

  // One tap: use your usual amount.
  const quickAdd = async (item) => {
    try {
      await doSave(item.food, item.amount, item.unit);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setStatus(e.message);
    }
  };

  const pick = (food, initial = defaultAmount(food)) => {
    setPicked({ food, initial });
    setPickCount((n) => n + 1);
    setAdded("");
    setView("add");
    setStatus("");
  };

  useEffect(() => {
    if (initialPick) pick(initialPick.food, { amount: initialPick.amount, unit: initialPick.unit });
  }, [initialPick]);

  // After a scan the result shows right under the Scan button, so it's never
  // missed: the food, or what to do when the databases don't have it.
  const onCode = useCallback(async (code) => {
    setView("list");
    setStatus("");
    setScanName(null);
    setScanNote({ code, text: "Looking up that barcode...", looking: true });
    window.scrollTo({ top: 0 });
    try {
      const r = await lookupBarcode(code);
      if (r.food) {
        setScanNote(null);
        pick(r.food);
      } else {
        setManualBarcode(code);
        setScanName(r.noCalories ? r.name || null : null);
        setScanNote({
          code,
          text: r.usdaBusy
            ? `${r.noCalories ? `Found ${r.name || "it"}, but with no calorie info` : "That barcode isn't in Open Food Facts"}, and the USDA database is busy. Wait a minute and scan again.`
            : r.noCalories
              ? `Found ${r.name || "it"}, but with no calorie info.`
              : "That barcode isn't in either food database yet.",
        });
      }
    } catch (e) {
      setScanNote({ code, text: e.message, failed: true });
    }
  }, []);

  const search = async (e) => {
    e.preventDefault();
    if (!query.trim()) return;
    setStatus("Searching...");
    setResults(null);
    try {
      const r = await searchFoods(query.trim());
      setResults(r);
      setStatus(
        r.dishes.length || r.packaged.length ? r.trouble : "Nothing in the free food databases. Look it up online, describe it, or add it yourself."
      );
    } catch (err) {
      setStatus(err.message);
    }
  };

  // Ask the app to find the label online (a few cents each time).
  const lookOnline = async () => {
    const q = query.trim();
    if (!q) return;
    setLooking(true);
    setStatus("Looking it up online. This takes about 20 seconds...");
    try {
      const r = await lookupOnline(q);
      if (r.found) pick(r.food);
      else setStatus(`Couldn't find a nutrition label for "${q}" online. Try adding the brand, or add it yourself.`);
    } catch (err) {
      setStatus(err.message);
    }
    setLooking(false);
  };

  const save = async ({ amount, unit, name, food: chosen }) => {
    setBusy(true);
    try {
      const base = chosen || picked.food;
      const food = name && name !== base.name ? { ...base, name } : base;
      await doSave(food, amount, unit);
      setPicked(null);
      setManualBarcode(null);
      setScanName(null);
      setScanNote(null);
      setView("list");
      setStatus("");
    } catch (err) {
      setStatus(err.message);
    }
    setBusy(false);
  };

  if (view === "scan") {
    return (
      <>
        <div className="run-head">
          <button className="link-btn plain-left" onClick={() => setView("list")}>Back</button>
        </div>
        <h1 className="run-title">Scan a barcode</h1>
        <Scanner onCode={onCode} />
      </>
    );
  }

  if (view === "add" && picked) {
    return (
      <>
        <AddFood
          key={pickCount}
          food={picked.food}
          photo={
            picked.food.source !== "meal" && (
            <PhotoLabel
              label={picked.food.source === "photo" ? "Take the photo again" : "Numbers look wrong? Use a photo of the label"}
              className="link-btn plain"
              hint={picked.food.name === "Unnamed food" ? "" : picked.food.name}
              barcode={picked.food.barcode}
              onFood={(food) =>
                pick({
                  ...food,
                  name: food.name && food.name !== "Unnamed food" ? food.name : picked.food.name,
                  brand: food.brand || picked.food.brand,
                  barcode: picked.food.barcode || food.barcode,
                })
              }
            />
            )
          }
          initial={picked.initial}
          busy={busy}
          addLabel={addLabel}
          onAdd={save}
          onCancel={() => {
            setPicked(null);
            setView("list");
          }}
        />
        {status && <p className="error">{status}</p>}
      </>
    );
  }

  if (view === "meal" && mealFiles) {
    return (
      <MealPhoto
        files={mealFiles}
        initialNote={mealNote}
        onCancel={() => {
          setMealFiles(null);
          setView("list");
        }}
        onSaveMeal={
          excludeMeals
            ? null
            : (meal) => {
                setMealFiles(null);
                pick(mealToFood(meal));
                setAdded(`Saved ${meal.name} to Your meals.`);
              }
        }
        onAdd={async (list) => {
          for (const it of list) await onSave({ ...it, totals: totalsFor(it.food, it.amount, it.unit) });
          setAdded(`Added ${list.map((it) => it.food.name).join(", ")}.`);
          recentFoods().then((r) => setRecent(r.filter((x) => x.food.source !== "supplement"))).catch(() => {});
          setMealFiles(null);
          setView("list");
          window.scrollTo({ top: 0 });
        }}
      />
    );
  }

  if (view === "manual") {
    return (
      <ManualFood
        barcode={manualBarcode}
        photo={<PhotoLabel label="Fill it in from a photo of the label" hint={scanName || ""} barcode={manualBarcode} onFood={(food) => pick(food)} />}
        onDone={(food) => pick(food, { amount: 1, unit: "serving" })}
        onCancel={() => setView("list")}
      />
    );
  }

  const favs = keep(favorites);
  const recents = keep(recent).filter((r) => !favByKey.has(foodKey(r.food)));

  return (
    <>
      {onCancel && (
        <div className="run-head">
          <button className="link-btn plain-left" onClick={onCancel}>{cancelLabel}</button>
        </div>
      )}
      <h1 className="run-title">{title}</h1>
      {subtitle && <p className="muted">{subtitle}</p>}

      {added && (
        <p className="success">
          {added} {doneLink}
        </p>
      )}

      <button className="btn go big scan-btn" onClick={() => { setAdded(""); setScanNote(null); setView("scan"); }}>
        {scanNote && !scanNote.looking ? "Scan again" : "Scan a barcode"}
      </button>

      {scanNote && (
        <div className="card scan-note" role="status">
          <p className="scan-note-text">{scanNote.text}</p>
          <p className="muted small">Barcode {scanNote.code}. If that doesn't match the package, scan again.</p>
          {!scanNote.looking && !scanNote.failed && (
            <>
              <PhotoLabel
                label="Take a photo of the nutrition label"
                className="btn go big"
                hint={scanName || ""}
                barcode={scanNote.code}
                onFood={(food) => {
                  setScanNote(null);
                  pick(food);
                }}
              />
              <button className="link-btn plain" onClick={() => { setScanNote(null); setView("manual"); }}>
                Or type in the numbers yourself
              </button>
            </>
          )}
        </div>
      )}

      <input
        ref={mealInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files?.length) {
            setMealFiles([...e.target.files]);
            setMealNote("");
            setAdded("");
            setView("meal");
          }
          e.target.value = "";
        }}
      />
      <button
        className="btn big photo-btn"
        onClick={() => {
          setMealFiles([]);
          setMealNote("");
          setAdded("");
          setView("meal");
        }}
      >
        Describe what you ate
      </button>
      <div className="photo-row">
        <button className="btn big photo-btn" onClick={() => mealInput.current?.click()}>
          Photo of your meal
        </button>
        <PhotoLabel
          label="Photo of a label"
          className={`btn big photo-btn ${manualBarcode ? "go" : ""}`}
          hint={scanName || query.trim()}
          barcode={manualBarcode}
          onFood={(food) => pick(food)}
        />
      </div>
      <p className="muted small photo-note">
        Describe it in your own words ("one large poached egg"), or use a photo. A label photo gets you the exact numbers; a meal
        photo or a description gets you an estimate. You check everything before it's saved.
      </p>

      <form className="row" onSubmit={search}>
        <input
          type="search"
          placeholder="Search foods, e.g. Fuel granola"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button className="btn small-btn" disabled={!query.trim()}>Search</button>
      </form>

      {status && <p className="muted">{status}</p>}

      {results && (
        <>
          <button className="btn big look-online" onClick={lookOnline} disabled={looking}>
            {looking ? "Looking it up..." : `Not here? Look up "${query.trim()}" online`}
          </button>
          <button
            className="link-btn plain"
            onClick={() => {
              setMealFiles([]);
              setMealNote(query.trim());
              setView("meal");
            }}
          >
            Or describe it, with how much you had
          </button>
          <FoodList
            title="Dishes and basic foods"
            items={results.dishes.map((food) => ({ food }))}
            onPick={(it) => pick(it.food)}
          />
          <FoodList
            title="Packaged foods"
            items={results.packaged.map((food) => ({ food }))}
            onPick={(it) => pick(it.food)}
          />
        </>
      )}

      {!results &&
        extraLists.map((l) => (
          <FoodList
            key={l.title}
            title={l.title}
            items={l.items}
            onPick={(it) => pick(it.food, { amount: it.amount, unit: it.unit })}
            onQuick={quickAdd}
          />
        ))}

      {!results && favs.length > 0 && (
        <FoodList
          title="Favorites"
          items={favs}
          onPick={(it) => pick(it.food, { amount: it.amount, unit: it.unit })}
          onQuick={quickAdd}
          isFav={() => true}
          onStar={toggleFavorite}
        />
      )}

      {!results && recents.length > 0 && (
        <FoodList
          title="Recent"
          items={recents}
          onPick={(it) => pick(it.food, { amount: it.amount, unit: it.unit })}
          onQuick={quickAdd}
          isFav={() => false}
          onStar={toggleFavorite}
        />
      )}

      {!results && favorites.length === 0 && recent.length > 0 && (
        <p className="muted small">Tap the star on a food you have often to keep it at the top.</p>
      )}

      <button className="link-btn plain" onClick={() => { setAdded(""); setView("manual"); }}>
        Can't find it? Add it yourself
      </button>
    </>
  );
}

// A list of foods. Tap a food to choose the amount. Lists with onQuick get a
// one-tap Add that uses the usual amount; lists with onStar get a star.
function FoodList({ title, items, onPick, onQuick, isFav, onStar }) {
  if (!items.length) return null;
  return (
    <>
      <p className="list-title">{title}</p>
      <ul className="food-list">
        {items.map((it, i) => {
          const usual = it.amount != null ? totalsFor(it.food, it.amount, it.unit).calories : null;
          const info = onQuick
            ? [it.food.brand, describeAmount(it.food, it.amount, it.unit), usual != null && `${usual} cal`]
            : [
                it.food.brand,
                it.food.nutrients.kcal != null &&
                  (servingWord(it.food, 1)
                    ? `${totalsFor(it.food, 1, "serving").calories} cal per ${servingWord(it.food, 1)}`
                    : `${Math.round(it.food.nutrients.kcal)} cal ${it.food.basis === "per100g" ? "per 100 g" : "per serving"}`),
              ];
          return (
            <li key={`${foodKey(it.food)}-${i}`} className={onQuick ? "with-actions" : ""}>
              <button className="fl-main" onClick={() => onPick(it)}>
                <span className="fl-name">{it.food.name}</span>
                <span className="muted small">{info.filter(Boolean).join(" · ")}</span>
              </button>
              {onStar && (
                <button
                  className={`star ${isFav(it) ? "on" : ""}`}
                  onClick={() => onStar(it)}
                  aria-label={isFav(it) ? `Remove ${it.food.name} from favorites` : `Add ${it.food.name} to favorites`}
                >
                  {isFav(it) ? "★" : "☆"}
                </button>
              )}
              {onQuick && (
                <button className="quick-add" onClick={() => onQuick(it)} aria-label={`Add ${it.food.name}`}>
                  Add
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
