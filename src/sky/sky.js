/**
 * Zeichnet den Himmel für den Uhr-Stil „Himmel“: Sonne, Mond (mit echter Phase), Sterne,
 * Sternbilder, Milchstraße und Wolken so, wie sie am Standort gerade stehen. Der Blick geht nach
 * Süden (auf der Südhalbkugel nach Norden) und nach oben, der Horizont wölbt sich als runder
 * Ausschnitt am unteren Rand. Alles wird auf dem Gerät gerechnet, ohne Netz.
 *
 * Winkel in Grad. Richtungen als [Höhe, Azimut] (Nord 0, Ost 90) oder als Vektor
 * [Ost, Nord, oben]. Längen auf dem Bildschirm in u = 1 % der Bildschirmhöhe.
 */
import { STARS, CONSTELLATIONS } from "./stars.js";

const RAD = Math.PI / 180;
const sin = d => Math.sin(d * RAD), cos = d => Math.cos(d * RAD);
const mod = (a, n) => ((a % n) + n) % n;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
/** Weicher Übergang von 0 (bei a) auf 1 (bei b) */
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const css = (c, a = 1) => `rgba(${c.map(v => Math.round(clamp(v, 0, 255)))},${a})`;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const acos = v => Math.acos(clamp(v, -1, 1)) / RAD;

// ---- Astronomie (Näherungen nach dem Astronomical Almanac, Mond auf etwa 0,4° genau) ----

const daysSince2000 = time => time / 864e5 - 10957.5;
const siderealTime = (time, lon) => mod(280.46061837 + 360.98564736629 * daysSince2000(time) + lon, 360);

function eclipticToEquatorial(l, b, n) {
    const e = 23.439 - 4e-7 * n;
    return [
        mod(Math.atan2(sin(l) * cos(e) - Math.tan(b * RAD) * sin(e), cos(l)) / RAD, 360),
        Math.asin(sin(b) * cos(e) + cos(b) * sin(e) * sin(l)) / RAD,
    ];
}

function sunEcliptic(n) {
    const g = 357.528 + .9856003 * n;
    return mod(280.46 + .9856474 * n + 1.915 * sin(g) + .02 * sin(2 * g), 360);
}

function moonEcliptic(n) {
    const T = n / 36525;
    const l = 218.32 + 481267.881 * T + 6.29 * sin(135 + 477198.87 * T) - 1.27 * sin(259.3 - 413335.36 * T)
        + .66 * sin(235.7 + 890534.22 * T) + .21 * sin(269.9 + 954397.74 * T)
        - .19 * sin(357.5 + 35999.05 * T) - .11 * sin(186.5 + 966404.03 * T);
    const b = 5.13 * sin(93.3 + 483202.02 * T) + .28 * sin(228.2 + 960400.89 * T)
        - .28 * sin(318.3 + 6003.15 * T) - .17 * sin(217.6 - 407332.21 * T);
    return [mod(l, 360), b];
}

/** Rektaszension/Deklination -> [Höhe, Azimut] */
function horizontal([ra, dec], lst, lat) {
    const h = lst - ra;
    return [
        Math.asin(sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(h)) / RAD,
        mod(Math.atan2(-cos(dec) * sin(h), sin(dec) * cos(lat) - cos(dec) * cos(h) * sin(lat)) / RAD, 360),
    ];
}

function sunAt(time, lat, lon) {
    const n = daysSince2000(time);
    return horizontal(eclipticToEquatorial(sunEcliptic(n), 0, n), siderealTime(time, lon), lat);
}

/** Sonne und Mond am Standort; lit = beleuchteter Anteil des Monds, elongation 0 = Neumond, 180 = Vollmond */
export function skyAt(time, lat, lon) {
    const n = daysSince2000(time), sunL = sunEcliptic(n), [moonL, moonB] = moonEcliptic(n);
    const lst = siderealTime(time, lon);
    const moon = horizontal(eclipticToEquatorial(moonL, moonB, n), lst, lat);
    moon[0] -= .95 * cos(moon[0]); // Parallaxe
    return {
        lst, moon, sun: sunAt(time, lat, lon),
        elongation: mod(moonL - sunL, 360),
        lit: (1 - cos(moonB) * cos(moonL - sunL)) / 2,
    };
}

export function moonPhaseName(e) {
    if (e < 10 || e > 350) return "Neumond";
    if (e < 80) return "Zunehmende Sichel";
    if (e < 100) return "Zunehmender Halbmond";
    if (e < 170) return "Zunehmender Mond";
    if (e <= 190) return "Vollmond";
    if (e < 260) return "Abnehmender Mond";
    if (e < 280) return "Abnehmender Halbmond";
    return "Abnehmende Sichel";
}

const toVector = ([alt, az]) => [cos(alt) * sin(az), cos(alt) * cos(az), sin(alt)];
const toDirection = v => [Math.asin(clamp(v[2], -1, 1)) / RAD, mod(Math.atan2(v[0], v[1]) / RAD, 360)];

// ---- Blick: winkeltreue (stereografische) Projektion, Sternbilder bleiben unverzerrt ----

const VIEW_ALT = 42;    // Blickhöhe über dem Horizont
const VIEW_SCALE = 47;  // Maßstab in u
const VIEW_Y = 39;      // Bildschirmhöhe der Blickrichtung in u

function createView(W, H, azimuth) {
    const u = H / 100, scale = VIEW_SCALE * u, cx = W / 2, cy = VIEW_Y * u;
    const forward = toVector([VIEW_ALT, azimuth]);
    const right = [cos(azimuth), -sin(azimuth), 0];
    const up = [-sin(VIEW_ALT) * sin(azimuth), -sin(VIEW_ALT) * cos(azimuth), cos(VIEW_ALT)];
    return {
        W, H, u,
        project(direction) {
            const v = toVector(direction), w = 1 + dot(v, forward);
            return w < .06 ? null : [cx + 2 * scale * dot(v, right) / w, cy - 2 * scale * dot(v, up) / w];
        },
        /** Bildschirmpunkt -> Blickrichtung als Vektor */
        unproject(x, y) {
            const p = (x - cx) / scale / 2, q = (cy - y) / scale / 2, s = p * p + q * q;
            const f = (1 - s) / (1 + s), r = 2 * p / (1 + s), o = 2 * q / (1 + s);
            return [0, 1, 2].map(i => f * forward[i] + r * right[i] + o * up[i]);
        },
    };
}

// ---- Rauschen für Wolken und Milchstraße ----

function random(seed) {
    let s = seed;
    return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}

const NOISE = (() => {
    const r = random(7), a = new Float32Array(65536);
    for (let i = 0; i < a.length; i++) a[i] = r();
    return a;
})();

function noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const y0 = (yi & 255) << 8, y1 = ((yi + 1) & 255) << 8, x0 = xi & 255, x1 = (xi + 1) & 255;
    const a = NOISE[y0 | x0], b = NOISE[y0 | x1], c = NOISE[y1 | x0], d = NOISE[y1 | x1];
    return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
}

function fractalNoise(x, y, octaves) {
    let sum = 0, amp = .5, norm = 0;
    for (let i = 0; i < octaves; i++) {
        sum += amp * noise(x, y);
        norm += amp;
        amp *= .5;
        [x, y] = [x * 1.62 + y * 1.18 + 3.1, y * 1.62 - x * 1.18 + 7.7];
    }
    return sum / norm;
}

// ---- Farben ----

// Himmel nach Sonnenhöhe: [Höhe, oben, Mitte, Horizont, Horizont auf der Sonnenseite]
const SKY = [
    [-18, "#03050c", "#060a17", "#0c1428", "#0c1428"],
    [-10, "#060b1c", "#101a3a", "#232c55", "#4a3a55"],
    [-5, "#12234a", "#34436f", "#5f5f86", "#c06a4a"],
    [-.5, "#2b5088", "#6c84b0", "#a7a3b8", "#ff9a52"],
    [5, "#3270b4", "#7fabd6", "#c3cfda", "#ffd08a"],
    [14, "#2f74bf", "#79aede", "#c6d9e8", "#dfe3df"],
    [60, "#2566b4", "#6ba5dc", "#c3d8ea", "#c9dcec"],
].map(([alt, ...colors]) => [alt, ...colors.map(hex)]);

// Wetter: wie grau der Himmel wird, ab welcher Dichte Wolken beginnen, Wolken hell und dunkel
const WEATHER = {
    partly: { gray: .1, from: .5, light: [255, 255, 255], dark: [158, 172, 192] },
    cloud: { gray: .75, from: .3, light: [214, 220, 227], dark: [132, 143, 157] },
    rain: { gray: .9, from: .2, light: [146, 155, 167], dark: [80, 89, 102] },
    snow: { gray: .85, from: .22, light: [226, 231, 237], dark: [168, 178, 191] },
    fog: { gray: .95, from: 0, light: [206, 212, 217], dark: [190, 197, 203] },
    storm: { gray: .95, from: .2, light: [104, 109, 126], dark: [38, 42, 55] },
};

function skyColors(alt) {
    const a = clamp(alt, -18, 59.9), i = SKY.findIndex(k => k[0] > a), A = SKY[i - 1], B = SKY[i];
    const t = (a - A[0]) / (B[0] - A[0]);
    return [1, 2, 3, 4].map(j => mix(A[j], B[j], t));
}

/** Farbe der Landschaft nach Jahreszeit und Licht, immer dunkel genug für helle Schrift */
function groundColor(state) {
    const start = new Date(state.time);
    const day = mod((state.time - new Date(start.getFullYear(), 0, 1)) / 864e5 + (state.lat < 0 ? 182 : 0), 365);
    const season = state.weather === "snow" ? [88, 108, 134]
        : day < 59 || day > 334 ? [74, 96, 104]
        : day < 151 ? [58, 112, 72]
        : day < 243 ? [44, 104, 66] : [124, 82, 44];
    const alt = state.sky.sun[0], night = mix([5, 8, 16], [10, 14, 24], smooth(-18, -8, alt));
    return mix(night, season, smooth(-9, 14, alt) * (["rain", "storm"].includes(state.weather) ? .62 : .86));
}

// ---- Himmel und Wolken: klein gerechnet, weich vergrößert ----

const GRID_H = 135;
const layer = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
const skyLayer = layer(1, GRID_H), cloudLayer = layer(1, GRID_H);

const equatorialVector = ([ra, dec]) => [cos(dec) * cos(ra), cos(dec) * sin(ra), sin(dec)];
const GALAXY_POLE = equatorialVector([192.86, 27.13]);
const GALAXY_CENTRE = equatorialVector([266.4, -28.94]);
const GALAXY_SIDE = [
    GALAXY_POLE[1] * GALAXY_CENTRE[2] - GALAXY_POLE[2] * GALAXY_CENTRE[1],
    GALAXY_POLE[2] * GALAXY_CENTRE[0] - GALAXY_POLE[0] * GALAXY_CENTRE[2],
    GALAXY_POLE[0] * GALAXY_CENTRE[1] - GALAXY_POLE[1] * GALAXY_CENTRE[0],
];

/** Helligkeit der Milchstraße in Blickrichtung v, mit dunklem Staubband in der Mitte */
function milkyWay(v, lst, lat) {
    const sd = sin(lat) * v[2] + cos(lat) * v[1], c = cos(lat) * v[2] - sin(lat) * v[1], s = -v[0];
    const e = [c * cos(lst) + s * sin(lst), c * sin(lst) - s * cos(lst), sd];
    const b = 90 - acos(dot(e, GALAXY_POLE));
    if (Math.abs(b) > 26) return 0;
    const l = Math.atan2(dot(e, GALAXY_SIDE), dot(e, GALAXY_CENTRE)) / RAD;
    const core = .42 + .58 * Math.max(0, cos(l)) ** 1.5;
    const glow = Math.exp(-((b / (7 + 4 * core)) ** 2)) * core * (.35 + 1.1 * fractalNoise(l / 7 + 40, b / 4 + 40, 5));
    const dust = .75 * Math.exp(-(((b - 1) / 3.2) ** 2)) * smooth(.42, .68, fractalNoise(l / 9 + 9, b / 3 + 80, 4)) * core;
    return Math.max(0, glow - dust);
}

function renderAtmosphere(view, state) {
    const { sun, moon, lit, lst } = state.sky, alt = sun[0], w = WEATHER[state.weather];
    const [top, middle, cool, warm] = skyColors(alt);
    const day = smooth(-10, 4, alt), dusk = smooth(-10, -1, alt) * (1 - smooth(3, 13, alt));
    const gray = w ? w.gray : 0, grayColor = w ? mix([9, 11, 18], mix(w.dark, w.light, .35), day) : null;
    const moonlight = moon[0] > 0 ? lit * (1 - day) : 0;
    const milky = gray < .6 ? (1 - smooth(-15, -8, alt)) * (1 - (moon[0] > 0 ? lit * .55 : 0)) : 0;
    // Schein um die Sonne, tief am Horizont orange
    const glowColor = mix([255, 246, 222], [255, 150, 70], 1 - smooth(1, 14, alt));
    const glowAmount = smooth(-9, 0, alt) * (1 - gray);
    const tint = dusk * (1 - gray * .75);
    const cloudLight = w && mix(mix([30, 36, 52], w.light, day), [255, 176, 128], tint * .6).map(v => v + 26 * moonlight);
    const cloudDark = w && mix(mix([9, 12, 20], w.dark, day), [104, 86, 120], tint * .5);
    const sunV = toVector(sun), moonV = toVector(moon), sunFlat = Math.hypot(sunV[0], sunV[1]) || 1;
    const drift = state.time / 6e4 * .0022 % 256; // Wolken ziehen langsam

    const gw = Math.min(400, Math.round(GRID_H * view.W / view.H)), gh = GRID_H;
    for (const c of [skyLayer, cloudLayer]) if (c.width !== gw) c.width = gw;
    const skyCtx = skyLayer.getContext("2d", { willReadFrequently: true }), cloudCtx = cloudLayer.getContext("2d");
    const skyData = skyCtx.createImageData(gw, gh), cloudData = cloudCtx.createImageData(gw, gh);

    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
        const v = view.unproject((x + .5) / gw * view.W, (y + .5) / gh * view.H);
        if (v[2] < -.12) continue; // unter dem Horizont liegt die Landschaft
        const o = (y * gw + x) * 4, e = Math.asin(clamp(v[2], 0, 1)) / RAD, away = acos(dot(v, sunV));
        const side = ((v[0] * sunV[0] + v[1] * sunV[1]) / (sunFlat * Math.hypot(v[0], v[1]) + 1e-6) * .5 + .5) ** 2.2;
        const low = 1 - Math.max(0, 1 - e / 20) ** 1.7, high = Math.min(1, Math.max(0, e - 20) / 55);
        const glow = glowAmount * (.6 * Math.exp(-away / 4) + .34 * Math.exp(-away / 17));
        const stars = milky > .02 ? milkyWay(v, lst, state.lat) * milky * smooth(0, 14, e) * 62 : 0;
        const moonGlow = moonlight > .01 ? moonlight * 2 * (.4 + 2 * Math.exp(-acos(dot(v, moonV)) / 16)) : 0;
        for (let j = 0; j < 3; j++) {
            let c = e < 20 ? lerp(lerp(cool[j], warm[j], side), middle[j], low) : lerp(middle[j], top[j], high);
            if (w) c = lerp(c, grayColor[j] * (1.12 - .3 * Math.min(1, e / 60)), gray);
            skyData.data[o + j] = c + (glowColor[j] - c * .35) * glow + stars * [.86, .92, 1.12][j] + moonGlow * (j + 3);
        }
        skyData.data[o + 3] = 255;
        if (!w) continue;

        let alpha, shade;
        if (state.weather === "fog") {
            alpha = (.72 + .25 * fractalNoise(v[0] * 3 + drift * 3, v[2] * 9, 3)) * (1 - .35 * smooth(20, 60, e));
            shade = .8;
        } else {
            const z = 1.5 / (Math.max(0, v[2]) + .2) * 1.25, px = v[0] * z + drift * 1.25 + 62, py = v[1] * z + 62;
            const density = fractalNoise(px, py, 6), partly = state.weather === "partly";
            // Zur Sonne hin dünner = beschienene Kante
            const toSun = fractalNoise(px + sunV[0] / sunFlat * .2, py + sunV[1] / sunFlat * .2, 4);
            alpha = smooth(w.from, w.from + (partly ? .17 : .3), density);
            shade = clamp(.62 + (density - toSun) * 3.2 - (alpha - .5) * (partly ? .35 : .2), 0, 1);
            if (partly) alpha *= smooth(1, 11, e) * .94;
            else {
                alpha = .45 + .55 * alpha;
                shade = .55 + (shade - .55) * (.12 + .88 * smooth(4, 34, e)) * .85;
            }
        }
        const shine = .5 * Math.exp(-away / 9) * glowAmount + .25 * (1 - gray) * Math.exp(-away / 6) * smooth(-3, 2, alt);
        for (let j = 0; j < 3; j++) cloudData.data[o + j] = lerp(cloudDark[j], cloudLight[j], shade) + shine * glowColor[j];
        cloudData.data[o + 3] = 255 * alpha * (1 - .14 * (1 - day));
    }
    skyCtx.putImageData(skyData, 0, 0);
    cloudCtx.putImageData(cloudData, 0, 0);
}

// ---- Sterne und Sternbilder ----

const softDot = (() => {
    const c = layer(64, 64), ctx = c.getContext("2d"), g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(.35, "rgba(255,255,255,.32)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    return c;
})();

const starColor = bv => bv < 0 ? "#dce5ff" : bv < .4 ? "#f1f5ff" : bv < .9 ? "#fffcf5" : bv < 1.3 ? "#fff0dc" : "#ffe5cc";

// Wie auffällig ein Sternbild ist: danach richtet sich, welches gerade benannt wird
const PROMINENCE = {
    Ori: 1.25, UMa: .8, Cas: .8, Cyg: 1.02, Leo: 1.02, Sco: 1.1, Tau: .9, Gem: .92, Lyr: .8, Peg: .95, And: .82,
    Vir: .75, Boo: .95, Aur: .85, Cen: 1, Cru: 1.1, Sgr: .95, CMa: .95, Per: .82, Aql: .9, UMi: .5, Her: .75, Car: .8,
};

/** Sternbilder auf dem Bildschirm; das auffälligste, das ganz zu sehen ist, wird das aktuelle */
function placeConstellations(view, state) {
    const { u, W } = view;
    let current = null, best = 0;
    const placed = CONSTELLATIONS.map(c => {
        const lines = c.lines.map(line => line.map(p => {
            const d = horizontal(p, state.sky.lst, state.lat);
            return d[0] > -1 ? view.project(d) : null;
        }));
        const points = lines.flat(), item = { name: c.name, lines };
        if (PROMINENCE[c.id] && points.every(Boolean)) {
            const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
            const left = Math.min(...xs), right = Math.max(...xs), bottom = Math.max(...ys), x = (left + right) / 2;
            const visible = left > 6 * u && right < W - 6 * u && Math.min(...ys) > 3 * u
                && bottom + 6 * u < groundHeight(view, x);
            const score = PROMINENCE[c.id] * (1 - .4 * Math.abs(x - W / 2) / (W / 2));
            if (visible && score > best) {
                best = score;
                current = Object.assign(item, { x, bottom });
            }
        }
        return item;
    });
    return { placed, current };
}

function drawStars(ctx, view, state, visibility, { placed, current }) {
    const { u, W, H } = view;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#fff";
    for (const c of placed) {
        const isCurrent = c === current;
        ctx.globalAlpha = visibility * (isCurrent ? .8 : .17);
        ctx.lineWidth = (isCurrent ? .22 : .16) * u;
        ctx.beginPath();
        for (const line of c.lines) for (let i = 1; i < line.length; i++) {
            const a = line[i - 1], b = line[i];
            if (!a || !b) continue;
            // Linien enden kurz vor den Sternen
            const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy), gap = Math.min(.95 * u / d, .2);
            if (d < .3 * u || d > 70 * u) continue;
            ctx.moveTo(a[0] + dx * gap, a[1] + dy * gap);
            ctx.lineTo(b[0] - dx * gap, b[1] - dy * gap);
        }
        ctx.stroke();
    }
    for (const [ra, dec, mag, bv] of STARS) {
        const d = horizontal([ra, dec], state.sky.lst, state.lat);
        if (d[0] < 0) continue;
        const p = view.project(d);
        if (!p || p[0] < 0 || p[1] < 0 || p[0] > W || p[1] > H) continue;
        // Am Horizont schluckt die Luft Licht
        const light = visibility * (.35 + .65 * smooth(0, 22, d[0])) * clamp(1.12 - .17 * mag, .16, 1);
        if (mag < 2) {
            const r = (3.1 - .75 * mag) * .8 * u;
            ctx.globalAlpha = light * .75;
            ctx.drawImage(softDot, p[0] - r, p[1] - r, 2 * r, 2 * r);
        }
        ctx.globalAlpha = light;
        ctx.fillStyle = starColor(bv);
        ctx.beginPath();
        ctx.arc(p[0], p[1], Math.max(.1, .44 - .068 * mag) * u, 0, 7);
        ctx.fill();
    }
    ctx.globalAlpha = 1;
}

// ---- Sonne und Mond (größer als in echt, sonst wären es auf dem Handy nur Punkte) ----

function drawSun(ctx, [x, y], u, alt, visibility) {
    const low = 1 - smooth(1, 13, alt), r = (2.5 + .9 * low) * u, color = mix([255, 250, 235], [255, 176, 92], low);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = visibility;
    let g = ctx.createRadialGradient(x, y, 0, x, y, r * 7);
    g.addColorStop(0, css(color, .85 - .5 * low));
    g.addColorStop(.16, css(color, .5 - .24 * low));
    g.addColorStop(.4, css(mix(color, [255, 190, 110], .4), .13));
    g.addColorStop(1, css(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - r * 7, y - r * 7, r * 14, r * 14);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1 - (1 - visibility) * .6;
    g = ctx.createRadialGradient(x, y, 0, x, y, r * 1.12);
    g.addColorStop(0, css(mix([255, 255, 255], [255, 252, 232], low)));
    g.addColorStop(.8, css(mix([255, 254, 246], [255, 240, 186], low)));
    g.addColorStop(1, css(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.12, 0, 7);
    ctx.fill();
    ctx.restore();
}

const MOON_SIZE = 192;
const moonLayer = layer(MOON_SIZE, MOON_SIZE);
let moonPhoto = null;

/** Lädt das Mondfoto (NASA); bis dahin bleibt der Mond weg */
export const moonReady = new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
        const ctx = layer(MOON_SIZE, MOON_SIZE).getContext("2d");
        ctx.drawImage(img, 0, 0, MOON_SIZE, MOON_SIZE);
        try { moonPhoto = ctx.getImageData(0, 0, MOON_SIZE, MOON_SIZE).data; } catch (e) { /* ohne Mond weiter */ }
        resolve();
    };
    img.onerror = () => resolve();
    img.src = new URL("./moon.jpg", import.meta.url).href;
});

/** Winkel auf dem Bildschirm vom Punkt p (Richtung from) hin zur Richtung to */
function screenAngle(view, p, from, to) {
    const a = toVector(from), b = toVector(to), v = a.map((c, i) => c + .03 * (b[i] - c)), n = Math.hypot(...v);
    const q = view.project(toDirection(v.map(c => c / n))) || p;
    return Math.atan2(q[1] - p[1], q[0] - p[0]);
}

/** Mondfoto mit dem Schatten der echten Phase; die helle Seite zeigt zur Sonne */
function drawMoon(ctx, view, state, visibility) {
    const { moon, sun, lit } = state.sky, p = view.project(moon), u = view.u, r = 5 * u;
    if (!moonPhoto || !p || lit < .015) return;
    const [x, y] = p, day = sun[0] > -4;
    const north = screenAngle(view, p, moon, [state.lat, 0]) + Math.PI / 2;
    const toSun = screenAngle(view, p, moon, sun) - north;
    const lz = 2 * lit - 1, side = Math.sqrt(Math.max(0, 1 - lz * lz)), lx = Math.cos(toSun) * side, ly = Math.sin(toSun) * side;

    const N = MOON_SIZE, mctx = moonLayer.getContext("2d"), image = mctx.createImageData(N, N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const a = (i + .5) / N * 2 - 1, b = (j + .5) / N * 2 - 1, d = a * a + b * b;
        if (d > 1) continue;
        const o = (j * N + i) * 4, light = a * lx + b * ly + Math.sqrt(1 - d) * lz;
        const earthshine = day ? 0 : .035 * (1 - lit), bright = smooth(-.02, .26, light) ** .8 * 1.12 + earthshine;
        const gray = (moonPhoto[o] + moonPhoto[o + 1] + moonPhoto[o + 2]) / 3, contrast = (gray / 255) ** 1.35 * 300;
        for (let k = 0; k < 3; k++) image.data[o + k] = (contrast + (moonPhoto[o + k] - gray) * .6) * bright * [1.02, 1, .95][k];
        image.data[o + 3] = 255 * Math.min(1, (1 - Math.sqrt(d)) * N / 3);
    }
    mctx.putImageData(image, 0, 0);

    ctx.save();
    ctx.translate(x, y);
    if (!day) {
        const glow = [150, 170, 215];
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = visibility * lit;
        const g = ctx.createRadialGradient(0, 0, r * .9, 0, 0, r * 7);
        for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, css(glow, .42 * Math.exp(-i * .62) * (1 - i / 8)));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, r * 7, 0, 7);
        ctx.fill();
        // Hinter dem Mond sind keine Sterne zu sehen
        const sx = clamp(Math.floor(x / view.W * skyLayer.width), 0, skyLayer.width - 1);
        const sy = clamp(Math.floor(y / view.H * GRID_H), 0, GRID_H - 1);
        const behind = Array.from(skyLayer.getContext("2d").getImageData(sx, sy, 1, 1).data).slice(0, 3);
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
        ctx.fillStyle = css(behind.map((v, i) => v * .96 + glow[i] * .4 * lit * visibility));
        ctx.beginPath();
        ctx.arc(0, 0, r * .99, 0, 7);
        ctx.fill();
    }
    ctx.rotate(north);
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = day ? .72 : 1;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(moonLayer, -r, -r, 2 * r, 2 * r);
    ctx.restore();
}

/** Bahn der Sonne an diesem Tag, als feine Punkte */
function drawSunPath(ctx, view, state) {
    const start = new Date(state.time).setHours(0, 0, 0, 0), u = view.u;
    ctx.save();
    ctx.strokeStyle = state.sky.sun[0] > -6 ? "rgba(255,255,255,.3)" : "rgba(255,255,255,.1)";
    ctx.lineWidth = .3 * u;
    ctx.lineCap = "round";
    ctx.setLineDash([.05 * u, 1.7 * u]);
    ctx.beginPath();
    let last = null;
    for (let m = 0; m <= 1440; m += 10) {
        const d = sunAt(start + m * 6e4, state.lat, state.lon), p = d[0] > -.3 ? view.project(d) : null;
        if (p) ctx[last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 40 * u ? "lineTo" : "moveTo"](...p);
        last = p;
    }
    ctx.stroke();
    ctx.restore();
}

// ---- Landschaft und Niederschlag ----

const hills = az => .8 + .8 * sin(az * 7) + .7 * sin(az * 13 + 40);

/** Oberkante der Landschaft an der Stelle x */
function groundHeight(view, x) {
    let lo = 0, hi = view.H;
    for (let i = 0; i < 12; i++) {
        const y = (lo + hi) / 2;
        if (toDirection(view.unproject(x, y))[0] > 2.3) lo = y; else hi = y;
    }
    return lo;
}

function drawGround(ctx, view, state) {
    const { W, H } = view, color = groundColor(state);
    ctx.beginPath();
    ctx.rect(-9, -9, W + 18, H + 18);
    for (let az = 0; az < 360; az++) {
        const p = view.project([hills(az), az]);
        if (p) ctx[az ? "lineTo" : "moveTo"](...p);
    }
    ctx.closePath();
    const g = ctx.createLinearGradient(0, H * .3, 0, H);
    g.addColorStop(0, css(color));
    g.addColorStop(1, css(color.map(v => v * .72)));
    ctx.fillStyle = g;
    ctx.fill("evenodd");
}

function drawPrecipitation(ctx, view, state) {
    const { W, H, u } = view, r = random(Math.floor(state.time / 6e4) % 9973 + 5);
    ctx.save();
    ctx.lineCap = "round";
    if (state.weather === "rain" || state.weather === "storm") {
        ctx.strokeStyle = css(mix([130, 150, 185], [225, 233, 242], smooth(-10, 4, state.sky.sun[0])));
        for (let i = 0; i < 260; i++) {
            const near = r(), x = r() * W * 1.05, y = r() * H, length = (2 + near * 6) * u;
            ctx.globalAlpha = .1 + near * .24;
            ctx.lineWidth = (.1 + near * .16) * u;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x - length * .16, y + length);
            ctx.stroke();
        }
    }
    if (state.weather === "snow") for (let i = 0; i < 420; i++) {
        const near = r() ** 2.2, size = (.35 + near * 1.7) * u;
        ctx.globalAlpha = .9 - near * .45;
        ctx.drawImage(softDot, r() * W - size, r() * H - size, 2 * size, 2 * size);
    }
    if (state.weather === "storm") {
        const bolt = (x, y, steps, width) => {
            for (let i = 0; i < steps; i++) {
                const nx = x + (r() - .46) * 5 * u, ny = y + (2 + r() * 3) * u;
                ctx.lineWidth = width * u;
                ctx.beginPath();
                ctx.moveTo(x, y);
                ctx.lineTo(nx, ny);
                ctx.stroke();
                [x, y] = [nx, ny];
                if (width > .3 && r() < .3) bolt(x, y, 4, .14);
            }
        };
        ctx.globalAlpha = .95;
        ctx.globalCompositeOperation = "lighter";
        ctx.strokeStyle = "#f2efff";
        ctx.shadowColor = "#b9b4ff";
        ctx.shadowBlur = 5 * u;
        bolt(W * .72, 4 * u, 13, .42);
    }
    ctx.restore();
}

/**
 * Zeichnet den ganzen Himmel auf das Canvas (Größe in CSS-Pixeln, ratio = Pixeldichte).
 * weather: clear, partly, cloud, rain, snow, fog oder storm.
 * Gibt zurück, was gerade zu sehen ist: {constellation, sky}.
 */
export function drawSky(canvas, { width, height, ratio, time, lat, lon, weather }) {
    const pw = Math.round(width * ratio), ph = Math.round(height * ratio);
    if (canvas.width !== pw || canvas.height !== ph) Object.assign(canvas, { width: pw, height: ph });
    const ctx = canvas.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.imageSmoothingQuality = "high";

    const sky = skyAt(time, lat, lon), state = { time, lat, lon, weather, sky }, alt = sky.sun[0];
    // Blick zur Tagseite des Himmels; steht die Sonne weit im Osten oder Westen, dreht er sich mit
    const centre = lat < 0 ? 0 : 180, aside = mod(sky.sun[1] - centre + 180, 360) - 180;
    const turn = Math.sign(aside) * Math.max(0, Math.abs(aside) - 58) * smooth(-13, -6, alt);
    const view = createView(width, height, centre + turn);
    const gray = WEATHER[weather] ? WEATHER[weather].gray : 0;
    const starlight = (1 - smooth(-13, -5, alt)) * (1 - gray * .35);

    renderAtmosphere(view, state);
    ctx.drawImage(skyLayer, 0, 0, width, height);

    let current = null;
    if (starlight > .02) {
        const constellations = placeConstellations(view, state);
        drawStars(ctx, view, state, starlight, constellations);
        current = constellations.current;
    }
    drawSunPath(ctx, view, state);
    if (sky.moon[0] > -2) drawMoon(ctx, view, state, 1 - gray * .6);
    const sun = alt > -3 && view.project(sky.sun);
    if (sun) drawSun(ctx, sun, view.u, alt, 1 - gray * .55);
    if (WEATHER[weather]) ctx.drawImage(cloudLayer, 0, 0, width, height);
    if (current && starlight > .1) {
        ctx.font = `700 ${3.4 * view.u}px NunitoCal, Nunito, sans-serif`;
        ctx.textAlign = "center";
        ctx.fillStyle = css([255, 255, 255], starlight * .72);
        ctx.fillText(current.name, current.x, current.bottom + 4.6 * view.u);
    }
    drawGround(ctx, view, state);
    drawPrecipitation(ctx, view, state);
    return { constellation: current && starlight > .1 ? current.name : "", sky };
}
