import './LiveMapLegend.css';

export default function LiveMapLegend() {
  return (
    <div className="live-legend">
      <div className="live-legend-item">
        <span className="live-legend-line live-legend-planned" />
        Tervezett út
      </div>
      <div className="live-legend-item">
        <span className="live-legend-line live-legend-live" />
        Élő útvonal
      </div>
      <div className="live-legend-item">
        <span className="live-legend-line live-legend-raw" />
        Nyers GPS nyom
      </div>
      <div className="live-legend-item">
        <span className="live-legend-dot live-legend-current" />
        Aktuális pont
      </div>
      <div className="live-legend-item">
        <span className="live-legend-dot live-legend-planned" />
        Tervezett pont
      </div>
    </div>
  );
}