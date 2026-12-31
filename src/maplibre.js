/**
 * MapLibre GL JS adapter.
 *
 * Mini Tokyo 3D was written against Mapbox GL JS v3, which is not open source.
 * This fork renders the base map with MapLibre GL JS (BSD-3-Clause) instead.
 * To keep the rest of the code base as close to upstream as possible (so that
 * upstream changes can still be merged), the few Mapbox-only APIs that the app
 * relies on are provided here on top of MapLibre's public classes:
 *
 *   - Map#getFreeCameraOptions (position.z only)
 *   - Map#setLights / getLights and the evaluated lights and brightness
 *   - custom layers called as render(gl, matrix), and Map#getLayer returning
 *     the custom layer object itself
 *   - Style#getOwnLayer and Style#transition
 *   - the private camera values read by the three.js and deck.gl layers
 *
 * All modules import from this file rather than from 'maplibre-gl' directly.
 */
import maplibregl from 'maplibre-gl';
import {parseCSSColor} from 'csscolorparser';
import {clamp, lerp} from './helpers/helpers';

const {
    Evented, FullscreenControl, LngLat, LngLatBounds, Marker, MercatorCoordinate, Point,
    Map: MapLibreMap,
    NavigationControl: MapLibreNavigationControl,
    Popup: MapLibrePopup,
    Style
} = maplibregl;

// Ratio between the distance to the screen center and the distance to the far
// plane. The three.js layer derives its own far plane from the same value, and
// both must agree for the depth buffer to be shared correctly.
const HORIZON_SHIFT = 0.1;

// Depth in meters below the ground that must stay inside the view frustum so
// that the (vertically exaggerated) underground railways are not clipped.
const UNDERGROUND_DEPTH = 1000;

const DEGREE_TO_RADIAN = Math.PI / 180;

const DEFAULT_LIGHTS = {
    ambient: {color: [255, 255, 255], intensity: .7},
    directional: {color: [255, 255, 255], intensity: .3, direction: [210, 30]}
};

/**
 * Adds the private properties of Mapbox's transform that this app reads to the
 * prototype of MapLibre's transform, and extends the far plane.
 * @param {Object} transform - The transform of a map
 */
/* eslint-disable no-invalid-this */
function patchTransform(transform) {
    const prototype = Object.getPrototypeOf(transform),
        calculateNearFarZ = prototype._calculateNearFarZIfNeeded,
        define = (name, get) => {
            if (!(name in prototype)) {
                Object.defineProperty(prototype, name, {configurable: true, get});
            }
        };

    if (prototype._mt3dPatched) {
        return;
    }
    prototype._mt3dPatched = true;

    define('_nearZ', function() {
        return this.nearZ;
    });
    define('_farZ', function() {
        return this.farZ;
    });
    define('_fov', function() {
        return this.fov * DEGREE_TO_RADIAN;
    });
    define('_pitch', function() {
        return this.pitch * DEGREE_TO_RADIAN;
    });
    define('_horizonShift', () => HORIZON_SHIFT);
    define('_camera', function() {
        return {position: [0, 0, this.cameraToCenterDistance * Math.cos(this.pitch * DEGREE_TO_RADIAN) / this.worldSize]};
    });

    prototype._calculateNearFarZIfNeeded = function(cameraToSeaLevelDistance, pitch, offset) {
        const helper = this._helper;

        calculateNearFarZ.call(this, cameraToSeaLevelDistance, pitch, offset);
        helper._farZ = Math.max(
            cameraToSeaLevelDistance / HORIZON_SHIFT,
            cameraToSeaLevelDistance + UNDERGROUND_DEPTH * helper._pixelPerMeter / Math.cos(pitch)
        );
    };
}
/* eslint-enable no-invalid-this */

Object.defineProperty(Style.prototype, 'transition', {
    configurable: true,
    get() {
        const me = this;

        if (!me._mt3dTransition) {
            me._mt3dTransition = {duration: 300, delay: 0};
        }
        if (me.stylesheet) {
            me.stylesheet.transition = me._mt3dTransition;
        }
        return me._mt3dTransition;
    }
});

Style.prototype.getOwnLayer = function(id) {
    return this._layers[id];
};

function getRelativeLuminance([r, g, b]) {
    const [lr, lg, lb] = [r, g, b].map(v => Math.pow(v / 255, 2.2));

    return .2126 * lr + .7152 * lg + .0722 * lb;
}

function lerpLight(from, to, t) {
    const light = {
        color: from.color.map((v, i) => lerp(v, to.color[i], t)),
        intensity: lerp(from.intensity, to.intensity, t)
    };

    if (to.direction) {
        const [fromAzimuth, fromPolar] = from.direction,
            [toAzimuth, toPolar] = to.direction;

        light.direction = [
            (fromAzimuth + ((toAzimuth - fromAzimuth + 540) % 360 - 180) * t + 360) % 360,
            lerp(fromPolar, toPolar, t)
        ];
    }
    return light;
}

class Map extends MapLibreMap {

    constructor(options) {
        const {customAttribution, attributionControl, antialias} = options;

        super(Object.assign({}, options, {
            maxPitch: options.maxPitch === undefined ? 85 : options.maxPitch,
            attributionControl: attributionControl === false ? false : Object.assign(
                {compact: true}, attributionControl, customAttribution ? {customAttribution} : {}
            ),
            canvasContextAttributes: Object.assign({antialias: antialias !== false}, options.canvasContextAttributes)
        }));

        patchTransform(this.transform);
        // Recalculate the matrices with the extended far plane
        this.jumpTo({zoom: this.getZoom()});
    }

    /**
     * Returns the camera position. Only the altitude is provided, in mercator
     * coordinate units (0 at the ground, 1 is the width of the world).
     * @returns {Object} Object with position.z
     */
    getFreeCameraOptions() {
        const [x, y, z] = this.transform._camera.position;

        return {position: {x, y, z}};
    }

    /**
     * Sets the ambient and directional lights. The change is animated over the
     * global style transition, as Mapbox GL JS does.
     * @param {Array<Object>} lights - Light objects in the Mapbox Style
     *     Specification's format
     * @returns {Map} Returns itself to allow for method chaining
     */
    setLights(lights) {
        const me = this,
            from = {
                ambient: me.getEvaluatedLight('ambient'),
                directional: me.getEvaluatedLight('directional')
            },
            to = {};

        for (const {type, properties} of lights) {
            const {color, intensity, direction} = properties;

            to[type] = {color: parseCSSColor(color).slice(0, 3), intensity};
            if (type === 'directional') {
                to[type].direction = direction[0] === 'literal' ? direction[1] : direction;
            }
        }
        me._lights = lights;
        me._lightTransition = {
            from,
            to: Object.assign({}, from, to),
            start: performance.now(),
            duration: me.style.transition.duration
        };
        me.triggerRepaint();
        return me;
    }

    getLights() {
        return this._lights;
    }

    /**
     * Returns the light of the given type as currently rendered, which may be in
     * the middle of a transition.
     * @param {string} type - 'ambient' or 'directional'
     * @returns {Object} Object with color ([r, g, b], each 0-255), intensity (0-1)
     *     and, for the directional light, direction ([azimuthal, polar] in degrees)
     */
    getEvaluatedLight(type) {
        const transition = this._lightTransition;

        if (!transition) {
            return DEFAULT_LIGHTS[type];
        }

        const {from, to, start, duration} = transition,
            t = duration > 0 ? clamp((performance.now() - start) / duration, 0, 1) : 1;

        return t === 1 ? to[type] : lerpLight(from[type], to[type], t);
    }

    /**
     * Returns the brightness of the scene derived from both lights.
     * @returns {number} The brightness (0-1)
     */
    getBrightness() {
        const ambient = this.getEvaluatedLight('ambient'),
            directional = this.getEvaluatedLight('directional'),
            ambientLuminance = getRelativeLuminance(ambient.color) * ambient.intensity,
            directionalLuminance = getRelativeLuminance(directional.color) * directional.intensity *
                clamp(1 - directional.direction[1] / 90, 0, 1);

        return (ambientLuminance + directionalLuminance) / 2;
    }

    /**
     * Returns the color by which a surface facing up is multiplied under the
     * current lights. It is white in the daytime.
     * @returns {Array<number>} The color as [r, g, b], each 0-1 in sRGB
     */
    getLightTint() {
        const ambient = this.getEvaluatedLight('ambient'),
            directional = this.getEvaluatedLight('directional'),
            incidence = Math.max(Math.cos(directional.direction[1] * DEGREE_TO_RADIAN), 0) * directional.intensity;

        return ambient.color.map((v, i) => clamp(Math.pow(
            (Math.pow(v / 255, 2.2) * ambient.intensity + Math.pow(directional.color[i] / 255, 2.2) * incidence) / .78,
            1 / 2.2
        ), 0, 1));
    }

    addLayer(layer, beforeId) {
        if (layer.type === 'custom') {
            const {render, prerender} = layer;

            // Mapbox GL JS passes the matrix itself as the second argument
            if (!layer._mt3dWrapped) {
                layer._mt3dWrapped = true;
                layer.render = (gl, {defaultProjectionData}) =>
                    render.call(layer, gl, Array.from(defaultProjectionData.mainMatrix));
                if (prerender) {
                    layer.prerender = (gl, {defaultProjectionData}) =>
                        prerender.call(layer, gl, Array.from(defaultProjectionData.mainMatrix));
                }
            }
        } else if (layer.paint) {
            // MapLibre rejects a layer that has unknown properties
            const paint = {};

            for (const key of Object.keys(layer.paint)) {
                if (!key.endsWith('-emissive-strength')) {
                    paint[key] = layer.paint[key];
                }
            }
            layer = Object.assign({}, layer, {paint});
        }
        return super.addLayer(layer, beforeId);
    }

    getLayer(id) {
        const layer = super.getLayer(id);

        return layer && layer.type === 'custom' ? layer.implementation : layer;
    }

    // MapLibre returns a reference to the array that it holds, and then ignores
    // a set call with the same (already modified) array.
    getPaintProperty(id, name) {
        const value = super.getPaintProperty(id, name);

        return Array.isArray(value) ? JSON.parse(JSON.stringify(value)) : value;
    }

}

// In MapLibre, _updateZoomButtons is an instance property bound in the
// constructor. Route it through the prototype so that map.js can extend it.
class NavigationControl extends MapLibreNavigationControl {

    constructor(options) {
        super(options);

        const me = this;

        me._baseUpdateZoomButtons = me._updateZoomButtons;
        me._updateZoomButtons = () => NavigationControl.prototype._updateZoomButtons.call(me);
    }

}
NavigationControl.prototype._updateZoomButtons = function() {
    this._baseUpdateZoomButtons();
};

// For the same reason, make the methods that mapbox-gl-animated-popup overrides
// (instance properties in MapLibre) callable through the prototype chain.
class Popup extends MapLibrePopup {

    constructor(options) {
        super(Object.assign({focusAfterOpen: false}, options));

        const me = this;

        for (const key of ['_update', 'remove']) {
            const base = me[key],
                method = Object.getPrototypeOf(me)[key];

            me._base = Object.assign(me._base || {}, {[key]: base});
            me[key] = (...args) => method.apply(me, args);
        }
    }

    _update(event) {
        // Called by the base constructor's setters before the methods are wired
        if (this._base) {
            this._base._update(event);
        }
    }

    remove() {
        this._base.remove();
        return this;
    }

}

// The packages written for Mapbox GL JS (such as mapbox-gl-animated-popup)
// resolve 'mapbox-gl' to this module (see mapboxAlias in rollup.shared.mjs). The
// version tells them that popups and markers are moved synchronously, as in
// Mapbox GL JS v1.
const version = '1.13.0';

export default Object.assign({}, maplibregl, {Map, NavigationControl, Popup, version});

export {
    Evented,
    FullscreenControl,
    LngLat,
    LngLatBounds,
    Map,
    Marker,
    MercatorCoordinate,
    NavigationControl,
    Point,
    Popup,
    version
};
