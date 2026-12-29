/**
 * Porträts einzelner Planeten für den Uhr-Stil „Himmelskörper“ (die Erde zeichnet EarthClock in script.js selbst).
 * Jeder Planet zeigt groß, was ihn ausmacht: Jupiter den kreisenden Großen Roten Fleck, Saturn die Ringe,
 * Neptun Blitze unter den Wolken. Am Himmel steht immer die Sonne, nach außen kleiner.
 *
 * Echt sind die Karten (Quellen und Lizenzen: tools/planet-textures.py) und die Ringe. Strömung, Blitze und das
 * Funkeln der Ringe sind berechnet und viel schneller als in Wirklichkeit. Jeder Planet hat ein eigenes
 * WebGL-Programm, geladen wird nur der gewählte.
 */
import { NOISE } from "./solar.js";

const RAD = Math.PI / 180;
/* Die Sonne steht seitlich neben dem Planeten, so weit nach hinten wie bei der Erde am Bildrand (Winkel zur Blickrichtung).
   Ihr Licht kommt genau von dort, deshalb ist gut die Hälfte der Kugel beschienen, auf der Seite der Sonne. */
const SUN_ANGLE = 95 * RAD;

/* maps: Bilder; lat, lon: Stelle, die zum Betrachter zeigt; roll: Neigung im Bild (Grad); r: Radius;
   at: Mitte als Anteil von Breite und Höhe; spin: Drehung in Grad pro Sekunde;
   sunAt: Platz der Sonne am Himmel (Anteil von Breite und Höhe); sunSize: ihr Radius. Er folgt der Wurzel aus dem
   Abstand, ausgerichtet an der Erde, maßstabsgetreu wäre sie nur ein Punkt. Radien in Einheiten der Bildhöhe */
export const PORTRAITS = {
    jupiter: { maps: ["jupiter"], lat: -29, lon: -30, roll: -4, r: .84, at: [.5, .74], spin: 0, sunAt: [.07, .13], sunSize: .0165, flashes: .55 },
    saturn: { maps: ["saturn", "ring"], lat: 11, lon: 0, roll: 14, r: .47, at: [.47, .58], spin: 2.4, sunAt: [.11, .11], sunSize: .0122 },
    neptune: { maps: ["neptune"], lat: -10, lon: 30, roll: 18, r: .58, at: [.5, .7], spin: 0, sunAt: [.14, .2], sunSize: .0068, flashes: 1 },
};

// ---- Shader ----

const VERTEX = `#version 300 es
in vec2 a;
void main() { gl_Position = vec4(a, 0., 1.); }`;

/* Gerechnet wird im Bild (x rechts, y oben, z zum Betrachter) in Planetenradien. uView dreht das Bild auf den Planeten
   (z zum Nordpol). Farben sind linear, erst ganz am Ende kommt die Kurve für den Bildschirm. */
const HEAD = `#version 300 es
precision highp float;
uniform vec2 uCentre;       // Mitte des Planeten in Pixeln (von unten links)
uniform float uRadius, uHeight, uTime, uSpin;
uniform mat3 uView;
uniform vec3 uSun;          // Richtung zur Sonne
uniform vec3 uSunAt;        // Sonne am Himmel: Ort und Radius
uniform vec3 uMoon;         // Io: Ort im Bild, in Planetenradien
uniform vec4 uFlash[2];     // Blitze: Richtung auf dem Planeten, Helligkeit
uniform sampler2D uMap, uRings;
out vec4 color;
const float PI = 3.14159265;
` + NOISE + `
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 linear(vec3 c) { return pow(c, vec3(2.1)); }
float bell(float x, float w) { return exp(-x * x / (w * w)); }

vec3 starLayer(vec2 p, float cells, float empty, float size, float light) {
    vec2 cell = floor(p * cells), f = fract(p * cells) - .5;
    if (hash(cell + cells * 7.) < empty) return vec3(0.);
    vec2 at = (vec2(hash(cell + 3.1), hash(cell + 9.7)) - .5) * .6;
    float b = pow(hash(cell + 31.), 3.), r = length(f - at) / cells * uHeight / (size * (.7 + b));
    return mix(vec3(.72, .83, 1.), vec3(1., .9, .76), hash(cell + 43.)) * light * (.35 + b) * (exp(-r * r) + .08 * exp(-r * .9));
}
// Zwei Ebenen, die sich beim Drehen verschieden stark mitbewegen
uniform vec2 uTurn;
vec3 stars(vec2 q) {
    return starLayer(q + uTurn * .10, 17., .86, uHeight * .0011, .75) + starLayer(q + uTurn * .20 + 4., 9., .90, uHeight * .0017, 1.1);
}

// Weit draußen schrumpft die Scheibe zum Punkt, ein Schein bleibt
vec3 sunInSky(vec2 p) {
    float d = length(p - uSunAt.xy), r = d / uSunAt.z, h = d * uRadius / uHeight;
    vec3 c = vec3(1., .97, .90) * smoothstep(1.12, .88, r) + vec3(1., .86, .62) * .85 * exp(-max(r - .9, 0.) * 1.1) + vec3(1., .66, .36) * .26 * exp(-r * .30);
    return pow(c, vec3(2.1)) + vec3(1., .90, .74) * (.45 * exp(-h / .012) + .05 * exp(-h / .05));
}

// Lichtsaum der Atmosphäre außerhalb der Kugel
vec3 air(vec2 p, vec3 c, float height, float strength) {
    float r = length(p), h = max(r - 1., 0.), s = dot(vec3(p / max(r, 1e-3), 0.), uSun);
    return c * (.62 * exp(-h / height * 1.6) + .30 * exp(-h / height * .45)) * strength * (.08 + .95 * smoothstep(-.4, .55, s));
}
`;

/** Wetterleuchten: Die Wolke glüht von innen, darin feine Verästelungen. w = Ort auf dem Planeten, s = Sonnenhöhe */
const FLASHES = `
vec3 flashes(vec3 w, float s, vec3 tint) {
    vec3 c = vec3(0.);
    for (int i = 0; i < 2; i++) {
        vec4 f = uFlash[i];
        if (f.w < .003) continue;
        float d = length(w - f.xyz), cloud = fbm(w * 9. + float(i) * 4.);
        float vein = pow(max(1. - abs(2. * fbm(w * 15. + f.xyz * 30.) - .94) * 2.2, 0.), 9.);
        c += tint * f.w * (exp(-d * d / .035) * (.25 + 1.3 * cloud * cloud) * 1.15 + exp(-d * d / .012) * vein * 1.8
            + exp(-d * d / .0016) * 1.1 + exp(-d * 2.6) * .07);
    }
    return c * (1. - .75 * smoothstep(-.05, .4, s));
}
`;

/* Je Planet: globe(n) = Farbe der Kugel an der Stelle n im Bild, scene(p) = das ganze Bild */
const BODIES = {
    jupiter: FLASHES + `
const vec2 SPOT = vec2(-48.6, -19.6) * PI / 180., SPOT_SIZE = vec2(.215, .108); // Großer Roter Fleck: Länge, Breite

vec3 globe(vec3 n) {
    vec3 p = uView * n;
    float s = dot(n, uSun), lat = asin(clamp(p.z, -1., 1.)), lon = atan(p.y, p.x), lod = lodOf(2048., uRadius, n.z);
    vec2 d = (vec2(lon, lat) - SPOT) / SPOT_SIZE;
    float r = length(d), spot = smoothstep(1.35, .55, r);
    vec3 ground = vec3(0.);
    // Zwei versetzte Strömungsphasen, weich überblendet: So fließt es endlos, ohne zu verschmieren
    for (int i = 0; i < 2; i++) {
        float phase = fract(uTime / 16. + float(i) * .5), k = phase - .5;
        float drift = sin(lat * 21.) * .020 * k * (1. - smoothstep(1.9, 1.1, r));
        float turn = -k * 2.6 * smoothstep(1.45, .2, r);
        vec2 e = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * d;
        vec2 at = r < 1.45 ? SPOT + e * SPOT_SIZE : vec2(lon, lat);
        vec3 q = vec3(cos(at.y) * cos(at.x), cos(at.y) * sin(at.x), sin(at.y)) * vec3(16., 16., 42.);
        vec2 uv = vec2(at.x / (2. * PI) + .5 + drift, .5 - at.y / PI) + (vec2(soft(q + uTime * .02), soft(q + 5.)) - .47) * vec2(.0045, .0035);
        // Feine Wirbel, wo die Karte für die Größe zu grob ist
        float detail = fbm(vec3(at.x * 26. + drift * 160., at.y * 105., 2.));
        vec3 c = linear(textureLod(uMap, uv, lod).rgb) * (.80 + .42 * detail);
        if (r < 1.45) {
            float arm = .5 + .5 * sin(atan(e.y, e.x) * 2. + length(e) * 9.);
            float thread = fbm(vec3(length(e) * 8., atan(e.y, e.x) * 1.2, 3.) + vec3(e * 2.5, 0.));
            c = mix(c, vec3(.56, .175, .085) * (.45 + .38 * arm + .75 * thread), spot * .86);
            c = mix(c, vec3(.34, .085, .045), bell(r, .28) * .55);
            c = mix(c, vec3(.93, .80, .66), bell(r - 1.13, .12) * .55); // heller Kragen
        }
        ground += c * (1. - abs(2. * phase - 1.));
    }
    ground = max(mix(vec3(dot(ground, vec3(.33))), ground, 1.4), 0.) * vec3(1.04, .97, .90);
    float light = smoothstep(-.08, .20, s) * max(mix(s, 1., .08), 0.) * 1.22;
    // Schatten von Io, genau auf der von der Sonne abgewandten Seite
    vec3 behind = n - uMoon;
    if (dot(behind, uSun) < 0.) light *= 1. - .93 * smoothstep(.034, .024, length(cross(behind, uSun)));
    vec3 c = ground * (light * mix(.6, 1., sqrt(n.z)) + vec3(.012, .014, .02));
    c = mix(c, vec3(1., .84, .68) * smoothstep(-.1, .7, s) * .8, pow(1. - n.z, 3.2) * .5);
    return c + flashes(p, s, vec3(.80, .84, 1.));
}

vec3 io(vec3 c, vec2 p) {
    const float SIZE = .040;
    vec2 m = (p - uMoon.xy) / SIZE;
    float r = length(m);
    if (r > 1.) return c;
    vec3 n = vec3(m, sqrt(1. - r * r));
    float s = dot(n, uSun);
    vec3 ground = vec3(1., .80, .38) * (.55 + .9 * fbm(n * 5.)); // auch nachts schwach zu sehen, im Licht von Jupiter
    return mix(c, ground * (smoothstep(-.03, .15, s) * max(s, 0.) * 1.7 + .05), smoothstep(1., 1. - 2. / (SIZE * uRadius), r));
}

vec3 scene(vec2 p, vec3 sky) {
    float r = length(p);
    // Hinter der Kugel verdeckt Jupiter den Mond nur dort, wo er wirklich davor steht
    if (uMoon.z < 0.) sky = io(sky, p);
    vec3 c = sky + air(p, vec3(1., .82, .64), .014, .5);
    if (r < 1.) c = mix(globe(vec3(p, sqrt(1. - r * r))), c, smoothstep(1. - 1.6 / uRadius, 1., r));
    return uMoon.z < 0. ? c : io(c, p);
}`,
    saturn: `
const vec2 RING = vec2(1.241, 2.274); // innerer und äußerer Rand der Ringe, wie in ring.webp

// Schnitt des Sehstrahls mit der Ringebene; rgb schon mit der Deckkraft a verrechnet, z = Tiefe
vec4 ring(vec2 p, out float z) {
    vec3 pole = vec3(uView[0].z, uView[1].z, uView[2].z);
    z = -dot(pole.xy, p) / (abs(pole.z) < 1e-3 ? 1e-3 : pole.z);
    vec3 at = vec3(p, z);
    float r = length(at), px = fwidth(r), x = (r - RING.x) / (RING.y - RING.x);
    if (x < -.01 || x > 1.01) return vec4(0.);
    vec4 t = texture(uRings, vec2(x, .5));
    float e = max(px / (RING.y - RING.x), .002);
    t.a = min(t.a * smoothstep(-e, e, x) * smoothstep(1. + e, 1. - e, x) * 1.1, 1.);
    // Feine Rillen, wo das Foto für die Größe zu glatt ist
    float groove = hash(vec2(floor(r * 520.), 3.)) * .5 + hash(vec2(floor(r * 210.), 8.)) * .5;
    t.rgb *= mix(1., .80 + .40 * groove, clamp(.004 / px, 0., 1.));
    // Eisbrocken, die beim Umlauf aufblitzen
    vec3 b = uView * at;
    float g = hash(vec2(floor(r * 230.), floor(mod(atan(b.y, b.x) - uTime * .02 / r, 2. * PI) * 170.)));
    float glint = step(.988, g) * pow(.5 + .5 * sin(uTime * (1. + g * 3.) + g * 900.), 12.);
    // Schatten des Planeten auf den Ringen
    float along = dot(at, uSun), light = along < 0. ? smoothstep(.955, 1.03, length(at - uSun * along)) : 1.;
    // Von der unbeleuchteten Seite scheint das Licht nur schwach durch
    light *= mix(.35, 1., smoothstep(-.02, .02, dot(uSun, pole) * pole.z));
    float ahead = 1. + .35 * pow(max(dot(normalize(at), normalize(vec3(uSun.xy, 0.))), 0.), 3.);
    vec3 c = pow(max(t.rgb, 0.), vec3(1.15)) * vec3(1.08, 1., .88) * (.02 + .60 * light * ahead) + vec3(1., .95, .85) * glint * light * 1.3;
    return vec4(c * t.a, t.a);
}

vec3 globe(vec3 n) {
    vec3 w = uView * n, sun = uView * uSun;
    float s = dot(n, uSun), cs = cos(uSpin), sn = sin(uSpin);
    vec3 p = vec3(cs * w.x + sn * w.y, cs * w.y - sn * w.x, w.z);
    vec2 uv = sphere(p) + vec2(0., (soft(p * vec3(5., 5., 16.)) - .47) * .006);
    vec3 ground = linear(textureLod(uMap, uv, lodOf(1024., uRadius, n.z)).rgb) * (.93 + .14 * fbm(vec3(p.xy * 2., p.z * 46.)));
    ground *= mix(vec3(1.), vec3(.74, .78, .80), smoothstep(.55, .05, acos(clamp(p.z, -1., 1.)))); // kühlerer Pol
    float light = smoothstep(-.08, .22, s) * max(mix(s, 1., .08), 0.) * 1.55;
    // Schatten der Ringe auf der Kugel
    float t = -w.z / (abs(sun.z) < 1e-3 ? 1e-3 : sun.z), x = (length(w + sun * t) - RING.x) / (RING.y - RING.x);
    if (t > 0. && x > 0. && x < 1.) light *= 1. - .85 * textureLod(uRings, vec2(x, .5), 3.).a;
    vec3 c = ground * (light * mix(.6, 1., sqrt(n.z)) + vec3(.012, .012, .014));
    return mix(c, vec3(1., .88, .62) * smoothstep(-.1, .7, s) * .7, pow(1. - n.z, 3.2) * .45);
}

vec3 scene(vec2 p, vec3 sky) {
    float r = length(p), z;
    vec4 rings = ring(p, z);
    vec3 c = sky + air(p, vec3(1., .88, .62), .016, .4);
    if (z < 0.) c = c * (1. - rings.a) + rings.rgb;
    if (r < 1.) c = mix(globe(vec3(p, sqrt(1. - r * r))), c, smoothstep(1. - 1.6 / uRadius, 1., r));
    return z < 0. ? c : c * (1. - rings.a) + rings.rgb;
}`,
    neptune: FLASHES + `
vec3 globe(vec3 n) {
    vec3 p = uView * n;
    float s = dot(n, uSun), t = uTime * .02;
    vec3 ground = linear(textureLod(uMap, sphere(p), lodOf(1024., uRadius, n.z)).rgb) * vec3(.55, .95, 1.25) * (.80 + .42 * fbm(vec3(p.xy * 3., p.z * 22.)));
    // Weiße Eiswolken in schmalen Bändern
    float ice = smoothstep(.52, .74, fbm(vec3(p.xy * 5. + vec2(t * 2., -t), p.z * 36.)))
        * (bell(p.z + .42, .10) + .8 * bell(p.z - .30, .07) + .5 * bell(p.z + .08, .04));
    float light = smoothstep(-.10, .26, s) * (.22 + 1.05 * max(s, 0.)) * 1.5;
    vec3 c = (ground + vec3(.86, .93, 1.) * ice * .62) * light * mix(.6, 1., sqrt(n.z)) + ground * vec3(.030, .036, .052);
    c += flashes(p, s, vec3(.62, .74, 1.));
    return mix(c, vec3(.30, .52, 1.) * (.03 + .95 * smoothstep(-.2, .5, s)), pow(1. - n.z, 2.8) * .65);
}

vec3 scene(vec2 p, vec3 sky) {
    float r = length(p);
    vec3 c = sky + air(p, vec3(.30, .52, 1.), .032, .95);
    if (r < 1.) c = mix(globe(vec3(p, sqrt(1. - r * r))), c, smoothstep(1. - 1.6 / uRadius, 1., r));
    return c;
}`,
};

const MAIN = `
void main() {
    vec2 p = (gl_FragCoord.xy - uCentre) / uRadius;
    vec3 c = scene(p, stars(gl_FragCoord.xy / uHeight) + sunInSky(p));
    c = pow(clamp(c, 0., 1.), vec3(1. / 2.1));
    // Feines Rauschen gegen sichtbare Stufen im Verlauf
    color = vec4(c + (hash(gl_FragCoord.xy) - .5) / 255., 1.);
}`;

const UNIFORMS = ["uCentre", "uRadius", "uHeight", "uTime", "uSpin", "uView", "uSun", "uSunAt", "uMoon", "uFlash", "uTurn", "uMap", "uRings"];

// ---- Rechnen ----

/** Achsen des Bildschirms (rechts, oben, zum Betrachter) auf dem Planeten, wenn (lat, lon) zum Betrachter zeigt */
function axes(lat, lon, roll) {
    const [sa, ca, so, co, sr, cr] = [lat, lon, roll].flatMap(d => [Math.sin(d * RAD), Math.cos(d * RAD)]);
    const east = [-so, co, 0], north = [-sa * co, -sa * so, ca];
    return [east.map((v, i) => cr * v + sr * north[i]), north.map((v, i) => cr * v - sr * east[i]), [ca * co, ca * so, sa]];
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
/** Wo eine Richtung am Himmel hinter dem Planeten steht: Winkel von der Bildmitte und Richtung im Bild */
const inSky = v => {
    const flat = Math.hypot(v[0], v[1]) || 1e-6;
    return { angle: Math.acos(Math.max(-1, Math.min(1, -v[2]))), x: v[0] / flat, y: v[1] / flat };
};
const toScreen = (view, v) => view.map(axis => dot(axis, v));
const toPlanet = (view, v) => [0, 1, 2].map(i => view[0][i] * v[0] + view[1][i] * v[1] + view[2][i] * v[2]);
const random = n => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

/**
 * Ein Blitz je Zeitfenster von `every` Sekunden, irgendwo auf der Nachtseite: ein weicher Doppelschlag, damit nichts
 * hart flackert. Ergebnis: Richtung auf dem Planeten und Helligkeit.
 */
function flash(time, shift, every, view, sun) {
    const at = time / every + shift, k = Math.floor(at), s = (at - k) * every;
    const angle = 2 * Math.PI * random(k + shift * 9), deep = .35 + .5 * random(k + 3.3 + shift);
    const where = unit([-sun[0] * deep + .38 * Math.cos(angle), -sun[1] * deep + .38 * Math.sin(angle) + .12, .75]);
    const beat = (start, fade) => s < start ? 0 : Math.min(1, (s - start) / .05) * Math.exp(-(s - start) / fade);
    return [...toPlanet(view, where), (.6 * beat(.2, .16) + beat(.72, .38)) * (.6 + .5 * random(k + 7))];
}

export class PortraitScene {
    constructor(canvas, name) {
        this.canvas = canvas;
        this.portrait = PORTRAITS[name];
        this.name = name;
        this.lat = this.portrait.lat;
        this.roll = this.portrait.roll;
    }

    /** Lädt die Bilder und baut das Programm. false = ohne WebGL 2 */
    async load() {
        const images = await Promise.all(this.portrait.maps.map(async file => {
            const img = new Image();
            img.src = `./src/solar/${file}.webp`;
            await img.decode();
            return img;
        }));
        const gl = this.canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false });
        if (!gl || gl.isContextLost()) return false;
        const program = gl.createProgram();
        for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, HEAD + BODIES[this.name] + MAIN]]) {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
            gl.attachShader(program, shader);
        }
        gl.bindAttribLocation(program, 0, "a");
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
        gl.useProgram(program);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        this.uniforms = Object.fromEntries(UNIFORMS.map(n => [n, gl.getUniformLocation(program, n)]));
        images.forEach((img, i) => {
            const ring = this.portrait.maps[i] === "ring";
            gl.activeTexture(gl.TEXTURE0 + i);
            gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
            gl.texImage2D(gl.TEXTURE_2D, 0, ring ? gl.RGBA8 : gl.RGB8, ring ? gl.RGBA : gl.RGB, gl.UNSIGNED_BYTE, img);
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, ring ? gl.CLAMP_TO_EDGE : gl.REPEAT);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        });
        gl.uniform1i(this.uniforms.uMap, 0);
        gl.uniform1i(this.uniforms.uRings, 1);
        this.gl = gl;
        return true;
    }

    /** Mitte und Radius der Kugel in CSS-Pixeln (von oben links) */
    globe(w, h, zoom) {
        const { r, at } = this.portrait;
        return { cx: at[0] * w, cy: at[1] * h, radius: r * Math.min(h, w * .82) * zoom, lat: this.lat };
    }

    /** Zeichnet ein Bild. turn: Drehung aus der Ausgangslage (Grad), time: Sekunden, moving: false = ohne Blitze */
    draw({ w, h, scale, turn, zoom, time, moving }) {
        const { gl, uniforms: u, portrait: p } = this;
        const W = Math.round(w * scale), H = Math.round(h * scale);
        if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
        gl.viewport(0, 0, W, H);
        const home = axes(p.lat, p.lon, p.roll), view = axes(p.lat + turn.lat, p.lon + turn.lon, p.roll);
        const { cx, cy, radius } = this.globe(w, h, zoom), base = radius / zoom;

        // Die Sonne steht fest am Himmel und beleuchtet den Planeten genau von dort, auch beim Drehen
        const x = (p.sunAt[0] * w - cx) / base, y = (cy - p.sunAt[1] * h) / base, far = Math.hypot(x, y);
        const side = Math.sin(SUN_ANGLE) / far, sun = toScreen(view, toPlanet(home, [side * x, side * y, -Math.cos(SUN_ANGLE)]));
        // Beim Zoomen rückt der Himmel nur halb so stark mit, wie bei der Erde
        const depth = Math.sqrt(zoom), sky = inSky(sun), reach = sky.angle / SUN_ANGLE * far / depth;
        gl.uniform3f(u.uSunAt, sky.x * reach, sky.y * reach, p.sunSize * depth * Math.min(h, w * .82) / radius);
        gl.uniform3fv(u.uSun, sun);

        gl.uniform2f(u.uCentre, cx * scale, H - cy * scale);
        gl.uniform1f(u.uRadius, radius * scale);
        gl.uniform1f(u.uHeight, H);
        gl.uniform1f(u.uTime, time);
        gl.uniform1f(u.uSpin, p.spin * RAD * time);
        gl.uniformMatrix3fv(u.uView, false, view.flat());
        gl.uniform2f(u.uTurn, turn.lon * RAD, turn.lat * RAD);
        gl.uniform3fv(u.uMoon, toScreen(view, toPlanet(home, [-.46, .69, .94])));
        const none = [0, 0, 1, 0], strike = (shift, every) => {
            const f = flash(time, shift, every, view, sun);
            f[3] *= p.flashes;
            return f;
        };
        gl.uniform4fv(u.uFlash, p.flashes && moving ? [...strike(0, 3.4), ...strike(.47, 5.3)] : [...none, ...none]);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
}
