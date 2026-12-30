/** Fische: Sardinen kreisen im tiefen Blau, der Blick geht schräg nach oben zur Wasseroberfläche. */
import { Flock, stage, random, clamp, mixAll } from "./flock.js";
import { FULL, FILM, program, use, target, drawTo, instances, noise, Slow } from "./gl.js";
import { blend } from "./daylight.js";

const FISH = 1150, LENGTH = .16, PLANKTON = 90;
const FAR = 1.4; // ab dieser Tiefe sind die Fische klein genug für einen einfacheren Körper
const PITCH = .345; // so weit schaut die Kamera nach oben
/** Das weiche Wasser im Hintergrund wird kleiner berechnet als die Fische davor */
const WATER_SCALE = .6;

const unit = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
/* Lineare Farben. deep, shallow: Wasser unten und oben, sun: Licht, L: Richtung zur Sonne */
const LIGHTS = {
    night: { deep: [.0006, .0030, .010], shallow: [.004, .018, .042], sun: [.22, .38, .56], L: [.24, .85, .55] },
    dawn: { deep: [.002, .013, .040], shallow: [.026, .090, .165], sun: [.86, .52, .44], L: [-.40, .71, .63] },
    morning: { deep: [.002, .022, .050], shallow: [.030, .205, .270], sun: [.70, .82, .66], L: [-.28, .76, .59] },
    noon: { deep: [.001, .017, .060], shallow: [.014, .170, .370], sun: [.42, .84, .98], L: [.18, .84, .52] },
    late: { deep: [.002, .017, .052], shallow: [.026, .140, .265], sun: [.94, .78, .50], L: [.32, .78, .56] },
    dusk: { deep: [.002, .011, .038], shallow: [.018, .070, .165], sun: [.98, .47, .22], L: [.40, .70, .63] },
    evening: { deep: [.0012, .0060, .022], shallow: [.009, .036, .092], sun: [.44, .38, .48], L: [.33, .78, .60] },
};

const WATER = `
uniform vec3 deep, shallow, sun, L;
uniform float t, pitch, aspect;
uniform sampler2D noise_;
const float SURFACE = 4.6; // Höhe der Wasseroberfläche über dem Auge
vec3 toWorld(vec3 d) { float c = cos(pitch), s = sin(pitch); return vec3(d.x, d.y * c + d.z * s, d.z * c - d.y * s); }
// Licht, das im Wasser aus Richtung d kommt
vec3 around(vec3 d) {
    float m = max(dot(d, L), 0.);
    return mix(deep, shallow, smoothstep(.30, 1.02, d.y * .5 + .5)) + sun * (.17 * pow(m, 5.) + .34 * pow(m, 18.));
}`;
const BACK = WATER + `
in vec2 uv;
out vec4 o;
float dither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
void main() {
    vec3 d = toWorld(normalize(vec3((uv.x * 2. - 1.) * aspect, uv.y * 2. - 1., 2.4))), c = around(d);
    // Oberfläche von unten: in der Mitte ein Fenster zum Himmel, außen spiegelt sie das Wasser (Totalreflexion)
    if (d.y > .02) {
        float s = SURFACE / d.y;
        vec2 q = d.xz * s, g = vec2(0), w = q + 1.6 * (textureLod(noise_, q * .021 + t * .002, 2.).rg - .5);
        for (int i = 0; i < 12; i++) {
            float k = float(i), f = 1.15 * pow(1.24, k), a = k * 2.4 + .5 * sin(k * 7.);
            vec2 r = vec2(cos(a), sin(a));
            float phase = dot(w, r) * f + t * sqrt(f) * 1.25 + k * 1.7;
            g += r * (cos(phase) + .45 * cos(phase * 2. + .6)) * .074 * exp(-f * f * s * s * .00022);
        }
        vec3 n = normalize(vec3(g.x, -1., g.y));
        float co = dot(-n, d), si2 = 1.77 * (1. - co * co);
        float mirror = clamp(smoothstep(.22, 1.16, si2) * .97 + .03, 0., 1.);
        vec3 e = normalize(1.33 * d + (1.33 * co - sqrt(max(0., 1. - si2))) * n);
        float ripple = textureLod(noise_, q * .16 + g * .5 + t * .01, 1.2).a;
        vec3 sky = (shallow * 1.45 + sun * (.12 + .40 * max(e.y, 0.))) * (.72 + 1.1 * ripple)
            + sun * (1.6 * pow(max(dot(e, normalize(L + vec3(0, .12, 0))), 0.), 24.));
        vec3 top = mix(sky, around(reflect(d, n)) * .85, mirror);
        c = mix(c, top, exp(-(s - SURFACE) * .15) * .92 * smoothstep(.02, .35, d.y));
    }
    // Lichtstrahlen: Schritte durchs Wasser, jeder Punkt fragt, wie viel Sonne die Wellen dorthin bündeln
    float sum = 0., j = dither(gl_FragCoord.xy);
    for (int i = 0; i < 18; i++) {
        float s = .7 + (float(i) + j) * .62;
        vec3 p = d * s;
        float h = SURFACE - p.y;
        if (h < 0.) break;
        vec2 q = p.xz + L.xz / L.y * h;
        float k = textureLod(noise_, q * .052 + vec2(t * .0045, -t * .003), 1.5).a
            * textureLod(noise_, q * .021 - vec2(t * .003, 0.), 1.).r * 2.;
        sum += smoothstep(.10, .95, k) * exp(-s * .13 - max(0., 3.2 - p.y) * .16);
    }
    c += sun * sum * .120 * (.16 + .84 * pow(max(dot(d, L), 0.), 4.));
    o = vec4(sqrt(c * .5), 1);
}`;
const COPY = FILM + `
uniform sampler2D back;
uniform float t;
in vec2 uv;
out vec4 o;
void main() {
    vec3 c = texture(back, uv).rgb;
    vec2 v = uv - .5;
    c = film(c * c * 2. * (1. - .55 * dot(v, v)));
    o = vec4(c + (hash(gl_FragCoord.xy + fract(t) * 61.) - .5) * .014, 1);
}`;
/* part: Stelle entlang des Körpers, Höhe von Bauch (-1) bis Rücken (1), Flosse (1) oder Körper (0) */
const BODY = WATER + `
layout(location=0) in vec3 P;
layout(location=1) in vec3 N;
layout(location=2) in vec3 T;
layout(location=3) in vec4 place; // Ort, Länge
layout(location=4) in vec4 look;  // Richtung, Neigung in der Kurve
layout(location=5) in vec2 swim;  // Schwanzschlag, wie kräftig
out vec3 n, v, part;
out float far, net;
out vec4 pos;
void main() {
    // Der Körper schlängelt, hinten stärker als am Kopf
    float s = T.x, w = swim.x - s * 5.2, amp = (.012 + .085 * s * s) * swim.y, bend = cos(w) * amp * -5.2;
    vec3 p = P + vec3(0, 0, sin(w) * amp), q = normalize(vec3(N.x + bend * N.z, N.yz));
    vec3 f = normalize(look.xyz), r = normalize(cross(f, vec3(0, cos(pitch), -sin(pitch)))), up = cross(r, f);
    float c = cos(look.w), k = sin(look.w);
    mat3 turn = mat3(f, up * c - r * k, r * c + up * k);
    vec3 at = place.xyz + turn * p * place.w + vec3(0, 0, 2.4);
    n = toWorld(turn * q);
    far = length(at);
    v = toWorld(at / far);
    part = T;
    vec3 W = toWorld(at);
    net = textureLod(noise_, (W.xz + L.xz / L.y * (SURFACE - W.y)) * .052 + vec2(t * .0045, -t * .003), 1.).a;
    gl_Position = pos = vec4(at.x / aspect * 2.4, at.y * 2.4, at.z * 1.002 - .2, at.z);
}`;
const SKIN = WATER + FILM + `
uniform sampler2D back;
in vec3 n, v, part;
in float far, net;
in vec4 pos;
out vec4 o;
void main() {
    vec3 N = normalize(n);
    if (dot(N, v) > 0.) N = -N;
    float s = part.x, h = part.y, bright = .55 + 1.6 * net, lit = max(dot(N, L), 0.);
    vec2 sc = pos.xy / pos.w * .5 + .5;
    vec3 c, water = texture(back, sc).rgb, amb = around(normalize(N + vec3(0, .25, 0)));
    water *= water * 2.;
    if (part.z < .5) {
        // Dunkler Rücken, spiegelnde Flanke mit Schuppen, heller Bauch
        float back_ = smoothstep(.10, .62, h), flank = smoothstep(-.95, -.5, h) * (1. - back_);
        vec2 g = vec2(s * 64., h * 13.);
        g.x += .5 * step(1., mod(g.y, 2.));
        vec3 R = reflect(v, normalize(N + .10 * vec3(fract(g) - .5, 0) * flank)), from = around(R);
        float shine = max(dot(R, L), 0.), edge = .62 + .38 * pow(1. - max(dot(-v, N), 0.), 4.);
        vec3 mirror = (from + .35 * dot(from, vec3(.333))) * edge * 1.75 + sun * (pow(shine, 9.) * .9 + pow(shine, 40.) * 3.) * bright;
        vec3 matt = mix(vec3(.62, .68, .70), vec3(.018, .050, .075), back_) * (amb * .75 + sun * lit * bright * .9);
        c = mix(matt, mirror, flank * .80);
        c = mix(c, matt + from * .10, back_);
        // Punkte an der Seite, Kieme, Auge
        c *= 1. - .45 * smoothstep(.022, .010, length(vec2((fract(s * 11.) - .5) * .085, (h - .18) * .05))) * step(.25, s) * step(s, .72);
        c *= 1. - .35 * smoothstep(.006, .0, abs(s - .235 - .03 * h * h)) * step(abs(h), .75);
        vec2 eye = vec2(s - .095, (h - .16) * .062);
        float e = length(eye);
        c = mix(c, vec3(.75, .78, .72) * amb * 1.2, smoothstep(.021, .018, e));
        c = mix(c, vec3(.004, .006, .01), smoothstep(.0135, .011, e));
        c += sun * .5 * smoothstep(.004, .002, length(eye - vec2(-.003, .005)));
    } else {
        c = vec3(.18, .25, .286) * (amb * .9 + sun * lit * .5) + around(v) * .35;
        c *= .8 + .2 * sin(h * 42.);
    }
    float haze = 1. - exp(-max(0., far - 1.9) * .235);
    vec2 q = sc - .5;
    o = vec4(film(mix(c, water, haze) * (1. - .55 * dot(q, q))), part.z < .5 ? 1. : .86 * (1. - .3 * haze));
}`;
const DUST = `
uniform float aspect, t, height;
out float k;
float h(float n) { return fract(sin(n * 91.7) * 4375.5); }
void main() {
    float i = float(gl_VertexID);
    vec3 p = vec3((h(i) * 2. - 1.) * aspect * 1.3, h(i + .3) * 2.4 - 1.2, h(i + .7) * 2.8 - 1.6);
    p.x += .05 * sin(t * .13 + i);
    p.y = mod(p.y + 1.2 - t * .012 * (.4 + h(i + .9)) + .03 * sin(t * .2 + i * 2.), 2.4) - 1.2;
    float w = p.z + 2.4, blur = abs(w - 2.2);
    gl_Position = vec4(p.x * 2.4 / aspect, p.y * 2.4, 0, w);
    gl_PointSize = height * (.0022 + .0055 * blur) * 3.2 / w;
    k = .10 / (1. + blur * blur * 7.) + .018;
}`;
const DUST_COLOR = `
uniform vec3 sun, shallow;
in float k;
out vec4 o;
void main() { o = vec4((sun * .6 + shallow * 2.) * k * smoothstep(1., .35, length(gl_PointCoord - .5) * 2.), 0); }`;

/** Fischkörper aus Ringen, dazu Schwanz-, Rücken-, Bauch- und Brustflossen: Punkte zu je neun Werten (P, N, T) und Dreiecke */
function fishBody(RINGS, POINTS) {
    const points = [], faces = [];
    const height = s => .235 * (s + .0015) ** .6 * Math.max(0, 1.015 - s) ** .95 + .006;
    const width = s => height(s) * (.56 - .3 * s * s);
    for (let i = 0; i <= RINGS; i++) {
        const s = (i / RINGS) ** 1.6, h = height(s), w = width(s), e = .01;
        const slope = (height(Math.min(1, s + e)) - height(Math.max(0, s - e))) / (2 * e);
        for (let j = 0; j < POINTS; j++) {
            const a = j / POINTS * 2 * Math.PI, c = Math.cos(a), q = Math.sin(a);
            const [ny, nz] = unit([c / h, q / w]);
            points.push(.5 - s * .86, c * h * (c < 0 ? 1.08 : .92), q * w, ...unit([slope, ny, nz]), s, c, 0);
        }
    }
    for (let i = 0; i < RINGS; i++) for (let j = 0; j < POINTS; j++) {
        const a = i * POINTS + j, b = i * POINTS + (j + 1) % POINTS;
        faces.push(a, b, a + POINTS, b, b + POINTS, a + POINTS);
    }
    // Flossen als Fächer: x, y, z, Stelle am Körper, Verlauf zum Rand
    const fin = list => {
        const first = points.length / 9;
        for (const [x, y, z, s, k] of list) points.push(x, y, z, 0, 0, 1, s, k, 1);
        for (let i = 1; i < list.length - 1; i++) faces.push(first, first + i, first + i + 1);
    };
    fin([[-.33, 0, 0, .93, 0], [-.36, .018, 0, .95, .2], [-.43, .066, 0, 1.03, .7], [-.505, .118, 0, 1.12, 1], [-.47, .055, 0, 1.08, .6], [-.425, .004, 0, 1.02, 0]]);
    fin([[-.33, 0, 0, .93, 0], [-.425, -.004, 0, 1.02, 0], [-.47, -.06, 0, 1.08, .6], [-.505, -.124, 0, 1.12, 1], [-.43, -.07, 0, 1.03, .7], [-.36, -.018, 0, .95, .2]]);
    fin([[.06, .086, 0, .5, 0], [0, .142, 0, .57, 1], [-.035, .112, 0, .62, .6], [-.07, .076, 0, .66, 0]]);
    fin([[-.14, -.074, 0, .74, 0], [-.2, -.092, 0, .81, 1], [-.27, -.042, 0, .89, 0]]);
    for (const z of [1, -1]) fin([[.24, -.052, .034 * z, .3, 0], [.15, -.1, .066 * z, .4, 1], [.13, -.076, .058 * z, .42, .5], [.19, -.052, .04 * z, .35, 0]]);
    return [new Float32Array(points), new Uint16Array(faces)];
}

export class Sea {
    static scale = 1.5;
    #size = null;
    slow = new Slow();

    constructor(gl) {
        this.gl = gl;
        this.back = program(gl, FULL, BACK);
        this.copy = program(gl, FULL, COPY);
        this.fish = program(gl, BODY, SKIN);
        this.dust = program(gl, DUST, DUST_COLOR);
        this.noise = { tex: noise(gl) };
        this.empty = gl.createVertexArray();

        this.bodies = [this.#body(14, 10), this.#body(8, 6)];
        gl.bindVertexArray(null);

        const s = this.flock = new Flock(FISH, {
            speed: .5, sight: .34, gap: .15, apart: 5, align: 2.8, together: 1.6, level: 1.1,
            depth: 5.2, edgeX: 1.05, edgeY: .8, edgeForce: 1.4, scare: 11, scareRadius: .8,
        });
        this.roll = new Float32Array(FISH);
        this.heading = new Float32Array(FISH);
        for (let i = 0; i < FISH; i++) {
            const a = random(0, 6.28), r = random(.3, 1.2);
            s.x[i] = .5 + Math.cos(a) * r * 1.3;
            s.y[i] = random(-.8, .5);
            s.z[i] = 2.4 + Math.sin(a) * r;
            s.vx[i] = -Math.sin(a) * .5;
            s.vz[i] = Math.cos(a) * .5;
        }
    }

    /** Körper mit eigenem Puffer, damit nahe und ferne Fische getrennt gezeichnet werden können */
    #body(rings, around) {
        const { gl } = this, [points, faces] = fishBody(rings, around), shape = gl.createVertexArray();
        gl.bindVertexArray(shape);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
        for (let i = 0; i < 3; i++) {
            gl.enableVertexAttribArray(i);
            gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12);
        }
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, faces, gl.STATIC_DRAW);
        return { shape, faces: faces.length, buffer: instances(gl, FISH, 3, [4, 4, 2]), count: 0 };
    }

    light(day, now) {
        this.goal = blend(LIGHTS, day);
        this.goal.L = unit(this.goal.L);
        if (now || !this.look) this.look = { ...this.goal };
    }

    resize(w, h) {
        this.slow.reset();
        this.#size?.free();
        this.#size = target(this.gl, Math.ceil(w * WATER_SCALE), Math.ceil(h * WATER_SCALE), this.gl.RGB10_A2);
    }

    step(dt, t, touch) {
        for (const k in this.look) this.look[k] = mixAll(this.look[k], this.goal[k], Math.min(1, dt * 1.6));
        // Der Schwarm kreist um eine Mitte, die langsam wandert
        const { flock: s, roll, heading } = this, { x, y, z } = s, w = t * .1;
        const mx = stage.aspect * (.30 + .42 * Math.sin(w * 1.3)), my = -.12 + .34 * Math.sin(w * 1.9 + 1), mz = 1.9 + Math.sin(w * .8 + 2);
        s.step(dt, touch, (i, out) => {
            const ex = mx - x[i], ez = mz - z[i], r = Math.hypot(ex, ez) + .01;
            const pull = clamp((r - .75) * .9, -.35, 1.1) / r, turn = .42 / (1 + r * .35) / r;
            out[0] = ex * pull + ez * turn + Math.sin(y[i] * 3.1 + t * .6) * .16;
            out[1] = (my - y[i]) * .42 + Math.sin(x[i] * 1.9 + z[i] * 1.3 + t * .5) * .2;
            out[2] = ez * pull - ex * turn;
        });
        // In der Kurve neigen sie sich zur Seite, dabei blitzen die Flanken auf
        for (let i = 0; i < FISH; i++) {
            const h = Math.atan2(s.dz[i], s.dx[i]);
            let d = h - heading[i];
            if (d > Math.PI) d -= 2 * Math.PI;
            if (d < -Math.PI) d += 2 * Math.PI;
            heading[i] = h;
            roll[i] += (clamp(d / dt * .32, -.75, .75) - roll[i]) * Math.min(1, dt * 4);
        }
    }

    draw(t) {
        const { gl, flock: s } = this;
        const values = { ...this.look, aspect: stage.aspect, t: t % 4000, pitch: PITCH, height: gl.drawingBufferHeight, noise_: this.noise, back: this.#size };
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        gl.bindVertexArray(this.empty);
        if (this.slow.due(t)) {
            drawTo(gl, this.#size);
            use(gl, this.back, values);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        drawTo(gl);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        use(gl, this.copy, values);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        for (const body of this.bodies) body.count = 0;
        for (let i = 0; i < FISH; i++) {
            const body = this.bodies[s.z[i] > FAR ? 1 : 0], { data, stride } = body.buffer, k = body.count++ * stride;
            data[k] = s.x[i];
            data[k + 1] = s.y[i];
            data[k + 2] = s.z[i];
            data[k + 3] = LENGTH * s.size[i];
            data[k + 4] = s.dx[i];
            data[k + 5] = s.dy[i];
            data[k + 6] = s.dz[i];
            data[k + 7] = this.roll[i];
            data[k + 8] = s.beat[i] % (2 * Math.PI);
            data[k + 9] = .8 + (s.size[i] - .86) * 1.25;
        }
        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        use(gl, this.fish, values);
        for (const { shape, faces, buffer, count } of this.bodies) {
            if (!count) continue;
            buffer.upload(count);
            gl.bindVertexArray(shape);
            gl.drawElementsInstanced(gl.TRIANGLES, faces, gl.UNSIGNED_SHORT, 0, count);
        }

        gl.disable(gl.DEPTH_TEST);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.bindVertexArray(this.empty);
        use(gl, this.dust, values);
        gl.drawArrays(gl.POINTS, 0, PLANKTON);
        gl.bindVertexArray(null);
    }
}
