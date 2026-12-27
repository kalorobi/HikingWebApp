import { useEffect, useRef, useState, useCallback } from 'react';
import { useParams, useNavigate} from 'react-router-dom';
import { useGeojson } from '../components/hikingRoute/useGeojson';
import { resolveMountain } from '../utils/mountains';
import { useSelectedWays } from '../components/hikingRoute/useSelectedWays';
import HikingRouteMap from '../components/hikingRoute/HikingRouteMap';
import HikingRouteTable from '../components/hikingRoute/HikingRouteTable';
import { gpxToGeoJSON } from '../utils/gpxToGeojson';
import { Tooltip } from 'react-tooltip';
import { Icon } from '../assets/ikons/MapIcons';
import ConfirmDialog from '../components/common/ConfirmDialog';
import GpxDialog from '../components/hikingRoute/GpxDialog';
import { downloadGpx } from '../services/supabase/storageGpx';
import LoadingOverlay from '../components/common/LoadingOverlay';
import HikingRouteStat from '../components/hikingRoute/HikingRouteStat';

export default function HikingRoute(){
    // /hikingRoute/:mountain - ez határozza meg, melyik hegység adataival dolgozunk
    const navigate = useNavigate();
    const { mountain: mountainParam } = useParams();

    const resolvedMountain = resolveMountain(mountainParam);
    const defaultMountain = resolveMountain("Matra");

    const mountain = resolvedMountain?.id
        ? resolvedMountain
        : defaultMountain;

    const [showStats, setShowStats] = useState(false);

    // Ismeretlen hegység esetén átirányítás az alapértelmezett hegységre
    useEffect(() => {
        if (!resolvedMountain?.id && defaultMountain?.id) {
            navigate(`/hikingRoute/${defaultMountain.id}`, { replace: true });
        }
    }, [resolvedMountain, defaultMountain, navigate]);

    //Térképen kijelölt szakasz
    const [selectedFeatureId, setSelectedFeatureId] = useState(null);
    //Táblázatban kijelölt szakaszok
    const [selectedWaysView, setSelectedWaysView] = useState(null);

    const [confirmState, setConfirmState] = useState(null); 
    const askConfirm = (title, text, onConfirm, cancel) => {
        setConfirmState({ title, text, onConfirm, cancel });
    };

    //Supabase storage-ből letöltött geojson (az adott hegységé)
    const { geojson, editedGeojson, loading, error, setVisited, cutWay, undoLastEdit,
        syncToSupabase, pendingEditsCount, forceRefresh, addGpx } = useGeojson(mountain?.id ?? null);

    const usedGpxNames = geojson?.metadata?.gpxes?.map(g => g.name) ?? [];
    const [gpxDialogOpen, setGpxDialogOpen] = useState(false);
    const [gpxGeojson, setGpxGeojson] = useState(null);
    const [gpxTime, setGpxTime] = useState(null);

    //Térképen kijelölt szakasz kibővítve a következő elágazásig!
    const { selectedWays, selectedRelations } = useSelectedWays(geojson, selectedFeatureId);

    const fileInputRef = useRef(null);

    // hegységváltáskor a helyi (nem a hook-ban tárolt) kijelölések, betöltött gpx
    // nem maradhatnak - azok az előző hegység feature-eire mutatnának.
    // (Ha a route-ban `key={mountainParam}`-ot adsz a komponensnek, ez a effekt
    // feleslegessé válik, mert teljes remount történik.)
    useEffect(() => {
        setSelectedFeatureId(null);
        setSelectedWaysView(null);
        setGpxGeojson(null);
        setGpxTime(null);
        setConfirmState(null);
        setGpxDialogOpen(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
    }, [mountainParam]);

    const handleGpxDialogSelect = async (fileName) => {
        setGpxDialogOpen(false);

        const gpx = await downloadGpx(fileName);
        
        const g = gpxToGeoJSON(gpx);
        g.features[0].properties.name = fileName;

        setGpxGeojson(g);

        const gpxDate = new Date(
            2000 + Number(fileName.slice(0, 2)),
            Number(fileName.slice(2, 4)) - 1,
            Number(fileName.slice(4, 6))
        );

        setGpxTime(gpxDate);
    };

    const handleGpxOk = () => {
        const gpxName = gpxGeojson.features[0]?.properties.name ?? null;
        if(!gpxName) return;
        addGpx(gpxName);
        handleClearGpx();
    }

    const handleClearGpx = () => {
        setGpxGeojson(null);
        setGpxTime(new Date());

        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

    const handleSync = async () => {
        try {
            await syncToSupabase();
                askConfirm(
                    'Feltöltés',
                    `${mountain.label} adatai sikeresen feltöltve.`,
                    () => {},
                    false
                );
        } catch (e) {
            askConfirm(
                'Hiba',
                `A feltöltés nem sikerült: ${e?.message ?? e}`,
                () => {},
                false
            );
        }
    };

    const handleCloseConfirm = () => {
        setConfirmState(null);
    }

    const handleFeatureClick = (featureId) =>{
        setSelectedFeatureId(featureId);
    }

    // a térkép "cut-point" rétegén történő kattintásból érkezik: featureId = a vágandó way
    // valódi (OSM eredetű) feature.id-je, pointIndex = a way koordináta-tömbjének indexe,
    // ahol a vágás történjen
    const handleCutPoint = useCallback((featureId, pointIndex) => {
        cutWay(featureId, pointIndex);
    }, [cutWay]);

    const handleConfirmVisited = useCallback((date) => {
        if (!selectedWaysView?.features?.length) return;

        const featureIds = selectedWaysView.features.map(f => f.id);
        setVisited(featureIds, true, date);

    }, [selectedWaysView, setVisited]);

    return(
        <>
        <div className='layout'>
            <div className='layout-header'>
              Hiking Route v1.1 - {mountain.label}
            </div>
            <div className='layout-main'>
                <div className='layout-map'>
                    <HikingRouteMap 
                        mountain={mountain}
                        geojson={geojson}
                        editedGeojson={editedGeojson}
                        gpxGeojson={gpxGeojson}
                        selectedWays={selectedWays}
                        selectedWaysView={selectedWaysView}
                        onFeatureClick={handleFeatureClick}
                        onCutPoint={handleCutPoint}
                    />
                </div>
                <div className='layout-side'>
                    <div className='layout-toolbar'>
                        <span
                            data-tooltip-id="hiking-tooltip"
                            data-tooltip-content="Visszavonás"
                            style={{ display: 'inline-flex' }}
                        >
                            <button
                                type="button"
                                className="btn-icon"
                                disabled={pendingEditsCount === 0}
                                aria-label="Visszavonás"
                                onClick={undoLastEdit}
                            >
                                <Icon name='undo' scale={0.8} color='var(--color-text)' />
                            </button>
                        </span>
                        <span
                            data-tooltip-id="hiking-tooltip"
                            data-tooltip-content="GPX betöltés"
                            style={{ display: 'inline-flex' }}
                        >
                            <button
                                type="button"
                                className="btn-icon"
                                aria-label="GPX betöltés"
                                onClick={() => setGpxDialogOpen(true)}
                            >
                                <Icon name='route' scale={0.8} color='var(--color-text)' />
                            </button>
                        </span>
                        <span
                            data-tooltip-id="hiking-tooltip"
                            data-tooltip-content="GPX hozzáadás"
                            style={{ display: 'inline-flex' }}
                        >
                            <button
                                type="button"
                                className="btn-icon"
                                disabled={!gpxGeojson}
                                aria-label="GPX hozzáadás"
                                onClick={() => askConfirm(
                                    'GPX rögzítés',
                                    `GPX feldolgozás megtörtént?
                                    ${gpxGeojson?.features[0]?.properties.name ?? null}`,
                                    handleGpxOk
                                )}
                            >
                                <Icon name='route_ok' scale={0.8} color='var(--color-text)' />
                            </button>
                        </span>
                        <span
                            data-tooltip-id="hiking-tooltip"
                            data-tooltip-content="GPX törlés"
                            style={{ display: 'inline-flex' }}
                        >
                            <button
                                type="button"
                                className="btn-icon"
                                disabled={!gpxGeojson}
                                aria-label="GPX törlés"
                                onClick={handleClearGpx}
                            >
                                <Icon name='route_off' scale={0.8} color='var(--color-text)' />
                            </button>
                        </span>
                        <span
                            data-tooltip-id="hiking-tooltip"
                            data-tooltip-content="Helyi adatbázis törlés"
                            style={{ display: 'inline-flex' }}
                        >
                            <button
                                type="button"
                                className="btn-icon"
                                disabled={pendingEditsCount === 0}
                                aria-label="Helyi adatbázis törlés"
                                onClick={() => askConfirm(
                                    'Törlés',
                                    `A helyi adatbázisban ${pendingEditsCount} módosítás van (${mountain.label}).
                                    Biztosan folytatod?`,
                                    forceRefresh
                                )}
                            >
                                <Icon name='database_del' scale={0.8} color='var(--color-text)' />
                            </button>
                        </span>
                        <span
                            data-tooltip-id="hiking-tooltip"
                            data-tooltip-content="Feltöltés"
                            style={{ display: 'inline-flex', marginLeft: 'auto' }}
                        >
                            <button
                                type="button"
                                className="btn-icon"
                                disabled={pendingEditsCount === 0}
                                aria-label="Feltöltés"
                                onClick={() => askConfirm(
                                    'Feltöltés',
                                    `${mountain.label} adatainak feltöltése az adatbázisba?
                                    A helyi adatbázisban ${pendingEditsCount} módosítás van.`,
                                    handleSync
                                )}
                            >
                                <Icon name='upload' scale={0.8} color='var(--color-text)' />
                            </button>
                        </span>

                        <Tooltip id="hiking-tooltip" className='tooltip' place="bottom"/>

                    </div>
                    <div className='layout-content'>
                    <HikingRouteTable 
                        selectedWays={selectedWays}
                        selectedRelations={selectedRelations}
                        gpxTime={gpxTime}
                        setSelectedWaysView={setSelectedWaysView}
                        onSetVisited={handleConfirmVisited}
                    />
                    </div>
                </div>
            </div>
            <div className='layout-footer'>
                <span>Letöltött geojson: {geojson?.metadata?.created_at?.slice(0, 10) ?? '-'}</span> 
                <span>Betöltött gpx: {gpxGeojson?.features[0]?.properties.name ?? '-'}</span>
                <Icon name='info' scale={0.8}
                    onClick={() => 
                        setShowStats(true)
                    }
                    color='#F2E7D5'
                    style={{marginLeft: 'auto'}}
                />
            </div>
        </div>

        <LoadingOverlay open={loading} />

        {showStats && (
            <HikingRouteStat geojson={geojson} onClose={() => setShowStats(false)} />
        )}

        <ConfirmDialog
            open={!!confirmState}
            cancel={confirmState?.cancel ?? true}
            title={confirmState?.title}
            text={confirmState?.text}
            onCancel={() => setConfirmState(null)}
            onConfirm={() => {
                confirmState?.onConfirm();
                setConfirmState(null);
            }}
        />

        <ConfirmDialog
            open={!!error}
            cancel={false}
            title="Hiba"
            text={error?.message ?? ''}
            onConfirm={() => {}}
        />

        <GpxDialog
            open={gpxDialogOpen}
            onCancel={() => setGpxDialogOpen(false)}
            onSelect={handleGpxDialogSelect}
            usedFiles={usedGpxNames}
        />
        </>
    );
}