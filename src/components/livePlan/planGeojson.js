// A terv geojson-jának szétszedése / összerakása a szerkesztőhöz.
//
// A szerkesztővel tervezett útvonal LineString-je a properties.waypoints mezőben
// megőrzi a megadott pontokat, így később újra módosítható. A máshonnan származó
// (waypoints nélküli) vonalak változatlanul megmaradnak, amíg a felhasználó
// újra nem tervezi az útvonalat.

const isLine = f => ['LineString', 'MultiLineString'].includes(f?.geometry?.type);
const isPoint = f => f?.geometry?.type === 'Point';

export function parsePlanGeojson(geojson) {
    let data = geojson;
    if (typeof data === 'string') {
        try { data = JSON.parse(data); } catch { data = null; }
    }

    const { features = [], ...meta } = data ?? {};
    const lines = features.filter(isLine);
    const saved = lines.length === 1 ? lines[0].properties?.waypoints : null;
    const waypoints = Array.isArray(saved) && saved.length >= 2 ? saved : [];

    return {
        meta,
        lines,
        waypoints,
        points: features.filter(isPoint).map((feature, i) => ({ key: `p${i}`, feature })),
        others: features.filter(f => !isLine(f) && !isPoint(f)),
    };
}

export function buildPlanGeojson({ meta, lines, points, others }) {
    return {
        ...meta,
        type: 'FeatureCollection',
        features: [...lines, ...points.map(p => p.feature), ...others],
    };
}

export function routeFeature(coordinates, waypoints) {
    return {
        type: 'Feature',
        properties: { waypoints },
        geometry: { type: 'LineString', coordinates },
    };
}

// ';'-vel elválasztott url-ek <-> tömb
export function splitLinks(link) {
    return (link ?? '').split(';').map(url => url.trim()).filter(Boolean);
}

// Csak http(s) linket engedünk; séma nélkül https-t teszünk elé. Hibásra null.
export function normalizeLink(value) {
    const text = value.trim();
    const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
    try {
        const url = new URL(withScheme);
        if (!['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.')) return null;
        // a ';' az elválasztó, ezért az url-en belül kódoljuk
        return url.href.replaceAll(';', '%3B');
    } catch {
        return null;
    }
}