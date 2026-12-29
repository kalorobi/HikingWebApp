import { useRef, useState } from 'react';
import simplify from '@turf/simplify';
import length from '@turf/length';
import './LivePlanEditor.css';
import LivePlanEditorMap from './LivePlanEditorMap';
import ConfirmDialog from '../common/ConfirmDialog';
import LoadingOverlay from '../common/LoadingOverlay';
import { usePlanRoute } from './usePlanRoute';
import { parsePlanGeojson, buildPlanGeojson, routeFeature, splitLinks, normalizeLink } from './planGeojson';
import { useSaveLivePlanRoute } from '../../services/query/livePlanQuery/useLivePlanMutation';
import { gpxToGeoJSON } from '../../utils/gpxToGeojson';
import { MOUNTAINS } from '../../utils/mountains';
import logger from '../../utils/Logger';

const log = logger.scope('LivePlanEditor');

// "47.9123, 19.8234" (szélesség, hosszúság - így másolható Google/Apple Térképről is)
// Tizedesvesszővel írt értéket is elfogad. Hibásra null.
function parseLatLng(text) {
    const parts = text.trim().replace(/[()]/g, '').split(/[;\s]+|,(?=\s)/).filter(Boolean);
    const nums = (parts.length === 1 ? parts[0].split(',') : parts)
        .map(part => Number(part.replace(',', '.')));
    if (nums.length !== 2 || nums.some(n => !Number.isFinite(n))) return null;
    const [lat, lng] = nums;
    return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lng, lat] : null;
}

// ~10 m (fokban): a GPX ezernyi pontjából néhány száz marad, az alak megmarad
const GPX_TOLERANCE = 0.0001;

// A már használt hegység-írásmódokat tartjuk meg, hogy ne legyen pl. 'Matra' és 'matra' is
function mountainOptions(used) {
    const options = new Map(Object.entries(MOUNTAINS).map(([key, m]) => [key, { value: key, label: m.label ?? key }]));
    used.filter(Boolean).forEach(value => {
        const key = value.toLowerCase();
        options.set(key, { value, label: options.get(key)?.label ?? value });
    });
    return [...options.values()];
}

// `plan` = null esetén új terv készül
export default function LivePlanEditor({ plan, userId, mountains, onClose, onSaved }) {
    const [initial] = useState(() => parsePlanGeojson(plan?.geojson));
    const options = mountainOptions([...mountains, plan?.mountain]);

    const [name, setName] = useState(plan?.plan_name ?? '');
    const [mountain, setMountain] = useState(plan?.mountain ?? '');
    const [description, setDescription] = useState(plan?.description ?? '');
    const [links, setLinks] = useState(() => splitLinks(plan?.link));
    const [isReady, setIsReady] = useState(!!plan?.is_ready);
    const [isActive, setIsActive] = useState(!!plan?.is_active);

    const [waypoints, setWaypoints] = useState(initial.waypoints);
    // máshonnan származó vonal: nincsenek hozzá pontok, ezért nem nyúlunk hozzá
    const [keptLines, setKeptLines] = useState(() => initial.waypoints.length ? [] : initial.lines);
    const [points, setPoints] = useState(initial.points);
    const [mode, setMode] = useState('route');
    const [pendingGpx, setPendingGpx] = useState(null); // beolvasott, még nem alkalmazott GPX
    const [focus, setFocus] = useState(null); // ide igazítja a térképet
    const fileInput = useRef(null);
    const [coordText, setCoordText] = useState('');
    const [showCoord, setShowCoord] = useState(false); // a koordinátás bevitel alapból rejtett

    const [dirty, setDirty] = useState(false);
    const [dialog, setDialog] = useState(null); // 'close' | 'replace'
    const [formError, setFormError] = useState('');
    const nextKey = useRef(0);

    const route = usePlanRoute(waypoints, initial.waypoints.length
        ? { waypoints: initial.waypoints, coords: initial.lines[0].geometry.coordinates }
        : null);
    const { mutateAsync: save, isPending } = useSaveLivePlanRoute();

    const locked = keptLines.length > 0;
    const lines = locked
        ? keptLines
        : route.coords ? [routeFeature(route.coords, waypoints)] : [];
    const km = lines.length ? length({ type: 'FeatureCollection', features: lines }, { units: 'kilometers' }) : 0;

    // minden felhasználói módosítás ezen keresztül jelzi, hogy van mentetlen adat
    function edit(setter, value) {
        setter(value);
        setDirty(true);
        setFormError('');
    }

    function handleMapClick(coords) {
        if (mode === 'point') {
            const key = `n${nextKey.current++}`;
            edit(setPoints, prev => [...prev, {
                key,
                feature: {
                    type: 'Feature',
                    properties: { name: '' },
                    geometry: { type: 'Point', coordinates: coords },
                },
            }]);
        } else if (!locked) {
            edit(setWaypoints, prev => [...prev, coords]);
        }
    }

    function addPointByCoords() {
        const coords = parseLatLng(coordText);
        if (!coords) return setFormError('Hibás koordináta. Formátum: szélesség, hosszúság (pl. 47.9123, 19.8234).');

        const feature = { type: 'Feature', properties: { name: '' }, geometry: { type: 'Point', coordinates: coords } };
        edit(setPoints, prev => [...prev, { key: `n${nextKey.current++}`, feature }]);
        setFocus({ type: 'FeatureCollection', features: [feature] });
        setCoordText('');
        setShowCoord(false);
    }

    function updatePoint(key, change) {
        edit(setPoints, prev => prev.map(p => p.key === key ? { ...p, feature: change(p.feature) } : p));
    }

    const setPointName = (key, value) => updatePoint(key,
        f => ({ ...f, properties: { ...f.properties, name: value } }));

    async function handleGpxFile(e) {
        const file = e.target.files[0];
        e.target.value = ''; // ugyanaz a fájl újra választható
        if (!file) return;

        try {
            const gpx = gpxToGeoJSON(await file.text());
            const trackLines = gpx.features
                .filter(f => f.geometry.type === 'LineString')
                .map(f => simplify(f, { tolerance: GPX_TOLERANCE, highQuality: true }))
                .map(f => ({ ...f, properties: {} }));
            if (!trackLines.length) return setFormError('A GPX fájlban nincs útvonal (track).');

            const gpxPoints = gpx.features.filter(f => f.geometry.type === 'Point')
                .map(f => ({ ...f, properties: { name: f.properties.name } }));
            const next = { lines: trackLines, points: gpxPoints };

            if (lines.length || points.length) setPendingGpx(next);
            else applyGpx(next);
        } catch (err) {
            log.error('GPX import', err);
            setFormError(`A GPX nem olvasható: ${err.message}`);
        }
    }

    function applyGpx({ lines: trackLines, points: gpxPoints }) {
        setKeptLines(trackLines);
        setWaypoints([]);
        // a GPX útvonal-pontjai (wpt) a meglévő pontok mellé kerülnek
        setPoints(prev => [...prev, ...gpxPoints.map(feature => ({ key: `n${nextKey.current++}`, feature }))]);
        setFocus({ type: 'FeatureCollection', features: [...trackLines, ...gpxPoints] });
        setMode('route');
        setDirty(true);
        setFormError('');
        setPendingGpx(null);
    }

    function requestClose() {
        if (isPending) return;
        if (dirty) setDialog('close');
        else onClose();
    }

    async function handleSubmit(e) {
        e.preventDefault();

        if (!name.trim()) return setFormError('Add meg a terv nevét.');
        if (!mountain) return setFormError('Válassz hegységet.');

        const filled = links.filter(l => l.trim());
        const normalized = filled.map(normalizeLink);
        const badIndex = normalized.indexOf(null);
        if (badIndex >= 0) return setFormError(`Hibás link: ${filled[badIndex]}`);

        if (!locked && waypoints.length === 1) return setFormError('Az útvonalhoz legalább két pont kell.');
        if (!locked && route.isRouting) return setFormError('Az útvonal még tervezés alatt van.');
        if (!locked && route.error) return setFormError('Az útvonaltervezés nem sikerült, módosítsd a pontokat.');

        const values = {
            plan_name: name.trim(),
            mountain,
            description: description.trim(),
            link: normalized.join(';'),
            is_ready: isReady,
            is_active: isReady && isActive,
            geojson: buildPlanGeojson({ ...initial, lines, points }),
        };
        // új tervnél a felhasználó és a lista szűrőfeltétele is kell
        if (!plan) Object.assign(values, { user_id: userId, is_ok: false });

        try {
            onSaved(await save({ id: plan?.id, values }));
        } catch (err) {
            log.error('Plan save', err);
            setFormError(`A mentés nem sikerült: ${err.message}`);
        }
    }

    return (
        <div className="modal-overlay editor-overlay">
            <form className="modal editor-dialog" onSubmit={handleSubmit} noValidate
                role="dialog" aria-modal="true" aria-labelledby="editor-title">
                <div className="editor-head">
                    <h2 id="editor-title">{plan ? `Terv módosítása (#${plan.id})` : 'Új terv'}</h2>
                    <button type="button" className="btn btn-sm" onClick={requestClose} aria-label="Bezárás">✕</button>
                </div>

                <div className="editor-body">
                    <div className="editor-fields">
                        <label>Név
                            <input type="text" value={name} autoFocus onChange={e => edit(setName, e.target.value)} />
                        </label>

                        <label>Hegység
                            <select value={mountain} onChange={e => edit(setMountain, e.target.value)}>
                                <option value="">– válassz –</option>
                                {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                            </select>
                        </label>

                        <label>Leírás
                            <textarea rows={4} value={description} onChange={e => edit(setDescription, e.target.value)} />
                        </label>

                        <fieldset>
                            <legend>Linkek</legend>
                            {links.map((url, i) => (
                                <div className="editor-row" key={i}>
                                    <input type="url" value={url} placeholder="https://…" aria-label={`${i + 1}. link`}
                                        onChange={e => edit(setLinks, links.map((l, j) => j === i ? e.target.value : l))} />
                                    <button type="button" className="btn btn-sm" aria-label={`${i + 1}. link törlése`}
                                        onClick={() => edit(setLinks, links.filter((_, j) => j !== i))}>✕</button>
                                </div>
                            ))}
                            <button type="button" className="btn btn-sm" onClick={() => edit(setLinks, [...links, ''])}>+ link</button>
                        </fieldset>

                        <div className="editor-row">
                            <label className="editor-check">
                                <input type="checkbox" checked={isReady} onChange={e => edit(setIsReady, e.target.checked)} />
                                Kész
                            </label>
                            <label className="editor-check">
                                <input type="checkbox" checked={isReady && isActive} disabled={!isReady}
                                    onChange={e => edit(setIsActive, e.target.checked)} />
                                Aktív
                            </label>
                        </div>

                        <fieldset>
                            <legend>Pontok ({points.length})</legend>
                            {points.map(({ key, feature }, i) => (
                                <div className="editor-point" key={key}>
                                    <div className="editor-row">
                                        <strong>{String.fromCharCode(65 + (i % 26))}</strong>
                                        <input type="text" placeholder="Név" aria-label="Pont neve"
                                            value={feature.properties?.name ?? ''}
                                            onChange={e => setPointName(key, e.target.value)} />
                                        <button type="button" className="btn btn-sm" aria-label="Pont törlése"
                                            onClick={() => edit(setPoints, points.filter(p => p.key !== key))}>✕</button>
                                    </div>
                                </div>
                            ))}
                            {showCoord ? (
                                <div className="editor-row">
                                    <input type="text" inputMode="decimal" placeholder="szélesség, hosszúság" aria-label="Koordináta"
                                        autoFocus value={coordText} onChange={e => setCoordText(e.target.value)}
                                        onKeyDown={e => {
                                            if (e.key === 'Enter') { e.preventDefault(); addPointByCoords(); }
                                            if (e.key === 'Escape') { e.stopPropagation(); setShowCoord(false); setCoordText(''); }
                                        }} />
                                    <button type="button" className="btn btn-sm" onClick={addPointByCoords} disabled={!coordText.trim()}>OK</button>
                                </div>
                            ) : (
                                <button type="button" className="btn-link editor-link" onClick={() => setShowCoord(true)}>
                                    koordináta megadása
                                </button>
                            )}
                        </fieldset>
                    </div>

                    <div className="editor-map-column">
                        <div className="editor-toolbar">
                            <button type="button" className="btn btn-sm" aria-pressed={mode === 'route'} onClick={() => setMode('route')}>Útvonal</button>
                            <button type="button" className="btn btn-sm" aria-pressed={mode === 'point'} onClick={() => setMode('point')}>Pont</button>

                            <button type="button" className="btn btn-sm" onClick={() => fileInput.current.click()}>GPX betöltése</button>
                            <input ref={fileInput} type="file" accept=".gpx,application/gpx+xml" hidden onChange={handleGpxFile} />

                            {locked ? (
                                <button type="button" className="btn btn-sm" onClick={() => setDialog('replace')}>Útvonal újratervezése</button>
                            ) : (
                                <>
                                    <button type="button" className="btn btn-sm" disabled={!waypoints.length}
                                        onClick={() => edit(setWaypoints, waypoints.slice(0, -1))}>Visszavonás</button>
                                    <button type="button" className="btn btn-sm" disabled={waypoints.length < 2}
                                        onClick={() => edit(setWaypoints, [...waypoints, waypoints[0]])}>Vissza a rajthoz</button>
                                    <button type="button" className="btn btn-sm" disabled={!waypoints.length}
                                        onClick={() => edit(setWaypoints, [])}>Útvonal törlése</button>
                                </>
                            )}
                            <span className="editor-km">{km.toFixed(1)} km</span>
                        </div>

                        <div className="editor-status" aria-live="polite">
                            {route.isRouting ? 'Útvonal tervezése…'
                                : route.error ? (
                                    <>
                                        <span className="text-error">ORS hiba: {route.error}</span>
                                        <button type="button" className="btn btn-sm" onClick={route.retry}>Újra</button>
                                    </>
                                )
                                : mode === 'point' ? 'Kattintással új pont, a jelölők húzhatók.'
                                : locked ? 'Betöltött vagy meglévő útvonal: változatlanul megmarad, újratervezéssel cserélhető.'
                                : 'Kattints a térképre az útvonal pontjainak megadásához; a számok húzhatók.'}
                        </div>

                        <div className="editor-map">
                            <LivePlanEditorMap
                                mountain={mountain}
                                lines={lines}
                                waypoints={waypoints}
                                points={points}
                                focus={focus}
                                onMapClick={handleMapClick}
                                onMoveWaypoint={(i, coords) => edit(setWaypoints, waypoints.map((w, j) => j === i ? coords : w))}
                                onMovePoint={(key, coords) => updatePoint(key,
                                    f => ({ ...f, geometry: { ...f.geometry, coordinates: coords } }))}
                            />
                        </div>
                    </div>
                </div>

                <div className="editor-foot">
                    <span className="text-error" role="alert">{formError}</span>
                    <button type="button" className="btn" onClick={requestClose} disabled={isPending}>Mégsem</button>
                    <button type="submit" className="btn btn-primary" disabled={isPending}>
                        {isPending ? 'Mentés…' : 'Mentés'}
                    </button>
                </div>
            </form>

            <ConfirmDialog
                open={dialog === 'close'}
                text="A módosítások elvesznek. Biztosan bezárod?"
                onCancel={() => setDialog(null)}
                onConfirm={onClose}
            />
            <ConfirmDialog
                open={!!pendingGpx}
                text="A GPX felülírja a jelenlegi útvonalat. Folytatod?"
                onCancel={() => setPendingGpx(null)}
                onConfirm={() => applyGpx(pendingGpx)}
            />
            <ConfirmDialog
                open={dialog === 'replace'}
                text="A meglévő útvonal törlődik, és újat tervezhetsz. Folytatod?"
                onCancel={() => setDialog(null)}
                onConfirm={() => { edit(setKeptLines, []); setMode('route'); setDialog(null); }}
            />
            <LoadingOverlay open={isPending} text="Mentés..." />
        </div>
    );
}