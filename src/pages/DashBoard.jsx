import { useEffect, useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  LabelList,
} from "recharts";
import { supabase } from '../services/SupabaseClient';
import { toLocalDateString, startOfLocalDay } from '../utils/liveDates';
import LoadingOverlay from "../components/common/LoadingOverlay";
import "./styles/DashBoard.css";

const PAGE_SIZE = 1000;
const MAX_ROWS = 10000;
const BUDAPEST_TZ = "Europe/Budapest";
const HOUR_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: BUDAPEST_TZ,
  hour: "2-digit",
  hourCycle: "h23",
});

// "YYYY-MM-DD" -> "MM.DD." időzóna-eltolódás nélkül
function formatDateLabel(dayKey) {
  const [, month, day] = String(dayKey).split("-");
  if (!month || !day) return String(dayKey);
  return `${month}.${day}.`;
}

// Régi, még query stringgel mentett bejegyzésekből is elrejtjük a kulcsot
function sanitizePath(rawPath) {
  if (!rawPath) return "ismeretlen";
  const qIndex = rawPath.indexOf("?");
  return qIndex >= 0 ? rawPath.slice(0, qIndex) : rawPath;
}

function getBudapestHour(isoDate) {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return null;
  const hourPart = HOUR_FORMATTER.formatToParts(d).find((p) => p.type === "hour");
  return hourPart ? Number(hourPart.value) : null;
}

function StatsTable({ headers, rows, emptyText }) {
  return (
    <table className="table visitors-dashboard__table">
      <thead>
        <tr>
          {headers.map((h, i) => (
            <th key={h} className={i === headers.length - 1 ? "table-num" : undefined}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td colSpan={headers.length} className="visitors-dashboard__empty">
              {emptyText}
            </td>
          </tr>
        ) : (
          rows.map((row) => (
            <tr key={row[0]}>
              {row.map((cell, i) => (
                <td key={i} className={i === row.length - 1 ? "table-num" : undefined}>
                  {cell}
                </td>
              ))}
            </tr>
          ))
        )}
      </tbody>
    </table>
  );
}

const EMPTY_DATA = {
  stats: [],
  statsDevice: [],
  statsCity: [],
  statsCountry: [],
  dailyData: [],
  total: 0,
  truncated: false,
};

export default function DashBoard() {
  const [days, setDays] = useState(7);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [data, setData] = useState(EMPTY_DATA);

  useEffect(() => {
    let cancelled = false;

    const fetchStats = async () => {
      setLoading(true);
      setError(null);

      try {
        const todayStart = startOfLocalDay(new Date());
        const rangeStart = new Date(todayStart.getTime() - (days - 1) * 86400000);
        const rangeStartIso = rangeStart.toISOString();

        // Lapozott lekérés a Supabase 1000 soros alapértelmezett limitje ellen
        const allRows = [];
        let truncated = false;

        for (let from = 0; from < MAX_ROWS; from += PAGE_SIZE) {
          const { data: batch, error: queryError } = await supabase
            .from("matra_visitors")
            .select("path, created_at, device_type, country, city")
            .gte("created_at", rangeStartIso)
            .order("created_at", { ascending: true })
            .range(from, from + PAGE_SIZE - 1);

          if (cancelled) return;
          if (queryError) {
            setError(queryError.message);
            setLoading(false);
            return;
          }

          if (!batch?.length) break;
          allRows.push(...batch);
          if (batch.length < PAGE_SIZE) break;
          if (from + PAGE_SIZE >= MAX_ROWS) truncated = true;
        }

        const countBy = (field, transform) => {
          const counts = {};
          allRows.forEach((row) => {
            const raw = row[field];
            const key = transform ? transform(raw) : (raw ?? "ismeretlen");
            counts[key] = (counts[key] || 0) + 1;
          });
          return Object.entries(counts).sort((a, b) => b[1] - a[1]);
        };

        let chartData;

        if (days === 1) {
          // Órás bontás: 0–23 (Europe/Budapest)
          const hourCounts = {};
          for (let h = 0; h < 24; h++) {
            hourCounts[h] = 0;
          }
          allRows.forEach(({ created_at }) => {
            const hour = getBudapestHour(created_at);
            if (hour != null && hour in hourCounts) hourCounts[hour] += 1;
          });
          chartData = Object.entries(hourCounts).map(([hour, count]) => ({
            date: `${String(hour).padStart(2, "0")}:00`,
            count,
          }));
        } else {
          // Napi bontás (Europe/Budapest dátumkulcsokkal)
          const dayCounts = {};
          for (let i = days - 1; i >= 0; i--) {
            const d = new Date(todayStart.getTime() - i * 86400000);
            dayCounts[toLocalDateString(d)] = 0;
          }
          allRows.forEach(({ created_at }) => {
            if (!created_at) return;
            const d = new Date(created_at);
            if (Number.isNaN(d.getTime())) return;
            const key = toLocalDateString(d);
            if (key in dayCounts) dayCounts[key] += 1;
          });
          chartData = Object.entries(dayCounts).map(([date, count]) => ({
            date: formatDateLabel(date),
            count,
          }));
        }

        if (cancelled) return;

        setData({
          stats: countBy("path", sanitizePath),
          statsDevice: countBy("device_type"),
          statsCity: countBy("city"),
          statsCountry: countBy("country"),
          dailyData: chartData,
          total: allRows.length,
          truncated,
        });
      } catch (err) {
        if (!cancelled) {
          setError(err?.message ?? "Ismeretlen hiba történt.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    fetchStats();
    return () => {
      cancelled = true;
    };
  }, [days]);

  const emptyText = days === 1
    ? "Nincs adat a mai napból."
    : `Nincs adat az elmúlt ${days} napból.`;

  return (
    <div className="visitors-dashboard">
      <div className="visitors-dashboard__header">
        <h2>Látogatottság</h2>
        <select
          aria-label="Időszak"
          className="visitors-dashboard__select"
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
        >
          <option value={1}>ma (órás)</option>
          <option value={7}>utolsó 7 nap</option>
          <option value={30}>utolsó 30 nap</option>
        </select>
      </div>

      <div className="visitors-dashboard__total">
        <span className="visitors-dashboard__total-number">
          {loading ? "–" : data.total}
          {!loading && data.truncated ? "+" : ""}
        </span>
        <span className="visitors-dashboard__total-label">összes látogatás</span>
      </div>

      <LoadingOverlay open={loading} />
      {error ? (
        <p className="dashboard-status">Hiba: {error}</p>
      ) : !loading && (
        <>
          <div className="visitors-dashboard__chart">
            <ResponsiveContainer width="100%" height={160}>
              <BarChart
                data={data.dailyData}
                margin={{ top: 12, right: 0, left: -24, bottom: 0 }}
              >
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: days === 1 ? 10 : 12, fill: "var(--color-moss)" }}
                  axisLine={false}
                  tickLine={false}
                  interval={days === 1 ? 1 : days === 30 ? 2 : 0}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 12, fill: "var(--color-moss)" }}
                  axisLine={false}
                  tickLine={false}
                  width={28}
                />
                <Tooltip
                  cursor={{ fill: "var(--color-warning)" }}
                  labelStyle={{ color: "var(--color-base)" }}
                  contentStyle={{ fontSize: 12, border: "1px solid var(--color-moss)", borderRadius: 4 }}
                />
                <Bar dataKey="count" fill="var(--color-moss)" radius={[3, 3, 0, 0]}>
                  <LabelList
                    dataKey="count"
                    position="top"
                    fill="var(--color-moss)"
                    fontSize={12}
                    formatter={(value) => value > 0 ? value : ""}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <StatsTable headers={["Oldal", "Darabszám"]} rows={data.stats} emptyText={emptyText} /><br />
          <StatsTable headers={["Eszköz", "Darabszám"]} rows={data.statsDevice} emptyText={emptyText} /><br />
          <StatsTable headers={["Ország", "Darabszám"]} rows={data.statsCountry} emptyText={emptyText} /><br />
          <StatsTable headers={["Város", "Darabszám"]} rows={data.statsCity} emptyText={emptyText} />
        </>
      )}
    </div>
  );
}