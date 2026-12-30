/** Kleine Helfer für WebGL 2, gemeinsam für alle drei Schwärme. */

/**
 * Der Hintergrund bewegt sich so langsam, dass jedes zweite Bild genügt. Merkt sich, wann er zuletzt gezeichnet
 * wurde; steht die Zeit (Einzelbild) oder ist die Fläche neu (reset), ist er immer fällig.
 */
export class Slow {
    #at = -1;
    reset() { this.#at = -1; }
    due(t) {
        const past = t - this.#at;
        if (past > 0 && past < .025) return false;
        this.#at = t;
        return true;
    }
}

/** Ein Dreieck über das ganze Bild, uv läuft von 0 bis 1 */
export const FULL = `
out vec2 uv;
void main() {
    vec2 p = vec2(gl_VertexID % 2 * 4 - 1, gl_VertexID / 2 * 4 - 1);
    uv = p * .5 + .5;
    gl_Position = vec4(p, 0, 1);
}`;

/** Filmische Tonwerte und feines Korn gegen Streifen in Verläufen */
export const FILM = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 film(vec3 x) { return pow(clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.), vec3(.4545)); }`;

export function program(gl, vertex, fragment) {
    const p = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, `#version 300 es\nprecision highp float;\n${source}`);
        gl.compileShader(s);
        gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        throw new Error([gl.getProgramInfoLog(p), ...gl.getAttachedShaders(p).map(s => gl.getShaderInfoLog(s))].join("\n"));
    }
    const at = {};
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
        const { name } = gl.getActiveUniform(p, i);
        at[name] = gl.getUniformLocation(p, name);
    }
    return { p, at };
}

/** Programm wählen und Werte setzen: Zahlen, Vektoren und Texturen ({ tex }), Unbekanntes wird übergangen. */
export function use(gl, { p, at }, values) {
    gl.useProgram(p);
    let unit = 0;
    for (const k in values) {
        const v = values[k];
        if (!at[k]) continue;
        if (typeof v === "number") gl.uniform1f(at[k], v);
        else if (v.tex) {
            gl.activeTexture(gl.TEXTURE0 + unit);
            gl.bindTexture(gl.TEXTURE_2D, v.tex);
            gl.uniform1i(at[k], unit++);
        } else gl[`uniform${v.length}fv`](at[k], v);
    }
}

/** Zwischenbild, in das gezeichnet und das danach als Textur gelesen wird */
export function target(gl, w, h, format) {
    const tex = gl.createTexture(), frame = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, frame, w, h, free() { gl.deleteTexture(tex); gl.deleteFramebuffer(frame); } };
}

/** Ab hier in dieses Zwischenbild zeichnen, ohne Angabe auf den Bildschirm */
export function drawTo(gl, to) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.frame : null);
    gl.viewport(0, 0, to ? to.w : gl.drawingBufferWidth, to ? to.h : gl.drawingBufferHeight);
}

/** Puffer mit einem Satz Werte je Tier; sizes: Anzahl der Zahlen je Attribut, ab Platz first */
export function instances(gl, max, first, sizes) {
    const stride = sizes.reduce((a, b) => a + b), data = new Float32Array(max * stride), buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    let offset = 0;
    sizes.forEach((size, i) => {
        gl.enableVertexAttribArray(first + i);
        gl.vertexAttribPointer(first + i, size, gl.FLOAT, false, stride * 4, offset * 4);
        gl.vertexAttribDivisor(first + i, 1);
        offset += size;
    });
    return {
        data, stride,
        upload(count = max) { gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * stride); },
    };
}

/** Bild als Textur laden, unten im Bild ist unten in der Textur */
export async function loadTexture(gl, url) {
    const image = new Image();
    image.src = url;
    await image.decode();
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return { tex };
}
export const loadMoon = gl => loadTexture(gl, new URL("../sky/moon.jpg", import.meta.url).href);

/** Kachelbares Rauschen: r = weiche Höhe, g und b = Neigung, a = helles Netz wie Licht unter Wasser */
export function noise(gl) {
    const N = 256;
    const octave = (n, seed) => {
        const grid = new Float32Array(n * n);
        for (let i = 0; i < grid.length; i++) grid[i] = (seed = seed * 16807 % 2147483647) / 2147483647;
        const at = (u, v) => grid[(v % n) * n + u % n];
        return (x, y) => {
            x *= n / N; y *= n / N;
            const i = Math.floor(x), j = Math.floor(y), f = x - i, h = y - j;
            const a = f * f * (3 - 2 * f), b = h * h * (3 - 2 * h);
            return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
        };
    };
    const soft = [[8, 11, .5], [16, 23, .27], [32, 37, .15], [64, 51, .08]].map(([n, s, k]) => [octave(n, s), k]);
    const net = [[10, 77, 7, .55], [14, 99, 7, .4], [28, 131, 6, .2]].map(([n, s, e, k]) => [octave(n, s), e, k]);
    const height = new Float32Array(N * N), data = new Uint8ClampedArray(N * N * 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        for (const [f, k] of soft) height[y * N + x] += f(x, y) * k;
    }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x;
        const dx = height[y * N + (x + 1) % N] - height[y * N + (x + N - 1) % N];
        const dy = height[((y + 1) % N) * N + x] - height[((y + N - 1) % N) * N + x];
        const light = net.reduce((sum, [f, e, k]) => sum + (1 - Math.abs(f(x, y) - .5) * 2) ** e * k, 0);
        data.set([height[i] * 255, (.5 + dx * 7) * 255, (.5 + dy * 7) * 255, light * 255], i * 4);
    }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(data.buffer));
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    return tex;
}
