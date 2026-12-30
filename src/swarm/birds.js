/** Vögel: Stare ziehen als Wolke am Himmel ihre Bahnen, der Blick geht nach oben. */
import { Flock, stage, near, random, clamp, mixAll } from "./flock.js";
import { FULL, FILM, program, use, target, drawTo, instances, loadMoon, Slow } from "./gl.js";
import { MOON, blend } from "./daylight.js";

/** Der Himmel ist weich genug, um kleiner berechnet zu werden */
const SKY_SCALE = .75;

/* Farben von 0 bis 255. low, mid, high: Himmel von der dunklen zur hellen Seite, glow: Licht, bird: Vögel.
   sun: Ort der Sonne (x in Bildbreiten, y in Bildhöhen ab der Mitte), Stärke der Scheibe und wie eng der Verlauf ist; night: wie sehr Mond und Milchstraße zu sehen sind */
const LIGHTS = {
    night: { low: [4, 8, 20], mid: [9, 18, 40], high: [22, 38, 70], glow: [80, 100, 142], bird: [172, 190, 218], sun: [.62, -.62, 0, 1], night: [1] },
    dawn: { low: [44, 84, 142], mid: [122, 118, 168], high: [240, 164, 150], glow: [255, 206, 160], bird: [30, 28, 58], sun: [-.12, -.80, .2, 1.3], night: [0] },
    morning: { low: [46, 112, 184], mid: [112, 166, 212], high: [246, 220, 178], glow: [255, 234, 198], bird: [22, 32, 56], sun: [.14, -.62, .3, 1.35], night: [0] },
    noon: { low: [22, 88, 172], mid: [56, 134, 208], high: [104, 172, 226], glow: [255, 246, 226], bird: [14, 30, 54], sun: [.36, .30, .62, 1.7], night: [0] },
    late: { low: [44, 98, 164], mid: [118, 152, 190], high: [252, 206, 146], glow: [255, 220, 164], bird: [28, 28, 46], sun: [.44, -.26, .5, 1.3], night: [0] },
    dusk: { low: [54, 48, 104], mid: [156, 84, 118], high: [246, 156, 104], glow: [255, 196, 140], bird: [26, 15, 40], sun: [.56, -.58, .2, 1], night: [0] },
    evening: { low: [22, 30, 76], mid: [54, 52, 110], high: [146, 96, 126], glow: [170, 124, 140], bird: [8, 8, 24], sun: [.60, -.68, 0, 1.1], night: [.4] },
};

const SKY = FILM + MOON + `
uniform float aspect, t, night;
uniform vec3 low, mid, high, glow;
uniform vec4 sun;
in vec2 uv;
out vec4 o;
float soft(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}
float fbm(vec2 p) {
    float s = 0., a = .5;
    for (int i = 0; i < 4; i++) { s += a * soft(p); p = p * 2.03 + 17.; a *= .5; }
    return s;
}
void main() {
    vec2 p = vec2((uv.x - .5) * aspect, uv.y - .5), at = vec2(sun.x * aspect, sun.y);
    float far = length(p - at), e = far / aspect * sun.w, k = smoothstep(1.15, .05, e);
    vec3 c = k < .5 ? mix(low, mid, smoothstep(0., 1., k * 2.)) : mix(mid, high, smoothstep(0., 1., k * 2. - 1.));
    c += glow * mix(.38, .16, smoothstep(.3, .6, sun.z)) * exp(-e * 4.2);
    // Schleierwolken, zur Sonne hin heller
    vec2 q = vec2(p.x * .9 + p.y * .35, p.y * 1.5 - p.x * .4) * 1.5 + vec2(t * .012, t * .004);
    q += .35 * vec2(fbm(q * 1.6 + 3.), fbm(q * 1.6 + 11.));
    float d = fbm(q * 1.5) * .82 + fbm(q * 7.) * .18;
    float toSun = fbm(q * 1.5 + normalize(at - p) * .14) * .82 + fbm(q * 7. + .3) * .18;
    float cloud = smoothstep(.46, .80, d) * .8, lit = clamp(.62 + (d - toSun) * 2., 0., 1.);
    c = mix(c, mix(mix(low, mid, .8), mid * .35 + glow * .72, lit), cloud);
    c += glow * sun.z * (smoothstep(.052, .044, far) + .5 * exp(-far * 11.) + .22 * exp(-far * 3.5)) * (1. - cloud * .55);
    float disc = 0.;
    if (night * moonUp > .01) {
        vec2 v = (p - vec2(.31 * aspect, .27)) / .062;
        float l = length(v), k = night * moonUp;
        disc = smoothstep(1.03, .97, l);
        c += k * moonLit * vec3(.55, .66, .9) * (.22 * exp(-l * .43) + .11 * exp(-l * .136));
        c = mix(c, pow(moonFace(v), vec3(.4545)) + c, disc * min(1., k * 1.5) * (1. - cloud * .6));
    }
    float band = exp(-pow((p.x * .55 + p.y + .05) * 3.4, 2.)) * fbm(p * 4. + 2.);
    c += night * band * vec3(.09, .11, .19) * (1. - cloud) * (1. - disc);
    float dark = smoothstep(.22, .1, dot(low, vec3(.33)));
    if (dark > 0.) {
        vec2 z = p * 34., i = floor(z);
        float s = hash(i + 7.);
        vec2 f = fract(z) - .5 - .6 * (vec2(hash(i), hash(i + 3.)) - .5);
        c += dark * step(.86, s) * (1. - cloud) * (.35 + .65 * hash(i + 5.)) * (1. - disc) * (.8 + .2 * sin(t * 1.3 + s * 90.))
            * smoothstep(.075, .0, length(f)) * vec3(.8, .88, 1.);
    }
    o = vec4(c, 1);
}`;
const COPY = FILM + `
uniform sampler2D sky;
uniform float t;
in vec2 uv;
out vec4 o;
void main() { o = vec4(texture(sky, uv).rgb + (hash(gl_FragCoord.xy + fract(t)) - .5) / 200., 1); }`;
/* Ein Vogel ist ein Winkel aus zwei Flügeln. Links und rechts sind gleich, darum genügt der Abstand zu einem Flügel. */
const BIRD = `
uniform float aspect, pixel;
layout(location=0) in vec4 a; // Ort im Bild, Flugrichtung mal Größe
layout(location=1) in vec2 b; // Flügelschlag, wie nah (0 bis 2)
out vec2 p;
flat out vec2 tip;
flat out float half_, fade;
void main() {
    vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
    float l = length(a.zw), rim;
    vec2 d = l > 1e-5 ? a.zw / l : vec2(1, 0);
    half_ = max(pixel, .0082 - b.y * .0014) * .5;
    fade = .95 - b.y * .22;
    tip = vec2(.4, b.x) * l;
    rim = half_ + pixel;
    p = q * (tip + rim);
    vec2 at = a.xy + d * p.x + vec2(d.y, -d.x) * p.y;
    gl_Position = vec4(at.x / aspect, at.y, 0, 1);
}`;
const BIRD_COLOR = `
uniform vec3 bird;
uniform float pixel;
in vec2 p;
flat in vec2 tip;
flat in float half_, fade;
out vec4 o;
void main() {
    vec2 v = vec2(p.x - tip.x, abs(p.y)), w = vec2(-2. * tip.x, tip.y);
    float d = length(v - w * clamp(dot(v, w) / max(dot(w, w), 1e-9), 0., 1.));
    o = vec4(bird, fade * smoothstep(pixel * .5, -pixel * .5, d - half_));
}`;

export class Birds {
    static scale = 2;
    #size = null;
    slow = new Slow();

    constructor(gl) {
        this.gl = gl;
        this.sky = program(gl, FULL, SKY);
        this.copy = program(gl, FULL, COPY);
        this.birds = program(gl, BIRD, BIRD_COLOR);
        this.empty = gl.createVertexArray();
        this.loaded = loadMoon(gl).then(photo => { this.moonPhoto = photo; });
        this.wings = gl.createVertexArray();
        const s = this.flock = new Flock(1300, {
            speed: .62, sight: .24, gap: .115, apart: 7, align: 3, together: 3, level: .5,
            depth: 1.6, edgeX: 1.02, edgeY: .72, edgeForce: 2.5, scare: 12, scareRadius: .7,
        });
        gl.bindVertexArray(this.wings);
        this.buffer = instances(gl, s.n, 0, [4, 2]);
        gl.bindVertexArray(null);
        for (let i = 0; i < s.n; i++) {
            s.x[i] = random(-.2, 1.1);
            s.y[i] = random(-.35, .3);
        }
    }

    /** Ohne Übergang (now) sofort, sonst zieht step() das Licht nach und nach dorthin. */
    light(day, now) {
        this.goal = blend(LIGHTS, day);
        // Nachts sind die Vögel heller als der Himmel, sonst dunkler: rasch wechseln, sonst verschwinden sie eine Weile darin
        this.goal.bird = LIGHTS[day.k < .5 ? day.from : day.to].bird;
        for (const k of ["low", "mid", "high", "glow", "bird"]) this.goal[k] = this.goal[k].map(c => c / 255);
        this.moon = day.moon;
        if (now || !this.look) this.look = { ...this.goal };
    }

    resize(w, h) {
        this.slow.reset();
        this.#size?.free();
        this.#size = target(this.gl, Math.ceil(w * SKY_SCALE), Math.ceil(h * SKY_SCALE), this.gl.RGB10_A2);
    }

    step(dt, t, touch) {
        for (const k in this.look) this.look[k] = mixAll(this.look[k], this.goal[k], Math.min(1, dt * 1.8));
        // Der Schwarm folgt einem Punkt, der langsam über den Himmel wandert, Wirbel verformen die Wolke
        const { x, y, z } = this.flock, w = t * .3;
        const gx = stage.aspect * (.22 + .42 * Math.sin(w * .9)), gy = -.12 + .34 * Math.sin(w * 1.7), gz = .8 + .5 * Math.sin(w * 1.1);
        this.flock.step(dt, touch, (i, out) => {
            const ex = gx - x[i], ey = gy - y[i], ez = gz - z[i], d = Math.hypot(ex, ey * 1.6, ez) + .01, k = (d > .5 ? 1.05 : .12) / d;
            out[0] = ex * k + Math.sin(y[i] * 4.2 + t * .8) * .55;
            out[1] = ey * k * 1.2 + Math.sin(x[i] * 3.1 - t * .7) * .5;
            out[2] = ez * k + Math.cos(x[i] * 2.7 + t * .5) * .5;
        });
    }

    draw(t) {
        const { gl, flock: s, buffer: { data, stride } } = this;
        const values = { ...this.look, ...this.moon, moonPhoto: this.moonPhoto, night: this.look.night[0], t: t % 5000, aspect: stage.aspect, pixel: 2 / gl.drawingBufferHeight };
        gl.disable(gl.BLEND);
        gl.bindVertexArray(this.empty);
        if (this.slow.due(t)) {
            drawTo(gl, this.#size);
            use(gl, this.sky, values);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        drawTo(gl);
        use(gl, this.copy, { sky: this.#size, t: values.t });
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        for (let i = 0, k = 0; i < s.n; i++, k += stride) {
            const p = near(s.z[i]), l = .02 * p * s.size[i];
            data[k] = s.x[i] * p;
            data[k + 1] = s.y[i] * p;
            data[k + 2] = s.dx[i] * l;
            data[k + 3] = s.dy[i] * l;
            data[k + 4] = .8 + .3 * Math.sin(s.beat[i] * 1.4);
            data[k + 5] = clamp(Math.floor(s.z[i] / .55), 0, 2);
        }
        this.buffer.upload();
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindVertexArray(this.wings);
        use(gl, this.birds, values);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, s.n);
        gl.bindVertexArray(null);
    }
}
