import Marker from './marker';
import Map from './map';
import {Panel} from './panels';
import Plugin from './plugin';
import precipitation from './plugins/precipitation-plugin';
import Popup from './popup';
import {ThreeLayer} from './layers';
import maplibregl from './maplibre';
import * as three from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import './css/loaders.css';
import './css/swiper.css';
import './css/mini-tokyo-3d.css';

const THREE = Object.assign({GLTFLoader}, three);

export {
    // Kept under the upstream name for plugins
    maplibregl as mapboxgl,
    maplibregl,
    Marker,
    Map,
    Panel,
    Plugin,
    Popup,
    precipitation,
    THREE,
    ThreeLayer
};
