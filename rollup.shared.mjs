import fs from 'node:fs';
import path from 'node:path';
import replace from '@rollup/plugin-replace';
import {createFilter} from '@rollup/pluginutils';

export const onwarn = (warning, defaultHandler) => {
    const {code, message} = warning;
    if (code === 'CIRCULAR_DEPENDENCY' && /@(deck|loaders|luma)\.gl|protobufjs/.test(message)) {
        return;
    }
    defaultHandler(warning);
};

// Lets the packages written for Mapbox GL JS use the MapLibre GL JS adapter
export const mapboxAlias = () => ({
    name: 'mapbox-alias',
    resolveId: id => (id === 'mapbox-gl' ? path.resolve('src/maplibre.js') : null)
});

export const glsl = () => {
    const filter = createFilter('**/*.glsl');
    return {
        name: 'glsl',
        transform: (code, id) => {
            if (!filter(id)) {
                return;
            }
            code = code.trim()
                .replace(/\s*\/\/[^\n]*\n/g, '\n')
                .replace(/\n+/g, '\n')
                .replace(/\n\s+/g, '\n')
                .replace(/\s?([+-\/*=,])\s?/g, '$1')
                .replace(/([;,\{\}])\n(?=[^#])/g, '$1');

            return {
                code: `export default ${JSON.stringify(code)};`,
                map: {mappings: ''}
            };
        }
    };
};

// Source-level patches applied to the bundled dependencies and the entry.
// `nodeEnv` selects the build mode and `workerFile` points at the pre-built
// worker bundle that gets inlined via the WORKER_STRING placeholder.
// `stripDebugLogging` mirrors strip()'s own scoping (only the final,
// unprocessed .min.js browser bundle sheds diagnostic output; .cjs/ESM
// builds are fed into a consumer's own bundler, which decides whether to
// strip logging) - deliberately not tied to nodeEnv, so .cjs/ESM production
// builds keep normal logging like dev.
export const patches = ({nodeEnv, workerFile, stripDebugLogging}) => [
    replace(Object.assign({
        preventAssignment: true,
        'process.env.NODE_ENV': `'${nodeEnv}'`,
        'WORKER_STRING': () => fs.readFileSync(workerFile, {encoding: 'utf8'}).replace(/(?=`|\${|\\)/g, '\\')
    }, stripDebugLogging ? {
        // Silences deck.gl/maplibre-gl's internal log.error() (e.g. Deck's
        // default onError) only for targets that also strip console.* calls.
        'log.error': '(() => () => {})'
    } : {})),
    replace({
        preventAssignment: true,
        delimiters: ['', ''],
        include: '**/mapbox-gl-animated-popup.js',
        'mapboxgl-popup': 'maplibregl-popup'
    }),
    replace({
        preventAssignment: true,
        include: '**/web-mercator-viewport.js',
        'farZMultiplier': 'farZMultiplier,\n        unitsPerMeter: scale * unitsPerMeter(latitude) / height'
    }),
    replace({
        preventAssignment: true,
        include: '**/web-mercator-utils.js',
        'farZMultiplier = 1': 'farZMultiplier = 1,\n    unitsPerMeter',
        'Math.min(furthestDistance * farZMultiplier, horizonDistance)': 'Math.max(horizonDistance, cameraToSeaLevelDistance + 1000 * unitsPerMeter / Math.cos(pitchRadians))'
    }),
    replace({
        preventAssignment: true,
        include: '**/EXT_texture_webp.js',
        'import { isImageFormatSupported }': 'import { getSupportedImageFormats }',
        'import GLTFScenegraph': 'let supportedImageFormats;\ngetSupportedImageFormats().then(formats => {\n  supportedImageFormats = formats;\n});\nimport GLTFScenegraph',
        'isImageFormatSupported': '(mimeType => supportedImageFormats.has(mimeType))'
    })
];
