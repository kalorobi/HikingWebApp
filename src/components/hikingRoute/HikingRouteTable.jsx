
import { useEffect, useState } from 'react';
import './HikingRouteTable.css';
import { Tooltip } from 'react-tooltip';
import { TouristSign, TOURIST_SIGNS } from '../../assets/ikons/TouristSign';
import logger from '../../utils/Logger';

const log = logger.scope('HikingRouteTable');

export default function HikingRouteTable({
  selectedWays,
  selectedRelations,
  gpxTime,
  setSelectedWaysView,
  onSetVisited
}) {

  const [syncedWays, setSyncedWays] = useState(null);
  const [viewIds, setViewIds] = useState(() => new Set());
  const [syncedGpxTime, setSyncedGpxTime] = useState(gpxTime);
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Korábban nem látogatott utak alapértelmezett kijelölése selectedWays-váltáskor
  if (selectedWays !== syncedWays) {
    setSyncedWays(selectedWays);
    setViewIds(new Set(
      selectedWays.features
        .filter(f => f.properties.visited === false)
        .map(f => f.id)
    ));
  }

  // GPX dátum átvétele változáskor
  if (gpxTime !== syncedGpxTime) {
    setSyncedGpxTime(gpxTime);
    if (gpxTime) {
      const year = gpxTime.getFullYear();
      const month = String(gpxTime.getMonth() + 1).padStart(2, '0');
      const day = String(gpxTime.getDate()).padStart(2, '0');
      setSelectedDate(`${year}-${month}-${day}`);
    }
  }

  // A kijelölt utak megjelenítése a térképen
  useEffect(() => {
    const filtered = selectedWays.features.filter(f => viewIds.has(f.id));

    setSelectedWaysView(
      filtered.length > 0
        ? { ...selectedWays, features: filtered }
        : null
    );
  }, [selectedWays, viewIds, setSelectedWaysView]);

  function handleRowClick(feature) {
    const id = feature.id;

    setViewIds(prev => {
      const next = new Set(prev);

      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }

      return next;
    });
  }

  function handleSelectClick() {
    setViewIds(new Set(selectedWays.features.map(f => f.id)));
  }

  return (
    <div className="hiking-table-panel">
      <div className="hiking-signs">
        {/* Turistajelek */}
        {selectedRelations?.map((rel, i) => {
          const code = rel.properties?.jel;
          const sign = TOURIST_SIGNS[code];

          return (
            <span key={rel.id ?? i} className="hiking-sign">
              {!sign && <span>{code}</span>}

              <TouristSign
                type={sign?.type}
                color={sign?.color}
                scale={0.15}
              />
            </span>
          );
        })}
      </div>

      <div className="layout-content hiking-table-scroll">
        <table className="table hiking-table">
          <thead>
            <tr>
              <th
                onClick={handleSelectClick}
                data-tooltip-id="select-tooltip"
                data-tooltip-content="Minden kijelölés"
              >
                #
              </th>
              <th>Név</th>
              <th>Hossz:</th>
              <th>Dátumok</th>
            </tr>
          </thead>

          <tbody>
            {selectedWays.features.map((f, i) => (
              <MapTableRow
                key={f.id}
                isInView={viewIds.has(f.id)}
                index={i}
                feature={f}
                visited={f.properties.visited}
                onRowClick={handleRowClick}
              />
            ))}
          </tbody>
        </table>
      </div>

      <Tooltip
        id="select-tooltip"
        className="tooltip"
        place="bottom"
      />

      <div className="hiking-date-row">
        <label htmlFor="dateSelect">Dátum:</label>

        <input
          id="dateSelect"
          type="date"
          value={selectedDate}
          onChange={e => setSelectedDate(e.target.value)}
        />

        <button
          className="btn btn-primary"
          onClick={() => onSetVisited(selectedDate)}
        >
          OK
        </button>
      </div>
    </div>
  );
}

function MapTableRow({ index, feature, isInView, visited, onRowClick }) {
  const { properties } = feature;

  const dates = properties.visitedDates ?? [];

  const [showAllDates, setShowAllDates] = useState(false);

  const latestDate = dates.at(-1);
  const olderDates = dates.slice(0, -1);

  return (
    <tr
      onClick={() => onRowClick?.(feature)}
      className={
        isInView
          ? properties.visited
            ? 'row-selectedVisited'
            : 'row-selected'
          : ''
      }
    >
      <td className={visited ? 'row-visited' : ''}>
        {index}
      </td>

      <td>{properties.originalId ?? '-'}</td>

      <td>
        {((properties.length ?? properties.distance) / 1000).toLocaleString('hu-HU', {
          minimumFractionDigits: 1,
          maximumFractionDigits: 2,
        })} km
      </td>

      <td>
        <span className="visited-dates">
          {latestDate}

          {olderDates.length > 0 && (
            <>
              {' '}
              <button
                type="button"
                className="btn-link date-expand-btn"
                onClick={e => {
                  e.stopPropagation();
                  setShowAllDates(prev => !prev);
                }}
              >
                {showAllDates ? '−' : `+${olderDates.length}`}
              </button>
            </>
          )}

          {showAllDates && (
            <span className="older-dates">
            {olderDates.map((date, i) => (
              <span key={`${date}-${i}`}>
                {date}
              </span>
            ))}
            </span>
          )}
        </span>
      </td>
    </tr>
  );
}
