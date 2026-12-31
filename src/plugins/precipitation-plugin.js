import {MercatorCoordinate} from '../maplibre';
import {addColor, clamp} from '../helpers/helpers';
import {getBrightness} from '../helpers/helpers-mapbox';
import {compileShader, linkProgram} from '../helpers/helpers-webgl';
import cloudSvg from '@fortawesome/fontawesome-free/svgs/solid/cloud-showers-heavy.svg';

// RainViewer's Weather Maps API: free for personal and educational use without an
// API key, provided that the source is credited with a link. It allows zoom
// levels up to 7 and 100 requests per minute, and is updated every 10 minutes.
// https://www.rainviewer.com/api.html
const CATALOG_URL = 'https://api.rainviewer.com/public/weather-maps.json';
const ATTRIBUTION = '<a href="https://www.rainviewer.com/" target="_blank">Weather data by RainViewer</a>';
const TILE_OPTIONS = '2/0_1.png';
const TILE_SIZE = 256;
const MAX_TILE_ZOOM = 7;
const REFRESH_INTERVAL = 300000;

const PARTICLE_COUNT = 14000;
// Below this zoom level, only the cloud overlay is shown
const MIN_PARTICLE_ZOOM = 9;

// Radar echoes weaker than this (in dBZ) hardly reach the ground
const MIN_DBZ = 5;

// Colors of the tiles as RRGGBBAA, from -10 dBZ in steps of 1 dBZ. The table is
// taken from mapbox-gl-rain-layer (MIT License, (c) Akihiko Kusanagi), which the
// upstream precipitation plugin is built on.
const RAIN_COLORS = (
    '63615914 66635A19 69665C1E 6C685D24 6F6B5F29 726E612E 75706234 78736439 7C75653E 7F786744 ' +
    '827B6949 857D6A4E 88806C54 8B826D59 8E856F5E 92887164 9E93756E AA9E7978 B6A97E82 C2B4828C ' +
    'CEC08796 D2C48BA0 D6C88FAA DACC93B4 DED097BE 88DDEEFF 6CD1EBFF 51C5E8FF 36BAE5FF 1BAEE2FF ' +
    '00A3E0FF 009AD5FF 0091CAFF 0088BFFF 007FB4FF 0077AAFF 0070A3FF 00699CFF 006295FF 005B8EFF ' +
    '005588FF 005180FF 004E78FF 004A70FF 004768FF FFEE00FF FFE000FF FFD200FF FFC500FF FFB700FF ' +
    'FFAA00FF FF9F00FF FF9500FF FF8B00FF FF8100FF FF4400FF F23600FF E62800FF D91B00FF CD0D00FF ' +
    'C10000FF A80000FF 8F0000FF 760000FF 5D0000FF FFAAFFFF FF9FFFFF FF95FFFF FF8BFFFF FF81FFFF ' +
    'FF77FFFF FF6CFFFF FF62FFFF FF58FFFF FF4EFFFF FFFFFFFF FFFFFFFF FFFFFFFF FFFFFFFF FFFFFFFF ' +
    'FFFFFFFF FFFFFFFF FFFFFFFF FFFFFFFF FFFFFFFF 00FF00FF'
).split(' ');
const SNOW_COLORS = (
    'CFFFFF00 CEFFFF0C CDFFFF19 CCFFFF26 CBFFFF33 CBFFFF3F CAFFFF4C C9FFFF59 C8FFFF66 C7FFFF72 ' +
    'C7FFFF7F C6FFFF8C C5FFFF99 C4FFFFA5 C3FFFFB2 C3FFFFBF C2FFFFCC C1FFFFD8 C0FFFFE5 BFFFFFF2 ' +
    'BFFFFFFF B8F8FFFF B2F2FFFF ABEBFFFF A5E5FFFF 9FDFFFFF 98D8FFFF 92D2FFFF 8BCBFFFF 85C5FFFF ' +
    '7FBFFFFF 78B8FFFF 72B2FFFF 6BABFFFF 65A5FFFF 5F9FFFFF 5B9BFFFF 5898FFFF 5595FFFF 5292FFFF ' +
    '4F8FFFFF 4B8BFFFF 4888FFFF 4585FFFF 4282FFFF 3F7FFFFF 3B7BFFFF 3878FFFF 3575FFFF 3272FFFF ' +
    '2F6FFFFF 2B6BFFFF 2868FFFF 2565FFFF 2262FFFF 1F5FFFFF 1B5BFFFF 1858FFFF 1555FFFF 1252FFFF ' +
    '0F4FFFFF 0C4BFFFF 0948FFFF 0645FFFF 0242FFFF 003FFFFF 003BFFFF 0038FFFF 0035FFFF 0032FFFF ' +
    '002FFFFF 002BFFFF 0028FFFF 0025FFFF 0022FFFF 001FFFFF 001BFFFF 0018FFFF 0015FFFF 0012FFFF ' +
    '000FFFFF 000CFFFF 0009FFFF 0006FFFF 0002FFFF 0000FFFF'
).split(' ');
const MIN_TABLE_DBZ = -10;

const VERTEX_SHADER = `#version 300 es
precision highp float;
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 random;
uniform mat4 matrix;      // From the units of the region, centered at the map center
uniform vec2 center;      // Position of the map center in the grid of the region
uniform vec4 texturePos;  // Offset and scale to the texture coordinates
uniform vec2 pixel;       // Size of a pixel in clip space
uniform float height;
uniform float time;
uniform sampler2D radar;
out float vAlpha;
out float vSnow;

void main() {
    // Particles stay at their location on the ground while the map moves
    vec2 offset = fract(random.xy - center + 0.5) - 0.5;
    vec2 data = texture(radar, texturePos.xy + offset * texturePos.zw).rg;
    float dbz = data.r * 255.0 - 32.0;
    float rate = pow(pow(10.0, dbz / 10.0) / 200.0, 0.625);
    float density = dbz < ${MIN_DBZ}.0 ? 0.0 : clamp(0.1 + 0.3 * pow(rate, 0.5), 0.0, 1.0);
    float snow = step(0.5, data.g);

    if (fract(random.w * 7.31) >= density) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
    }

    float speed = mix(1.1, 0.16, snow) * (0.8 + 0.4 * random.w);
    float z = fract(random.z - time * speed);
    float size = mix(0.028, 0.0, snow) * (0.7 + 0.6 * random.w);
    vec2 sway = snow * 0.004 * vec2(sin(time * 1.3 + random.w * 40.0), cos(time * 1.1 + random.z * 40.0));
    vec4 bottom = matrix * vec4(offset + sway, z * height, 1.0);
    vec4 top = matrix * vec4(offset + sway, (z + size) * height, 1.0);

    if (bottom.w <= 0.0 || top.w <= 0.0) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
    }

    // Lines for rain and dots for snow, with a constant width on the screen
    vec4 position = mix(bottom, top, corner.y);
    vec2 extent = mix(vec2(0.7, 0.0), vec2(1.7, 1.7), snow);
    position.xy += vec2(corner.x, corner.y * 2.0 - 1.0) * extent * pixel * position.w;
    gl_Position = position;

    vAlpha = 1.0 - smoothstep(0.36, 0.5, length(offset));
    vSnow = snow;
}`;

const FRAGMENT_SHADER = `#version 300 es
precision mediump float;
in float vAlpha;
in float vSnow;
uniform vec4 rainColor;
uniform vec4 snowColor;
out vec4 fragColor;

void main() {
    vec4 color = mix(rainColor, snowColor, vSnow);
    fragColor = vec4(color.rgb, color.a * vAlpha);
}`;

const toRGBA = hex => [0, 2, 4, 6].map(i => parseInt(hex.slice(i, i + 2), 16));

const colorTable = [].concat(
    RAIN_COLORS.map((hex, i) => ({color: toRGBA(hex), level: i + MIN_TABLE_DBZ + 32, snow: 0})),
    SNOW_COLORS.map((hex, i) => ({color: toRGBA(hex), level: i + MIN_TABLE_DBZ + 32, snow: 255}))
);
const colorCache = new Map([[0, [0, 0]]]);

// Returns [dBZ + 32, 255 if snow]. Browsers may alter the colors of translucent
// pixels slightly, so the nearest color in the table is used.
function getLevel(r, g, b, a) {
    const key = ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
    let result = colorCache.get(key);

    if (!result) {
        let min = Infinity;

        for (const {color, level, snow} of colorTable) {
            const d = (color[0] - r) ** 2 + (color[1] - g) ** 2 + (color[2] - b) ** 2 + 4 * (color[3] - a) ** 2;

            if (d < min) {
                min = d;
                result = [level, snow];
            }
        }
        colorCache.set(key, result);
    }
    return result;
}

function decodeImage(bitmap) {
    const canvas = document.createElement('canvas');

    canvas.width = canvas.height = TILE_SIZE;

    const context = canvas.getContext('2d', {willReadFrequently: true}),
        levels = new Uint8Array(TILE_SIZE * TILE_SIZE * 2);

    context.drawImage(bitmap, 0, 0, TILE_SIZE, TILE_SIZE);

    const {data} = context.getImageData(0, 0, TILE_SIZE, TILE_SIZE);

    for (let i = 0; i < TILE_SIZE * TILE_SIZE; i++) {
        if (data[i * 4 + 3]) {
            levels.set(getLevel(data[i * 4], data[i * 4 + 1], data[i * 4 + 2], data[i * 4 + 3]), i * 2);
        }
    }
    return levels;
}

/**
 * Custom layer that draws falling rain and snow around the center of the map.
 */
class PrecipitationLayer {

    constructor(id) {
        const me = this;

        me.id = id;
        me.type = 'custom';
        me.renderingMode = '3d';
    }

    onAdd(map, gl) {
        const me = this,
            program = me.program = linkProgram(gl,
                compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER, 'PrecipitationLayer'),
                compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER, 'PrecipitationLayer'),
                'PrecipitationLayer'
            ),
            random = new Float32Array(PARTICLE_COUNT * 4);

        me.map = map;
        me.gl = gl;
        me.locations = {};
        for (const name of ['matrix', 'center', 'texturePos', 'pixel', 'height', 'time', 'radar', 'rainColor', 'snowColor']) {
            me.locations[name] = gl.getUniformLocation(program, name);
        }

        for (let i = 0; i < random.length; i++) {
            random[i] = Math.random();
        }

        me.vertexArray = gl.createVertexArray();
        me.buffers = [new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]), random].map((data, i) => {
            const buffer = gl.createBuffer();

            gl.bindVertexArray(me.vertexArray);
            gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
            gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
            gl.enableVertexAttribArray(i);
            gl.vertexAttribPointer(i, i ? 4 : 2, gl.FLOAT, false, 0, 0);
            gl.vertexAttribDivisor(i, i);
            return buffer;
        });
        gl.bindVertexArray(null);
    }

    onRemove(map, gl) {
        const me = this;

        gl.deleteProgram(me.program);
        gl.deleteVertexArray(me.vertexArray);
        for (const buffer of me.buffers) {
            gl.deleteBuffer(buffer);
        }
        gl.deleteTexture(me.texture);
        delete me.texture;
        delete me.map;
    }

    /**
     * Returns the square area where the particles are drawn, in mercator units.
     * Its size only changes in powers of 2, so that the particles stay still.
     * @returns {Object} Object with the center (x, y) and the size
     */
    getRegion() {
        const {map} = this,
            {x, y} = MercatorCoordinate.fromLngLat(map.getCenter()),
            {cameraToCenterDistance, worldSize} = map.transform;

        return {x, y, size: Math.pow(2, Math.ceil(Math.log2(cameraToCenterDistance / worldSize * 3.5)))};
    }

    /**
     * Sets the radar data.
     * @param {Object} data - Object with the position (x, y) and the size (width,
     *     height) in mercator units, the number of tiles (columns, rows) and the
     *     tiles (an array of the levels, or undefined if missing)
     */
    setData(data) {
        const me = this,
            gl = me.gl,
            {columns, rows, tiles} = data;

        me.data = data;
        me.texture = me.texture || gl.createTexture();
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, me.texture);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, columns * TILE_SIZE, rows * TILE_SIZE, 0, gl.RG, gl.UNSIGNED_BYTE,
            new Uint8Array(columns * rows * TILE_SIZE * TILE_SIZE * 2));
        tiles.forEach((levels, i) => {
            if (levels) {
                gl.texSubImage2D(gl.TEXTURE_2D, 0, i % columns * TILE_SIZE, Math.floor(i / columns) * TILE_SIZE,
                    TILE_SIZE, TILE_SIZE, gl.RG, gl.UNSIGNED_BYTE, levels);
            }
        });
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindTexture(gl.TEXTURE_2D, null);
        // MapLibre keeps track of the texture and pixel store states
        me.map.painter.context.setDirty();
        me.map.triggerRepaint();
    }

    render(gl, matrix) {
        const me = this,
            {map, locations, data} = me;

        if (!data || map.getZoom() < MIN_PARTICLE_ZOOM) {
            return;
        }

        const {x, y, size} = me.getRegion(),
            m = matrix.slice(),
            dark = 1 - clamp(getBrightness(map) / .25, 0, 1),
            mix = (day, night) => day.map((v, i) => v + (night[i] - v) * dark);

        // Move the origin to the map center in double precision
        for (let i = 0; i < 4; i++) {
            m[12 + i] += matrix[i] * x + matrix[4 + i] * y;
            m[i] *= size;
            m[4 + i] *= size;
            m[8 + i] *= size;
        }

        gl.useProgram(me.program);
        gl.bindVertexArray(me.vertexArray);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, me.texture);

        gl.uniform1i(locations.radar, 0);
        gl.uniformMatrix4fv(locations.matrix, false, m);
        gl.uniform2f(locations.center, x / size % 1, y / size % 1);
        gl.uniform4f(locations.texturePos,
            (x - data.x) / data.width, (y - data.y) / data.height, size / data.width, size / data.height);
        gl.uniform2f(locations.pixel, 2 / map.transform.width, 2 / map.transform.height);
        gl.uniform1f(locations.height, .22);
        gl.uniform1f(locations.time, performance.now() / 1000 % 3600);
        gl.uniform4fv(locations.rainColor, mix([.2, .32, .62, .6], [.62, .74, 1, .6]));
        gl.uniform4fv(locations.snowColor, mix([.42, .5, .68, .9], [1, 1, 1, .8]));

        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.depthMask(false);
        gl.disable(gl.CULL_FACE);
        gl.disable(gl.STENCIL_TEST);
        gl.enable(gl.BLEND);
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, PARTICLE_COUNT);

        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.bindVertexArray(null);
    }

}

/**
 * Plugin that shows the current rain and snow observed by the weather radars. It
 * is this fork's counterpart of mt3d-plugin-precipitation, which replaces the
 * internal functions of Mapbox GL JS and doesn't work with MapLibre GL JS.
 */
class PrecipitationPlugin {

    constructor() {
        const me = this;

        me.id = 'precipitation';
        me.iconStyle = {
            backgroundSize: '32px',
            backgroundImage: `url("${addColor(cloudSvg, 'white')}")`
        };
        // The data is only available for the present
        me.clockModes = ['realtime'];
        me.viewModes = ['ground'];
        me.layer = new PrecipitationLayer(me.id);
        me.cloudId = `${me.id}-cloud`;
        me.tiles = new Map();
        me._refresh = me._refresh.bind(me);
        me._update = me._update.bind(me);
    }

    // The name is followed by the state, so that the absence of rain is not
    // mistaken for a failure
    get name() {
        const me = this,
            time = me.frame && new Date(me.frame.time * 1000)
                .toLocaleTimeString('ja-JP', {hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Tokyo'}),
            status = !me.enabled ? undefined :
            me.failed ? ['データを読めません', 'data unavailable'] :
            !me.visible ? ['現在時刻の地上表示だけで出ます', 'only for the present, above ground'] :
            !me.layer.data ? ['読み込み中', 'loading'] : {
                none: [`${time}現在、画面の中心に雨雲なし`, `none at the map center as of ${time}`],
                rain: [`${time}現在、画面の中心は雨`, `rain at the map center as of ${time}`],
                snow: [`${time}現在、画面の中心は雪`, `snow at the map center as of ${time}`]
            }[me._getCenterWeather()],
            [ja, en] = status ? status.map(text => `<br><small>${text}</small>`) : ['', ''];

        return {ja: `雨雲${ja}`, en: `Rain and snow${en}`};
    }

    onAdd(map) {
        const me = this;

        me.map = map;
        map.addLayer(me.layer);
    }

    onRemove(map) {
        const me = this;

        me._removeCloud();
        map.removeLayer(me.id);
    }

    onEnabled() {
        const me = this;

        me.enabled = true;
        me.map.on('moveend', me._update);
        me.timer = setInterval(me._refresh, REFRESH_INTERVAL);
        me._refresh();
    }

    onDisabled() {
        const me = this;

        me.enabled = false;
        me.map.off('moveend', me._update);
        clearInterval(me.timer);
        me._updateName();
    }

    onVisibilityChanged(visible) {
        const me = this,
            visibility = visible ? 'visible' : 'none';

        me.visible = visible;
        me.map.setLayerVisibility(me.id, visibility);
        if (me.map.map.getLayer(me.cloudId)) {
            me.map.setLayerVisibility(me.cloudId, visibility);
        }
        me._update();
    }

    _refresh() {
        const me = this;

        if (document.visibilityState === 'hidden' && me.frame) {
            return;
        }
        fetch(CATALOG_URL).then(response => response.json()).then(({host, radar}) => {
            const frame = radar.past[radar.past.length - 1];

            me.failed = false;
            if (me.frame && me.frame.path === frame.path) {
                return;
            }
            me.frame = frame;
            me.tileUrl = `${host}${frame.path}/${TILE_SIZE}/{z}/{x}/{y}/${TILE_OPTIONS}`;
            me.tiles.clear();
            delete me.tileKey;
            me._addCloud();
            me._update();
        }).catch(error => {
            console.log(error);
            me.failed = true;
            me._updateName();
        });
    }

    // Shows the extent of the clouds on the ground
    _addCloud() {
        const me = this,
            map = me.map.map;

        me._removeCloud();
        map.addSource(me.cloudId, {
            type: 'raster',
            tiles: [me.tileUrl],
            tileSize: TILE_SIZE,
            maxzoom: MAX_TILE_ZOOM,
            attribution: ATTRIBUTION
        });
        map.addLayer({
            id: me.cloudId,
            type: 'raster',
            source: me.cloudId,
            layout: {visibility: me.enabled && me.visible ? 'visible' : 'none'},
            paint: {
                'raster-opacity': ['interpolate', ['linear'], ['zoom'], 9, .38, 14, .12],
                'raster-fade-duration': 0
            }
        }, 'stations-marked-13');
    }

    _removeCloud() {
        const me = this,
            map = me.map.map;

        if (map.getLayer(me.cloudId)) {
            map.removeLayer(me.cloudId);
        }
        if (map.getSource(me.cloudId)) {
            map.removeSource(me.cloudId);
        }
    }

    // Loads the tiles around the map center
    _update() {
        const me = this;

        me._updateName();
        if (!me.enabled || !me.visible || !me.frame) {
            return;
        }

        const {x, y, size} = me.layer.getRegion(),
            z = clamp(Math.floor(Math.log2(2 / size)), 0, MAX_TILE_ZOOM),
            n = Math.pow(2, z),
            [x0, y0, x1, y1] = [x - size / 2, y - size / 2, x + size / 2, y + size / 2]
                .map(v => clamp(Math.floor(v * n), 0, n - 1)),
            columns = x1 - x0 + 1,
            rows = y1 - y0 + 1,
            key = [me.frame.path, z, x0, y0, columns, rows].join('/'),
            promises = [];

        if (me.tileKey === key) {
            return;
        }
        me.tileKey = key;
        for (let ty = y0; ty <= y1; ty++) {
            for (let tx = x0; tx <= x1; tx++) {
                promises.push(me._loadTile(z, tx, ty));
            }
        }
        Promise.all(promises).then(tiles => {
            if (me.tileKey !== key || !me.layer.map) {
                return;
            }
            me.failed = tiles.every(tile => !tile);
            me.layer.setData({x: x0 / n, y: y0 / n, width: columns / n, height: rows / n, columns, rows, tiles});
            me._updateName();
        });
    }

    _loadTile(z, x, y) {
        const me = this,
            tiles = me.tiles,
            url = me.tileUrl.replace('{z}', z).replace('{x}', x).replace('{y}', y);

        if (!tiles.has(url)) {
            tiles.set(url, fetch(url).then(response => {
                if (!response.ok) {
                    throw new Error(`Failed to load a radar tile: ${response.status}`);
                }
                return response.blob();
            }).then(createImageBitmap).then(decodeImage).catch(error => {
                console.log(error);
                tiles.delete(url);
            }));
        }
        return tiles.get(url);
    }

    _getCenterWeather() {
        const {layer} = this,
            {x, y, width, height, columns, rows, tiles} = layer.data,
            center = layer.getRegion(),
            px = Math.floor((center.x - x) / width * columns * TILE_SIZE),
            py = Math.floor((center.y - y) / height * rows * TILE_SIZE),
            levels = tiles[Math.floor(py / TILE_SIZE) * columns + Math.floor(px / TILE_SIZE)],
            index = (py % TILE_SIZE * TILE_SIZE + px % TILE_SIZE) * 2;

        return !levels || !(levels[index] - 32 >= MIN_DBZ) ? 'none' : levels[index + 1] ? 'snow' : 'rain';
    }

    // Updates the text in the layer panel if it is open
    _updateName() {
        const me = this,
            element = me.map.container.querySelector(`#${me.id}-layer > div:last-child`);

        if (element) {
            element.innerHTML = me.name[me.map.lang] || me.name.en;
        }
    }

}

export default function() {
    return new PrecipitationPlugin();
}
