/**
 * Leuchtkäfer: Sie schweben durch einen nächtlichen Wald und gleichen ihr Blinken den Nachbarn an, so entstehen
 * Lichtwellen. Der Wald ist vorab aus 3D-Modellen gerechnet (Farbe, Mondlicht und Entfernung als Bilder; Bäume:
 * ez-tree von Daniel Greenheck, MIT). Nebel, Himmel und das Licht jedes Käfers auf Gras und Rinde entstehen live.
 */
import { Flock, stage, near, random, clamp, mixAll } from "./flock.js";
import { FULL, FILM, program, use, target, drawTo, instances, noise, loadTexture, loadMoon, Slow } from "./gl.js";
import { MOON, blend } from "./daylight.js";

const COUNT = 190;
const IMAGE = 20 / 9; // Seitenverhältnis der Waldbilder

/* Lineare Farben. top, low: Himmel oben und unten, fog: Nebel, amb: Licht von überall, shine: Licht von schräg hinten,
   am Tag die Sonne, nachts der Mond, night: wie sehr Mond und Sterne zu sehen sind; glow und power: Käfer */
const LIGHTS = {
    night: { top: [.006, .012, .028], low: [.022, .036, .058], fog: [.0150, .0235, .0350], amb: [.030, .040, .060], shine: [.10, .13, .19], night: [1], glow: [.98, .88, .20], power: [1] },
    dawn: { top: [.080, .120, .230], low: [.400, .270, .270], fog: [.150, .130, .155], amb: [.165, .180, .235], shine: [.12, .08, .08], night: [0], glow: [1, .76, .20], power: [.75] },
    morning: { top: [.200, .340, .540], low: [.720, .620, .470], fog: [.330, .315, .290], amb: [.330, .345, .340], shine: [.55, .44, .28], night: [0], glow: [1, .80, .22], power: [.60] },
    noon: { top: [.200, .420, .740], low: [.560, .720, .820], fog: [.330, .390, .400], amb: [.440, .460, .430], shine: [.70, .64, .48], night: [0], glow: [1, .82, .24], power: [.60] },
    late: { top: [.200, .310, .460], low: [.780, .560, .310], fog: [.350, .285, .200], amb: [.350, .325, .270], shine: [.75, .48, .20], night: [0], glow: [1, .78, .22], power: [.60] },
    dusk: { top: [.075, .125, .215], low: [.400, .250, .190], fog: [.150, .122, .128], amb: [.200, .205, .240], shine: [.10, .07, .05], night: [0], glow: [1, .74, .20], power: [.75] },
    evening: { top: [.022, .042, .092], low: [.125, .105, .135], fog: [.050, .058, .084], amb: [.075, .092, .132], shine: [.04, .045, .06], night: [.4], glow: [1, .78, .18], power: [.95] },
};

/* cover: Ausschnitt der Waldbilder, damit sie jedes Seitenverhältnis füllen */
const FOREST = `
uniform vec2 cover;
uniform sampler2D color, depth;
const float IMAGE = ${IMAGE.toFixed(5)};
float meters(float d) { return -18. * log(max(1. - d, .0008)); }
vec3 ray(vec2 uv) { return normalize(vec3((uv.x * 2. - 1.) * IMAGE, uv.y * 2. - 1., 2.4)); }`;
const SCENE = FOREST + FILM + MOON + `
uniform sampler2D moonlit, noise_;
uniform float t, night;
uniform vec3 top, low, fog, amb, shine;
const vec3 MOONLIGHT = vec3(.80, .88, 1.);
in vec2 uv;
out vec4 o;
void main() {
    vec2 at = (uv - .5) * cover + .5;
    float d8 = texture(depth, at).r, d = meters(d8);
    vec3 c = texture(color, at).rgb, m = texture(moonlit, at).rgb, r = ray(at);
    c *= c;
    c = mix(vec3(dot(c, vec3(.3, .6, .1))), c, .62) * amb + m * m * shine * mix(1., .25 + .9 * moonUp * moonLit, night);
    // Himmel mit Sternen und Mond
    vec2 q = (at * 2. - 1.) * vec2(IMAGE, 1), z = q * 46., i = floor(z), v = q - vec2(.045, .50);
    float s = hash(i + 3.), l = length(v), up = night * moonUp;
    vec3 sky = mix(low, top, smoothstep(.35, 1., q.y * .5 + .5));
    sky += smoothstep(.05, .45, q.y) * night * step(.90, s) * hash(i + 9.) * .55 * (.75 + .25 * sin(t * 1.7 + s * 70.))
        * smoothstep(.10, .02, length(fract(z) - .5 - .5 * (vec2(hash(i), hash(i + 1.)) - .5)));
    vec3 halo = MOONLIGHT * .75 * up * moonLit * (.16 * exp(-l * 5.) + .10 * exp(-l * 1.7));
    sky += halo * .7
        + MOONLIGHT * up * .8 * smoothstep(.052, .049, l) * moonFace(v / .05);
    // Bodennebel: liegt unten, zieht langsam, in der Ferne dichter
    float y = 1.45 + q.y / 2.4 * d + .105 * d;
    vec2 w = vec2(r.x * d, d);
    float n1 = textureLod(noise_, w * .016 + vec2(t * .0016, t * .0007), 1.).r;
    float n2 = textureLod(noise_, w * .045 + vec2(-t * .0021, t * .0010), 1.).r;
    float thick = exp(-max(y, 0.) * .42) * (.25 + 1.7 * smoothstep(.30, .72, n1 * .65 + n2 * .35));
    vec3 mist = fog * (1. + .35 * (n1 - .5)) + halo * .9;
    c = mix(c, mist, clamp(1. - exp(-d * .018 - d * thick * .050), 0., .97));
    c = mix(c, mix(sky, mist, exp(-max(q.y + .20, 0.) * 5.5) * .9), smoothstep(.93, .995, d8));
    o = vec4(sqrt(c), 1);
}`;
/* Je Käfer zwei Flächen: das Licht, das er auf den Wald wirft, und er selbst mit seinem Schein im Nebel.
   Ein Meter im Wald ist eine halbe Einheit des Schwarms. */
const PLACE = `
uniform float aspect, zoom;
layout(location=0) in vec4 place; // Ort, Größe
layout(location=1) in float bright;
layout(location=2) in vec2 way;
out vec2 e;
flat out vec3 beetle;
flat out vec2 trail;
flat out float b, blur;
void put(float r) {
    vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1., c = place.xy * 2.4 / (place.z + 2.4) * zoom;
    e = q;
    b = bright;
    trail = way;
    beetle = vec3(place.xy, place.z + 2.4) * 2.;
    gl_Position = bright < .012 ? vec4(9) : vec4((c.x + q.x * r) / aspect, c.y + q.y * r, 0, 1);
}`;
const LIT = PLACE + `
void main() { put(3. / (place.z + 2.4) * zoom); }`;
const LIT_COLOR = FOREST + `
uniform vec2 size;
uniform vec3 glow;
in vec2 e;
flat in vec3 beetle;
flat in float b;
out vec4 o;
void main() {
    vec2 at = (gl_FragCoord.xy / size - .5) * cover + .5;
    float d8 = texture(depth, at).r;
    vec3 v = ray(at) * meters(d8) - beetle, c = texture(color, at).rgb;
    c *= c;
    c = mix(vec3(dot(c, vec3(.3, .6, .1))), c, .7) + .003;
    o = vec4(glow * c * b * smoothstep(1., .4, length(e)) * (.85 / (dot(v, v) * 3. + .14)) * step(d8, .985), 1);
}`;
const BEETLE = PLACE + `
void main() {
    float w = place.z + 2.4;
    blur = clamp(abs(w - 4.3) / w, 0., 1.);
    put((.16 + .05 * blur) * 2.2 / pow(w, .8) * zoom * place.w);
}`;
const BEETLE_COLOR = FOREST + `
uniform vec2 size;
uniform vec3 glow;
in vec2 e;
flat in vec3 beetle;
flat in vec2 trail;
flat in float b, blur;
out vec4 o;
void main() {
    vec2 at = (gl_FragCoord.xy / size - .5) * cover + .5;
    float front = smoothstep(-.25, .25, meters(texture(depth, at).r) - beetle.z), l = length(e);
    float m = length(e + trail * clamp(-dot(e, trail) / max(dot(trail, trail), 1e-4), 0., 1.)), r = mix(.022, .135, blur * blur);
    float core = smoothstep(r * 1.2 + .010, r * .70, m) * mix(1., .13, smoothstep(0., .6, blur));
    float halo = (exp(-l * l * 60.) * .26 + exp(-l * 8.) * .15) * smoothstep(1., .5, l);
    o = vec4((mix(glow, vec3(1., .98, .80), .62) * core * 2.4 * front + glow * halo * (.35 + .65 * front)) * b, 1);
}`;
const FINISH = FILM + `
uniform sampler2D scene, light;
uniform float t;
in vec2 uv;
out vec4 o;
void main() {
    vec3 c = texture(scene, uv).rgb;
    vec2 v = uv - .5;
    c = film((c * c + texture(light, uv).rgb) * (1. - .7 * dot(v, v)) * 1.15);
    o = vec4(c + (hash(gl_FragCoord.xy + fract(t) * 61.) - .5) * .016, 1);
}`;

export class Forest {
    static scale = 1.5;
    #scene = null;
    #light = null;
    slow = new Slow();

    constructor(gl) {
        this.gl = gl;
        const float = gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float");
        this.format = float ? gl.RGBA16F : gl.RGB10_A2;
        this.scene = program(gl, FULL, SCENE);
        this.lit = program(gl, LIT, LIT_COLOR);
        this.beetle = program(gl, BEETLE, BEETLE_COLOR);
        this.finish = program(gl, FULL, FINISH);
        this.noise = { tex: noise(gl) };
        this.empty = gl.createVertexArray();
        this.beetles = gl.createVertexArray();
        gl.bindVertexArray(this.beetles);
        this.buffer = instances(gl, COUNT, 0, [4, 1, 2]);
        gl.bindVertexArray(null);
        this.loaded = this.#load();

        const s = this.flock = new Flock(COUNT, {
            speed: .07, sight: .8, gap: .4, apart: .25, align: .2, together: .04, level: .5,
            depth: 7, edgeX: 1.02, edgeY: .9, edgeForce: .4, scare: -.4, scareRadius: 1.1,
        });
        for (const k of ["phase", "pace", "glow", "height"]) this[k] = new Float32Array(COUNT);
        for (let i = 0; i < COUNT; i++) {
            const z = s.z[i] = -.6 + 7.2 * Math.random() ** 1.35, a = random(0, 6.28);
            s.x[i] = random(-1, 1) * 2.3 / near(z);
            s.y[i] = this.height[i] = -.725 + .105 * (z + 2.4) + .08 + .95 * Math.random() ** 1.7; // meist knapp über dem Gras
            s.vx[i] = Math.cos(a) * .07;
            s.vy[i] = Math.sin(a) * .03;
            s.size[i] = random(.8, 1.15);
            this.phase[i] = Math.random();
            this.pace[i] = random(.24, .30);
        }
        this.wave = null;
    }

    async #load() {
        const { gl } = this;
        [this.color, this.moonlit, this.depth, this.moonPhoto] = await Promise.all([
            ...["color", "moon", "depth"].map(name => loadTexture(gl, new URL(`./forest-${name}.webp`, import.meta.url).href)),
            loadMoon(gl),
        ]);
    }

    light(day, now) {
        this.goal = blend(LIGHTS, day);
        this.moon = day.moon;
        if (now || !this.look) this.look = { ...this.goal };
    }

    /** Antippen löst eine Lichtwelle aus, die von dort nach außen läuft. */
    tap(x, y, t) { this.wave = { x, y, t }; }

    resize(w, h) {
        this.slow.reset();
        this.#scene?.free();
        this.#light?.free();
        this.#scene = target(this.gl, w, h, this.gl.RGBA8);
        this.#light = target(this.gl, Math.ceil(w / 2), Math.ceil(h / 2), this.format);
    }

    step(dt, t, touch) {
        for (const k in this.look) this.look[k] = mixAll(this.look[k], this.goal[k], Math.min(1, dt * 1.6));
        const { flock: s, phase, pace, glow, height, wave } = this, { x, y, z } = s;
        s.step(dt, touch, (i, out) => {
            const w = i * 2.4;
            out[0] = Math.sin(t * .37 + w) * .06;
            out[1] = Math.cos(t * .51 + w * 1.7) * .05 + (height[i] - y[i]) * .10;
            out[2] = Math.sin(t * .29 + w * 1.3) * .045;
        });
        for (let i = 0; i < COUNT; i++) {
            // Jeder zieht seinen Takt etwas in Richtung der Nachbarn (Kuramoto)
            let pull = 0, m = 0;
            for (let j = (i + s.turn) % 2; j < COUNT; j += 2) {
                const dx = x[j] - x[i], dy = y[j] - y[i], dz = z[j] - z[i];
                if (dx * dx + dy * dy + dz * dz < 1.6) { pull += Math.sin((phase[j] - phase[i]) * 2 * Math.PI); m++; }
            }
            phase[i] = (phase[i] + dt * (pace[i] + (m ? pull / m * .085 : 0)) + 1) % 1;
            if (wave) {
                const p = near(z[i]), d = Math.hypot(x[i] * p - wave.x, y[i] * p - wave.y);
                if (Math.abs(d - (t - wave.t) * 1.5) < .09) phase[i] = 0;
            }
            const q = phase[i], on = q < .08 ? q / .08 : Math.exp(-(q - .08) * 5);
            glow[i] += (on - glow[i]) * Math.min(1, dt * 12);
        }
        if (wave && t - wave.t > 3) this.wave = null;
    }

    draw(t) {
        if (!this.depth) return;
        const { gl, flock: s, look, buffer: { data, stride } } = this, { aspect } = stage;
        const zoom = Math.max(1, aspect / IMAGE);
        const values = {
            ...look, ...this.moon, moonPhoto: this.moonPhoto, night: look.night[0], aspect, zoom, cover: [aspect / IMAGE / zoom, 1 / zoom], t: t % 5000, size: [this.#light.w, this.#light.h],
            color: this.color, moonlit: this.moonlit, depth: this.depth, noise_: this.noise, scene: this.#scene, light: this.#light,
        };
        gl.disable(gl.BLEND);
        gl.bindVertexArray(this.empty);
        if (this.slow.due(t)) {
            drawTo(gl, this.#scene);
            use(gl, this.scene, values);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        }

        for (let i = 0, k = 0; i < COUNT; i++, k += stride) {
            const p = near(s.z[i]) * 1.1;
            data[k] = s.x[i];
            data[k + 1] = s.y[i];
            data[k + 2] = s.z[i];
            data[k + 3] = s.size[i];
            data[k + 4] = this.glow[i] * look.power[0];
            data[k + 5] = clamp(s.vx[i] * p, -.4, .4);
            data[k + 6] = clamp(s.vy[i] * p, -.4, .4);
        }
        this.buffer.upload();
        drawTo(gl, this.#light);
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.bindVertexArray(this.beetles);
        for (const p of [this.lit, this.beetle]) {
            use(gl, p, values);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, COUNT);
        }
        gl.disable(gl.BLEND);
        gl.bindVertexArray(this.empty);
        drawTo(gl);
        use(gl, this.finish, values);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindVertexArray(null);
    }
}
