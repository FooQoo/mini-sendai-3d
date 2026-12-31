import {compileShader, linkProgram} from '../helpers/helpers-webgl';

// Fog range as multiples of the distance to the screen center, at low zoom
// levels and at zoom 15 or higher
const FOG_NEAR = 1.45,
    FOG_FAR_LOW_ZOOM = 5.5,
    FOG_FAR_HIGH_ZOOM = 2.8;

const VERTEX_SHADER = `
attribute vec2 position;
varying vec2 vPosition;
void main() {
    vPosition = position;
    gl_Position = vec4(position, 0.0, 1.0);
}`;

// The camera ray of each pixel is intersected with the ground plane analytically,
// so that no low-precision mercator matrix is needed in the shader.
const FRAGMENT_SHADER = `
precision highp float;
varying vec2 vPosition;
uniform bool tintPass;
uniform vec2 pitch;
uniform vec2 halfFov;
uniform vec2 fogRange;
uniform vec3 tint;
uniform vec4 fogColor;
uniform vec3 skyColor;
void main() {
    float y = vPosition.y * halfFov.y;
    float dz = y * pitch.x - pitch.y;
    if (tintPass) {
        gl_FragColor = vec4(dz < 0.0 ? tint : vec3(1.0), 1.0);
    } else if (dz < 0.0) {
        float depth = pitch.y / -dz;
        // Fade out completely toward the horizon to hide the edge of the ground
        float alpha = mix(fogColor.a, 1.0, smoothstep(fogRange.y, fogRange.y * 2.5, depth));
        gl_FragColor = vec4(fogColor.rgb, alpha * smoothstep(fogRange.x, fogRange.y, depth));
    } else {
        float forward = pitch.x + y * pitch.y;
        float side = vPosition.x * halfFov.x;
        float elevation = atan(dz, sqrt(forward * forward + side * side));
        gl_FragColor = vec4(mix(fogColor.rgb, skyColor, smoothstep(0.0, 0.45, elevation)), 1.0);
    }
}`;

/**
 * Lights the flat base map, and draws the sky and the fog.
 *
 * Mapbox GL JS applies its lights to every layer by itself, but MapLibre GL JS
 * has no equivalent. This layer is placed right above the ground layers and
 * multiplies what has been drawn so far by the color of the light, then blends
 * the fog and the sky over it. Railways, vehicles and labels are drawn later and
 * keep their own colors.
 */
export default class SkyLayer {

    /**
     * Creates a sky layer.
     * @param {string} id - Layer ID
     * @param {Object} options - Options
     * @param {Function} options.getFogColor - Returns the fog color of a map
     * @param {Function} options.getSkyColor - Returns the sky color of a map
     */
    constructor(id, {getFogColor, getSkyColor}) {
        const me = this;

        me.id = id;
        me.getFogColor = getFogColor;
        me.getSkyColor = getSkyColor;
        me.type = 'custom';
        me.renderingMode = '2d';
    }

    onAdd(map, gl) {
        const me = this,
            program = me.program = linkProgram(gl,
                compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER, 'SkyLayer'),
                compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER, 'SkyLayer'),
                'SkyLayer'
            );

        me.map = map;
        me.positionLocation = gl.getAttribLocation(program, 'position');
        me.locations = {};
        for (const name of ['tintPass', 'pitch', 'halfFov', 'fogRange', 'tint', 'fogColor', 'skyColor']) {
            me.locations[name] = gl.getUniformLocation(program, name);
        }
        me.buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, me.buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    }

    onRemove(map, gl) {
        const me = this;

        gl.deleteProgram(me.program);
        gl.deleteBuffer(me.buffer);
        delete me.map;
    }

    render(gl) {
        const me = this,
            {map, locations, positionLocation} = me,
            {_pitch: pitch, _fov: fov, width, height} = map.transform,
            tan = Math.tan(fov / 2),
            [fr, fg, fb, fa] = me.getFogColor(map),
            [sr, sg, sb] = me.getSkyColor(map),
            t = Math.min(Math.max((map.getZoom() - 13) / 2, 0), 1);

        gl.useProgram(me.program);
        gl.bindBuffer(gl.ARRAY_BUFFER, me.buffer);
        gl.enableVertexAttribArray(positionLocation);
        gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

        gl.uniform2f(locations.pitch, Math.sin(pitch), Math.cos(pitch));
        gl.uniform2f(locations.halfFov, tan * width / height, tan);
        gl.uniform2f(locations.fogRange, FOG_NEAR, FOG_FAR_LOW_ZOOM + (FOG_FAR_HIGH_ZOOM - FOG_FAR_LOW_ZOOM) * t);
        gl.uniform3fv(locations.tint, map.getLightTint());
        gl.uniform4f(locations.fogColor, fr / 255, fg / 255, fb / 255, fa);
        gl.uniform3f(locations.skyColor, sr / 255, sg / 255, sb / 255);

        gl.disable(gl.DEPTH_TEST);
        gl.depthMask(false);
        gl.enable(gl.BLEND);
        gl.blendEquation(gl.FUNC_ADD);

        gl.uniform1i(locations.tintPass, 1);
        gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        gl.uniform1i(locations.tintPass, 0);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        gl.disableVertexAttribArray(positionLocation);
    }

}
