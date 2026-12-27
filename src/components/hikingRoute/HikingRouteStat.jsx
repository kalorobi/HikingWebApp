import { useEffect, useMemo, useState } from "react";
import "./HikingRouteStat.css";

/* ---------- Hosszszámítás (haversine, méterben) ---------- */

const EARTH_RADIUS = 6371008.8;
const toRad = (deg) => (deg * Math.PI) / 180;

function haversine([lon1, lat1], [lon2, lat2]) {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.sqrt(a));
}

function lineLength(coords = []) {
  let sum = 0;
  for (let i = 1; i < coords.length; i++) sum += haversine(coords[i - 1], coords[i]);
  return sum;
}

function geometryLength(geometry) {
  if (!geometry) return 0;
  if (geometry.type === "LineString") return lineLength(geometry.coordinates);
  if (geometry.type === "MultiLineString")
    return geometry.coordinates.reduce((s, line) => s + lineLength(line), 0);
  return 0;
}

/* ---------- Statisztika összeállítása ---------- */

// Az id lehet a feature.id-ben vagy a properties.id-ben; mindig stringként hasonlítunk.
const getId = (f) => String(f.id ?? f.properties?.id);

function computeStats(geojson) {
  const features = geojson?.features ?? [];
  const ways = new Map();
  const relations = [];

  for (const f of features) {
    const p = f.properties ?? {};
    if (p.type === "way") {
      ways.set(getId(f), {
        length: geometryLength(f.geometry),
        visited: Boolean(p.visited),
        dates: Array.isArray(p.visitedDates) ? p.visitedDates : [],
        relations: (p.relations ?? []).map(String),
      });
    } else if (p.type === "relation") {
      relations.push(f);
    }
  }

  // Összesítés: minden way csak egyszer számít
  let totalLength = 0;
  let visitedLength = 0;
  for (const w of ways.values()) {
    totalLength += w.length;
    if (w.visited) visitedLength += w.length;
  }

  // Turistaút -> way-ek: a relation saját listája + a way-ek visszahivatkozásai
  const relWays = new Map();
  for (const r of relations) {
    relWays.set(getId(r), new Set((r.properties.ways ?? []).map(String)));
  }
  for (const [wayId, w] of ways) {
    for (const relId of w.relations) relWays.get(relId)?.add(wayId);
  }

  const rows = relations.map((r) => {
    const id = getId(r);
    let length = 0;
    let visited = 0;
    let missing = 0;
    let lastVisit = null;

    for (const wayId of relWays.get(id)) {
      const w = ways.get(wayId);
      if (!w) {
        missing++;
        continue;
      }
      length += w.length;
      if (w.visited) visited += w.length;
      for (const d of w.dates) if (!lastVisit || d > lastVisit) lastVisit = d;
    }

    return {
      id,
      name: r.properties.name || `Névtelen (${id})`,
      jel: r.properties.jel || "",
      length,
      visited,
      pct: length > 0 ? (visited / length) * 100 : 0,
      wayCount: relWays.get(id).size,
      missing,
      lastVisit,
    };
  });

  return {
    totalLength,
    visitedLength,
    totalPct: totalLength > 0 ? (visitedLength / totalLength) * 100 : 0,
    wayCount: ways.size,
    rows,
  };
}

/* ---------- Metadata (GEOJSON szakasz) ---------- */

// Dátum -> yyyy-mm-dd. A már ilyen formátumú szöveget érintetlenül hagyja,
// az ISO időbélyeget helyi idő szerint alakítja át. Ha nem értelmezhető, az eredetit adja vissza.
function formatDate(value) {
  if (!value) return "–";
  const str = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return str;
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function getMetadata(geojson) {
  const meta = geojson?.metadata ?? null;
  const gpxes = (Array.isArray(meta?.gpxes) ? meta.gpxes : []).map((g, i) => ({
    key: `${g.name ?? "gpx"}-${i}`,
    name: g.name || "–",
    date: g.date ? formatDate(g.date) : "",
  }));
  return {
    hasMetadata: Boolean(meta),
    createdAt: meta?.created_at ? formatDate(meta.created_at) : null,
    gpxes,
  };
}

/* ---------- Segédek a megjelenítéshez ---------- */

const formatKm = (m) =>
  (m / 1000).toLocaleString("hu-HU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }) + " km";

const formatPct = (p) =>
  p.toLocaleString("hu-HU", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " %";

// Turistajel színe az első betű alapján (k, p, s, z)
const JEL_COLORS = { k: "#2f6fe0", p: "#d93636", s: "#e6c200", z: "#2e9e48" };
const jelColor = (jel) => JEL_COLORS[jel?.[0]?.toLowerCase()] ?? "var(--color-light)";

function ProgressBar({ pct, small = false }) {
  return (
    <div className={`ts-bar ${small ? "ts-bar--small" : ""}`}>
      <div className="ts-bar__fill" style={{ width: `${Math.min(100, pct)}%` }} />
    </div>
  );
}

// Összecsukható szakasz fejléccel
function Accordion({ title, info, open, onToggle, children }) {
  return (
    <div className="ts-accordion">
      <button
        type="button"
        className="ts-accordion__head"
        aria-expanded={open}
        onClick={onToggle}
      >
        <span className="ts-accordion__title">{title}</span>
        {info && <span className="ts-accordion__info">{info}</span>}
        <span className="ts-accordion__chevron">{open ? "▾" : "▸"}</span>
      </button>
      {open && <div className="ts-accordion__body">{children}</div>}
    </div>
  );
}

const COLUMNS = [
  { key: "jel", label: "Jel" },
  { key: "name", label: "Turistaút" },
  { key: "length", label: "Hossz", numeric: true },
  { key: "visited", label: "Bejárt", numeric: true },
  { key: "pct", label: "Arány", numeric: true },
  { key: "lastVisit", label: "Utolsó bejárás" },
];

const GPX_COLUMNS = [
  { key: "name", label: "GPX" },
  { key: "date", label: "Dátum" },
];

/* ---------- Komponens ---------- */

export default function HikingRouteStat({ geojson, onClose }) {
  const stats = useMemo(() => computeStats(geojson), [geojson]);
  const meta = useMemo(() => getMetadata(geojson), [geojson]);

  const [openTrails, setOpenTrails] = useState(false);
  const [openGeojson, setOpenGeojson] = useState(false);

  // alapértelmezett rendezés: bejárási arány szerint növekvő (a legkevésbé bejárt elöl)
  const [sort, setSort] = useState({ key: "pct", dir: 1 });
  // GPX lista: legfrissebb elöl
  const [gpxSort, setGpxSort] = useState({ key: "date", dir: -1 });

  // Esc billentyűre is bezár
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const sortedRows = useMemo(() => {
    const { key, dir } = sort;
    return [...stats.rows].sort((a, b) => {
      const va = a[key] ?? "";
      const vb = b[key] ?? "";
      const cmp =
        typeof va === "number" && typeof vb === "number"
          ? va - vb
          : String(va).localeCompare(String(vb), "hu");
      if (cmp !== 0) return cmp * dir;
      // egyenlőség esetén név szerint, hogy a sorrend stabil és kiszámítható legyen
      return a.name.localeCompare(b.name, "hu");
    });
  }, [stats.rows, sort]);

  const sortedGpxes = useMemo(() => {
    const { key, dir } = gpxSort;
    return [...meta.gpxes].sort((a, b) => {
      const cmp = String(a[key]).localeCompare(String(b[key]), "hu");
      if (cmp !== 0) return cmp * dir;
      return a.name.localeCompare(b.name, "hu");
    });
  }, [meta.gpxes, gpxSort]);

  const toggleSort = (key) =>
    setSort((s) => (s.key === key ? { key, dir: -s.dir } : { key, dir: 1 }));

  const toggleGpxSort = (key) =>
    setGpxSort((s) => (s.key === key ? { key, dir: -s.dir } : { key, dir: 1 }));

  return (
    <div className="modal-overlay ts-overlay" onClick={onClose}>
      <div
        className="modal ts-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ts-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="ts-header">
          <h2 id="ts-title">Statisztika</h2>
          <button className="btn btn-primary" onClick={onClose}>
            OK
          </button>
        </header>

        <section className="ts-summary">
          <div className="ts-summary__numbers">
            <div>
              <span className="ts-label">Összes szakasz</span>
              <span className="ts-value">{formatKm(stats.totalLength)}</span>
            </div>
            <div>
              <span className="ts-label">Bejárt</span>
              <span className="ts-value">{formatKm(stats.visitedLength)}</span>
            </div>
            <div>
              <span className="ts-label">Arány</span>
              <span className="ts-value">{formatPct(stats.totalPct)}</span>
            </div>
          </div>
          <ProgressBar pct={stats.totalPct} />
          <p className="ts-note">
            {stats.wayCount} szakasz, {stats.rows.length} turistaút
          </p>
        </section>

        <section className="ts-sections">
          {/* ---- TURISTAUTAK ---- */}
          <Accordion
            title="TURISTAUTAK"
            info={`${stats.rows.length} db`}
            open={openTrails}
            onToggle={() => setOpenTrails((o) => !o)}
          >
            {stats.rows.length === 0 ? (
              <p className="ts-note">Nincs turistaút az adatokban.</p>
            ) : (
              <table className="table ts-table">
                <thead>
                  <tr>
                    {COLUMNS.map((c) => (
                      <th
                        key={c.key}
                        className={c.numeric ? "table-num" : ""}
                        onClick={() => toggleSort(c.key)}
                      >
                        {c.label}
                        {sort.key === c.key && (sort.dir === 1 ? " ▲" : " ▼")}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sortedRows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        {r.jel && (
                          <span className="ts-jel" style={{ borderColor: jelColor(r.jel) }}>
                            {r.jel}
                          </span>
                        )}
                      </td>
                      <td>
                        {r.name}
                        {r.missing > 0 && (
                          <span
                            className="ts-warn"
                            title={`${r.missing} hivatkozott szakasz hiányzik a fájlból`}
                          >
                            {" "}⚠
                          </span>
                        )}
                      </td>
                      <td className="table-num">{formatKm(r.length)}</td>
                      <td className="table-num">{formatKm(r.visited)}</td>
                      <td className="table-num ts-pct-cell">
                        <ProgressBar pct={r.pct} small />
                        <span>{formatPct(r.pct)}</span>
                      </td>
                      <td>{r.lastVisit ?? "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Accordion>

          {/* ---- GEOJSON ---- */}
          <Accordion
            title="GEOJSON"
            info={meta.createdAt ? `létrehozva: ${meta.createdAt}` : null}
            open={openGeojson}
            onToggle={() => setOpenGeojson((o) => !o)}
          >
            {!meta.hasMetadata ? (
              <p className="ts-note">A fájl nem tartalmaz metadata részt.</p>
            ) : (
              <>
                <div className="ts-meta">
                  <span className="ts-label">Létrehozva</span>
                  <span className="ts-value">{meta.createdAt ?? "–"}</span>
                </div>

                {meta.gpxes.length === 0 ? (
                  <p className="ts-note">Még nincs feldolgozott GPX.</p>
                ) : (
                  <table className="table ts-table">
                    <thead>
                      <tr>
                        {GPX_COLUMNS.map((c) => (
                          <th key={c.key} onClick={() => toggleGpxSort(c.key)}>
                            {c.label}
                            {gpxSort.key === c.key && (gpxSort.dir === 1 ? " ▲" : " ▼")}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {sortedGpxes.map((g) => (
                        <tr key={g.key}>
                          <td>{g.name}</td>
                          <td>{g.date || "–"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <p className="ts-note">{meta.gpxes.length} feldolgozott GPX</p>
              </>
            )}
          </Accordion>
        </section>
      </div>
    </div>
  );
}