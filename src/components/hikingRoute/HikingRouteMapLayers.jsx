export const baseMap = {
    dragRotate: false,
    interactiveLayerIds: ['way-hitbox', 'cut-point'],
    //initialViewState: { longitude: 19.826587, latitude: 47.9263058, zoom: 12 },
    style: { width: '100%', height: '100%' },
    mapStyle: "https://tiles.openfreemap.org/styles/bright"
}

export const wayHitbox = {
    paint: {
        'line-color': 'transparent',
        'line-width': 20,
    }
}

export const edited = {
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
        'line-color': [
            'match', ['get', 'editKind'],
            'cut', '#8E3B63', 
            '#C77DA5'
        ],
        'line-width': [
            'interpolate', ['linear'], ['zoom'],
            10, 8,
            13, 14
        ],
        'line-opacity': 0.6,
        'line-blur': 1
    }
}

export const gpx = {
    paint: { 
        'line-color': '#B5603E', 
        'line-width': [
            'interpolate',['linear'],['zoom'],
            10, 8,
            13, 15
        ], 
        'line-opacity': 0.5
    },
    layout: {
        'line-join': 'round',
        'line-cap': 'round',
    }
}
export const gpxName = {
    minzoom : 13,
    layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 250,
        'text-field': ['get', 'name'],
        'text-size': { base: 1, stops: [[12, 10],[16, 10],[20, 22]]},
        'text-anchor': 'top', 'text-offset': [0, 1.2],
    },
    paint: {
        'text-color': '#B5603E',
        'text-halo-color': '#fff',
        'text-halo-width': 1,
    }
}

export const hiking = {
    paint: { 
        'line-color': '#D4813A', 
        'line-width': 2, 'line-opacity': 0.8 
    },
    layout: {
        'line-join': 'round',
        'line-cap': 'round',
    }
}

export const visited = {
    paint: { 
        'line-color': '#7A9E6F', 
        'line-width': 3, 'line-opacity': 0.8 
    },
    layout: {
        'line-join': 'round',
        'line-cap': 'round',
    }
}

export const all_selected = {
    paint: { 
        'line-color': '#A8C4CC',
        'line-width': 10,
        'line-opacity': 0.6
    },
    layout: {
        'line-join': 'round',
        'line-cap': 'round',
    }
}

export const selected = {
    paint: { 
        'line-color': '#5B8FA8',
        'line-width': 4 
    },
    layout: {
        'line-join': 'round',
        'line-cap': 'round',
    }
}
export const selectedVisited = {
    paint: { 
        'line-color': '#3D5A73',
        'line-width': 4
    },
    layout: {
        'line-join': 'round',
        'line-cap': 'round',
    }
}

export const selectedLabel = {
    minzoom : 13,
    layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 200,
        'text-field': ['get', 'originalId'],
        'text-size': { base: 1, stops: [[13, 12],[16, 12],[20, 22]]},
        'text-anchor': 'bottom', 'text-offset': [0, -1.2],
    },
    paint: {
        'text-color': '#5B8FA8',
        'text-halo-color': '#4A2E1F',
        'text-halo-width': 0.2,
    }
}

export const cut = {
    paint: {
        'line-color': '#3A8D60',
        'line-width': 4 
    }
}

export const cutPoint = {
    minzoom: 13,
    paint: {
        'circle-radius': [
            'case',
            ['boolean', ['feature-state', 'hover'], false],
            8,
            5
        ],
        'circle-color': '#3A8D60',
        'circle-stroke-width': 2,
        'circle-stroke-color': '#ffffff'
    }
}

export const empty = {
    type: "FeatureCollection",
    features: []
}