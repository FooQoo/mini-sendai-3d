// Generates assets/style.json, the look of the base map.
//
//   node scripts/sendai/gen-style.mjs
//
// This style is written from scratch for OpenStreetMap vector tiles in the
// OpenMapTiles schema served by OpenFreeMap. It replaces the upstream style,
// which only works with Mapbox's own tiles. The "mt3d:*" metadata is the
// convention by which map.js changes the opacity in each view mode.
import fs from 'node:fs';

const zoomed = (...stops) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops];
const linear = (...stops) => ['interpolate', ['linear'], ['zoom'], ...stops];
const name = ['coalesce', ['get', 'name:ja'], ['get', 'name']];

const ground = {
    'mt3d:opacity-effect': true,
    'mt3d:opacity': 1,
    'mt3d:opacity-route': 0.1,
    'mt3d:opacity-underground': 0.0625,
    'mt3d:opacity-underground-route': 0.025
};

const area = (id, sourceLayer, color, filter, options = {}) => Object.assign({
    id,
    type: 'fill',
    source: 'openmaptiles',
    'source-layer': sourceLayer,
    metadata: ground,
    paint: {'fill-color': color}
}, filter ? {filter} : {}, options);

const line = (id, sourceLayer, color, width, filter, options = {}) => Object.assign({
    id,
    type: 'line',
    source: 'openmaptiles',
    'source-layer': sourceLayer,
    metadata: ground,
    layout: {'line-cap': 'round', 'line-join': 'round'},
    paint: {'line-color': color, 'line-width': width}
}, filter ? {filter} : {}, options);

const label = (id, sourceLayer, size, filter, layout = {}, options = {}) => Object.assign({
    id,
    type: 'symbol',
    source: 'openmaptiles',
    'source-layer': sourceLayer,
    metadata: {'mt3d:label': true},
    layout: Object.assign({
        'text-field': name,
        'text-font': ['Noto Sans Regular'],
        'text-size': size,
        'text-max-width': 8,
        'text-padding': 6
    }, layout),
    paint: {
        'text-color': 'hsl(210, 8%, 32%)',
        'text-halo-color': 'hsla(0, 0%, 100%, .9)',
        'text-halo-width': 1.2,
        'text-halo-blur': .4
    }
}, filter ? {filter} : {}, options);

const oneOf = (key, ...values) => ['match', ['get', key], values, true, false];
const oneOfGeometry = type => ['match', ['geometry-type'], [type, `Multi${type}`], true, false];
const inTunnel = ['==', ['get', 'brunnel'], 'tunnel'];
const isBridge = ['==', ['get', 'brunnel'], 'bridge'];

const roadClasses = [
    {id: 'path', classes: ['path', 'track'], minzoom: 15, color: '#f4f2ee', width: zoomed(15, .6, 18, 4, 20, 10)},
    {id: 'service', classes: ['service'], minzoom: 14, color: '#fbfbfa', casing: '#d9dbdc', width: zoomed(14, .6, 18, 7, 20, 20)},
    {id: 'minor', classes: ['minor', 'busway'], minzoom: 12, color: '#ffffff', casing: '#d3d6d8', width: zoomed(12, .4, 14, 1.8, 18, 13, 20, 40)},
    {id: 'tertiary', classes: ['tertiary'], minzoom: 11, color: '#ffffff', casing: '#cbcfd2', width: zoomed(11, .6, 14, 3.2, 18, 19, 20, 56)},
    {id: 'main', classes: ['primary', 'secondary'], minzoom: 8, color: '#fff3d6', casing: '#d9c7a0', width: zoomed(8, .5, 12, 1.8, 14, 4.6, 18, 25, 20, 70)},
    {id: 'motorway', classes: ['motorway', 'trunk'], minzoom: 5, color: '#fbdca8', casing: '#d8b57a', width: zoomed(5, .5, 10, 1.6, 14, 5.4, 18, 28, 20, 78)}
];
const widen = width => width.map((v, i) => (i > 3 && i % 2 === 0 ? +(v + Math.min(v * .5, 2.4)).toFixed(2) : v));

const layers = [
    {
        id: 'background',
        type: 'background',
        metadata: Object.assign({}, ground, {
            'mt3d:opacity-route': 1,
            'mt3d:opacity-underground': 0,
            'mt3d:opacity-underground-route': 0
        }),
        paint: {'background-color': '#edeeea'}
    },
    {
        id: 'background-underground',
        type: 'background',
        metadata: {
            'mt3d:opacity-effect': true,
            'mt3d:opacity': 0,
            'mt3d:opacity-underground': 1
        },
        paint: {'background-color': '#30343c', 'background-opacity': 0}
    },
    area('residential', 'landuse', '#e7e8e6', oneOf('class', 'residential', 'suburb', 'neighbourhood')),
    area('commercial', 'landuse', '#ece6e2', oneOf('class', 'commercial', 'retail')),
    area('industrial', 'landuse', '#e4e4ea', oneOf('class', 'industrial', 'railway', 'garages')),
    area('school', 'landuse', '#eee9d8', oneOf('class', 'school', 'university', 'college', 'kindergarten', 'library')),
    area('hospital', 'landuse', '#f1e1e1', oneOf('class', 'hospital')),
    area('farmland', 'landcover', '#e7ecd6', ['==', ['get', 'class'], 'farmland']),
    area('wood', 'landcover', '#c3d9b7', ['==', ['get', 'class'], 'wood']),
    area('grass', 'landcover', '#d5e6c7', oneOf('class', 'grass', 'wetland')),
    area('sand', 'landcover', '#efe7cd', oneOf('class', 'sand', 'rock')),
    area('park', 'park', '#cbe2bf', null, {paint: {'fill-color': '#cbe2bf', 'fill-opacity': .45}}),
    area('pitch', 'landuse', '#c9e0c0', oneOf('class', 'pitch', 'stadium', 'playground', 'track', 'cemetery')),
    line('waterway', 'waterway', '#a3cbe3', zoomed(9, .4, 14, 2, 18, 9), ['!=', ['get', 'brunnel'], 'tunnel'], {minzoom: 9}),
    area('water', 'water', '#a3cbe3', ['!=', ['get', 'brunnel'], 'tunnel']),
    area('aeroway-area', 'aeroway', '#dcdfe5', oneOfGeometry('Polygon'), {minzoom: 10}),
    line('aeroway-line', 'aeroway', '#f8f9fb', ['interpolate', ['exponential', 1.5], ['zoom'],
        10, ['match', ['get', 'class'], 'runway', 2, .4],
        18, ['match', ['get', 'class'], 'runway', 110, 34]
    ], oneOfGeometry('LineString'), {minzoom: 10}),
    area('building-ground', 'building', '#d9dadd', null, {
        minzoom: 13,
        paint: {'fill-color': '#d9dadd', 'fill-opacity': linear(13, 0, 13.6, 1)}
    }),
    line('road-tunnel', 'transportation', '#dfe1e2', roadClasses[4].width,
        ['all', inTunnel, oneOf('class', 'motorway', 'trunk', 'primary', 'secondary', 'tertiary')], {minzoom: 12}),
    // The surface and the bridges are drawn in turn so that bridges stay on top
    ...[false, true].flatMap(bridge => {
        const position = bridge ? isBridge : ['all', ['!', inTunnel], ['!', isBridge]],
            postfix = bridge ? '-bridge' : '',
            filter = classes => ['all', position, oneOf('class', ...classes), oneOfGeometry('LineString')];

        return [
            ...roadClasses.filter(({casing}) => casing).map(({id, classes, minzoom, casing, width}) =>
                line(`road-${id}-casing${postfix}`, 'transportation', casing, widen(width), filter(classes), {
                    minzoom: Math.max(minzoom, 11),
                    layout: {'line-cap': bridge ? 'butt' : 'round', 'line-join': 'round'}
                })
            ),
            ...roadClasses.map(({id, classes, minzoom, color, width}) =>
                line(`road-${id}${postfix}`, 'transportation', color, width, filter(classes), {minzoom})
            )
        ];
    }),
    // The railways of the base map are not drawn, since the app draws its own.
    line('boundary', 'boundary', '#a7a2b8', linear(4, .6, 14, 1.6),
        ['all', ['<=', ['get', 'admin_level'], 7], ['!=', ['get', 'maritime'], 1]], {
            paint: {'line-color': '#a7a2b8', 'line-width': linear(4, .6, 14, 1.6), 'line-dasharray': [3, 2]}
        }),
    {
        id: 'building-underground',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'building',
        minzoom: 14,
        metadata: {
            'mt3d:opacity-effect': true,
            'mt3d:opacity': 0,
            'mt3d:opacity-underground': .14,
            'mt3d:opacity-underground-route': .05
        },
        paint: {'fill-color': '#8a93a6', 'fill-opacity': 1}
    },
    // Anchor below which the railways and the vehicles are inserted
    {
        id: 'trees',
        type: 'background',
        layout: {visibility: 'none'},
        paint: {'background-color': '#ffffff'}
    },
    {
        id: '3d-building',
        type: 'fill-extrusion',
        source: 'openmaptiles',
        'source-layer': 'building',
        // Flat buildings at lower zoom levels would hide the railways
        minzoom: 14.4,
        filter: ['!=', ['get', 'hide_3d'], true],
        metadata: {
            'mt3d:opacity-effect': true,
            'mt3d:opacity': 1,
            'mt3d:opacity-route': 0.1,
            'mt3d:opacity-underground': 0,
            'mt3d:opacity-underground-route': 0,
            'mt3d:color': '#e3e4e8'
        },
        paint: {
            'fill-extrusion-color': '#e3e4e8',
            'fill-extrusion-height': linear(14.4, 0, 15, ['coalesce', ['get', 'render_height'], 5]),
            'fill-extrusion-base': linear(14.4, 0, 15, ['coalesce', ['get', 'render_min_height'], 0]),
            'fill-extrusion-opacity': linear(14.4, 0, 14.8, .72),
            'fill-extrusion-vertical-gradient': true
        }
    },
    // The first label layer. Its id is used as an anchor.
    label('poi', 'poi', linear(15, 10.5, 18, 12.5), ['all',
        ['!', oneOf('class', 'railway', 'bus', 'entrance', 'ferry_terminal')],
        ['<=', ['get', 'rank'], ['step', ['zoom'], 6, 16, 16, 17, 40, 18, 1000]]
    ], {'text-max-width': 9}, {minzoom: 15}),
    label('road-label', 'transportation_name', linear(13, 10, 18, 13), oneOf('class', 'motorway', 'trunk', 'primary', 'secondary', 'tertiary'), {
        'symbol-placement': 'line',
        'text-rotation-alignment': 'map',
        'symbol-spacing': 350,
        'text-max-angle': 35
    }, {minzoom: 13.5}),
    label('water-label', 'water_name', linear(8, 11, 14, 13), null, {'text-font': ['Noto Sans Italic']}),
    label('peak-label', 'mountain_peak', 11, null, {}, {minzoom: 11}),
    label('place-neighbourhood', 'place', linear(14, 10.5, 16, 13), oneOf('class', 'neighbourhood', 'quarter', 'hamlet', 'isolated_dwelling'), {}, {minzoom: 14.8}),
    label('place-suburb', 'place', linear(10, 11, 15, 14), oneOf('class', 'suburb', 'village'), {}, {minzoom: 10}),
    label('airport-label', 'aerodrome_label', 12, null, {}, {minzoom: 9}),
    label('place-town', 'place', linear(7, 11, 14, 16), oneOf('class', 'town'), {}, {minzoom: 7, maxzoom: 15}),
    label('place-city', 'place', linear(5, 12, 13, 21), oneOf('class', 'city'), {'text-font': ['Noto Sans Bold']}, {maxzoom: 14}),
    label('place-state', 'place', 13, oneOf('class', 'state', 'province', 'country'), {}, {maxzoom: 7})
];

const style = {
    version: 8,
    name: 'Mini Sendai 3D',
    center: [140.8822, 38.2602],
    zoom: 14,
    sources: {
        openmaptiles: {
            type: 'vector',
            url: 'https://tiles.openfreemap.org/planet'
        }
    },
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    layers
};

fs.writeFileSync('assets/style.json', `${JSON.stringify(style, null, 4)}\n`);
console.log(`Generated assets/style.json (${layers.length} layers)`);
