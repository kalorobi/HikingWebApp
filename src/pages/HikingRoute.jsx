import { useEffect, useRef, useState, useCallback } from 'react';
import { useParams, useNavigate} from 'react-router-dom';
import { useGeojson } from '../components/hikingRoute/useGeojson';
import { resolveMountain } from '../utils/mountains';
import { useSelectedWays } from '../components/hikingRoute/useSelectedWays';
import HikingRouteMap from '../components/hikingRoute/HikingRouteMap';
import HikingRouteTable from '../components/hikingRoute/HikingRouteTable';
import { gpxToGeoJSON } from '../utils/gpxToGeojson';
import { Tooltip } from 'react-tooltip';
import IconButton from '../components/common/IconButton';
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
    const [gpxLoading, setGpxLoading] = useState(false);
    const [syncing, setSyncing] = useState(false);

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
        setGpxLoading(true);
        try {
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
        } finally {
            setGpxLoading(false);
        }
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
        setSyncing(true);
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
        } finally {
            setSyncing(false);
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
                        <IconButton
                            icon='undo'
                            tooltip='Visszavonás'
                            tooltipId='hiking-tooltip'
                            disabled={pendingEditsCount === 0}
                            onClick={undoLastEdit}
                        />
                        <IconButton
                            icon='route'
                            tooltip='GPX betöltés'
                            tooltipId='hiking-tooltip'
                            onClick={() => setGpxDialogOpen(true)}
                        />
                        <IconButton
                            icon='route_ok'
                            tooltip='GPX hozzáadás'
                            tooltipId='hiking-tooltip'
                            disabled={!gpxGeojson}
                            onClick={() => askConfirm(
                                'GPX rögzítés',
                                `GPX feldolgozás megtörtént?
                                    ${gpxGeojson?.features[0]?.properties.name ?? null}`,
                                handleGpxOk
                            )}
                        />
                        <IconButton
                            icon='route_off'
                            tooltip='GPX törlés'
                            tooltipId='hiking-tooltip'
                            disabled={!gpxGeojson}
                            onClick={handleClearGpx}
                        />
                        <IconButton
                            icon='database_del'
                            tooltip='Helyi adatbázis törlés'
                            tooltipId='hiking-tooltip'
                            disabled={pendingEditsCount === 0}
                            onClick={() => askConfirm(
                                'Törlés',
                                `A helyi adatbázisban ${pendingEditsCount} módosítás van (${mountain.label}).
                                    Biztosan folytatod?`,
                                forceRefresh
                            )}
                        />
                        <IconButton
                            icon='upload'
                            tooltip='Feltöltés'
                            tooltipId='hiking-tooltip'
                            disabled={pendingEditsCount === 0}
                            alignEnd
                            onClick={() => askConfirm(
                                'Feltöltés',
                                `${mountain.label} adatainak feltöltése az adatbázisba?
                                    A helyi adatbázisban ${pendingEditsCount} módosítás van.`,
                                handleSync
                            )}
                        />

                        <Tooltip id="hiking-tooltip" className='tooltip' place="bottom"/>

                    </div>
                    <HikingRouteTable 
                        selectedWays={selectedWays}
                        selectedRelations={selectedRelations}
                        gpxTime={gpxTime}
                        setSelectedWaysView={setSelectedWaysView}
                        onSetVisited={handleConfirmVisited}
                    />
                </div>
            </div>
            <div className='layout-footer'>
                <span>Letöltött geojson: {geojson?.metadata?.created_at?.slice(0, 10) ?? '-'}</span> 
                <span>Betöltött gpx: {gpxGeojson?.features[0]?.properties.name ?? '-'}</span>
                <IconButton
                    icon="info"
                    scale={0.8}
                    alignEnd
                    ariaLabel="Statisztika"
                    onClick={() => setShowStats(true)}
                />
            </div>
        </div>

        <LoadingOverlay open={loading || gpxLoading || syncing} text={syncing ? 'Feltöltés...' : 'Betöltés...'} />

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