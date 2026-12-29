/**
 * Porträts einzelner Himmelskörper für den gleichnamigen Uhr-Stil (die Erde zeichnet EarthClock in script.js selbst).
 * Jeder zeigt groß, was ihn ausmacht: die Sonne brodelndes Plasma, Merkur die riesige Sonne neben sich, Venus die glühende
 * Oberfläche unter den Wolken, der Mond seine echte Phase und die Erde, Mars einen Staubsturm, Jupiter den kreisenden Großen Roten Fleck, Saturn die Ringe,
 * Uranus die gekippte Achse, Neptun Blitze unter den Wolken, Pluto sein Eisherz. Am Himmel steht immer die Sonne, nach außen kleiner.
 *
 * Echt sind die Karten (Quellen und Lizenzen: tools/planet-textures.py, tools/earth-textures.py), die Ringe und die
 * Mondphase. Plasma, Staub, Strömung, Blitze und das Funkeln der Ringe sind berechnet und viel schneller als in
 * Wirklichkeit. Jeder Himmelskörper hat ein eigenes WebGL-Programm, geladen wird nur der gewählte.
 */
import { NOISE } from "./solar.js";
import { skyAt } from "../sky/sky.js";

const RAD = Math.PI / 180;
/* Die Sonne steht seitlich neben dem Planeten, so weit nach hinten wie bei der Erde am Bildrand (Winkel zur Blickrichtung).
   Ihr Licht kommt genau von dort, deshalb ist gut die Hälfte der Kugel beschienen, auf der Seite der Sonne. */
const SUN_ANGLE = 95 * RAD;
/* Beim Mond steht sie, wo sie wirklich ist: Blickwinkel am Himmel in Bogenmaß je Radius, wie bei der Erde */
const MOON_FOV = .8;

/* maps: Bilder, mit : die Breite, auf die sie verkleinert werden; lat, lon: Stelle, die zum Betrachter zeigt; roll: Neigung im Bild (Grad); r: Radius;
   at: Mitte als Anteil von Breite und Höhe; spin: Drehung in Grad pro Sekunde; sway: So viele Grad schwenkt der Blick langsam hin und her;
   sunAt: Platz der Sonne am Himmel (Anteil von Breite und Höhe), sunBy: ihr Abstand in Radien; sunSize: ihr Radius. Er folgt der Wurzel aus dem
   Abstand, ausgerichtet an der Erde, maßstabsgetreu wäre sie nur ein Punkt. Radien in Einheiten der Bildhöhe.
   earthBy, earthSize: Erde neben dem Mond; pause: So viele Millisekunden zwischen zwei Bildern reichen, weil sich kaum etwas bewegt */
export const PORTRAITS = {
    sun: { maps: ["sun"], lat: 5, lon: 60, roll: 7, r: .92, at: [.5, 1.12], spin: 1.5 },
    mercury: { maps: ["mercury", "sun"], lat: 4, lon: -20, roll: 0, r: .36, at: [.57, .57], spin: 0, sunBy: [-1.72, .5], sunAngle: 75 * RAD, sunSize: .46 },
    venus: { maps: ["venus"], lat: 6, lon: -20, roll: -4, r: .56, at: [.5, .7], spin: -2.1, sunAt: [.12, .22], sunSize: .044 },
    moon: { maps: ["../earth/moon", "../earth/day:2048", "../earth/clouds:1024"], lat: 3, lon: 0, roll: 0, r: .43, at: [.5, .53], spin: 0, sunSize: .0375,
        earthBy: [1.5, -.32], earthSize: .115, pause: 200 },
    mars: { maps: ["mars"], lat: -3, lon: -58, roll: -12, r: .6, at: [.5, .72], spin: 0, sunAt: [.11, .2], sunSize: .03 },
    jupiter: { maps: ["jupiter"], lat: -29, lon: -30, roll: -4, r: .84, at: [.5, .74], spin: 0, sunAt: [.07, .13], sunSize: .0165, flashes: .55 },
    saturn: { maps: ["saturn", "ring"], lat: 11, lon: 0, roll: 14, r: .47, at: [.47, .58], spin: 2.4, sunAt: [.11, .11], sunSize: .0122 },
    uranus: { maps: ["uranus"], lat: 24, lon: 0, roll: 82, r: .33, at: [.5, .54], spin: 1.8, sunAt: [.17, .22], sunSize: .0086 },
    neptune: { maps: ["neptune"], lat: -10, lon: 30, roll: 18, r: .58, at: [.5, .7], spin: 0, sunAt: [.14, .2], sunSize: .0068, flashes: 1 },
    pluto: { maps: ["pluto"], lat: 16, lon: 206, roll: -6, r: .4, at: [.5, .57], spin: 0, sunAt: [.07, .13], sunSize: .006, sway: 8, pause: 66 },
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
uniform vec3 uEarth;        // Erde am Himmel des Monds: Ort und Radius
uniform mat3 uEarthView;
uniform sampler2D uMap, uMap2, uMap3;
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

/** Helle und dunkle Stellen der Karte als Gelände gelesen: Richtung des Bodens an der Stelle p */
const RELIEF = `
vec3 relief(vec3 p, vec2 uv, float lod, float width, float strength) {
    vec2 e = vec2(1., 2.) / width * exp2(lod);
    float dx = dot(textureLod(uMap, uv + vec2(e.x, 0.), lod).rgb - textureLod(uMap, uv - vec2(e.x, 0.), lod).rgb, vec3(.33));
    float dy = dot(textureLod(uMap, uv - vec2(0., e.y), lod).rgb - textureLod(uMap, uv + vec2(0., e.y), lod).rgb, vec3(.33));
    vec3 east = normalize(vec3(-p.y, p.x, 1e-4));
    return normalize(p - strength * (dx * east + dy * cross(p, east)));
}
`;

/** Oberfläche der Sonne (z = zum Betrachter) und ihre Korona mit Bögen am Rand; p in Sonnenradien */
const PLASMA = `
vec3 plasma(sampler2D map, vec3 n, float z, float radius) {
    float t = uTime * .05;
    vec3 flow = vec3(soft(n * 2.4 + t), soft(n * 2.4 + 17. - t), soft(n * 2.4 + 31. + t * .7)) - .47, p = normalize(n + flow * .16);
    float photo = dot(textureLod(map, sphere(p), lodOf(1024., radius, z)).rgb, vec3(.45, .45, .1));
    float cells = fbm(p * 30. + flow * 5. + vec3(0., 0., t * 5.)), big = fbm(p * 5. + flow * 3. - t * 2.);
    float veins = 1. - abs(2. * fbm(p * 11. + flow * 6. + t * 3.) - .94) * 2.6;
    float heat = photo * .62 + (cells - .47) * .8 + (big - .47) * .85 + smoothstep(.45, 1., veins) * .16 + .08;
    heat = heat * (.6 + .4 * z) + .08 * z;
    vec3 c = mix(vec3(.30, .025, 0.), vec3(.93, .20, .015), smoothstep(.02, .34, heat));
    c = mix(c, vec3(1., .56, .10), smoothstep(.26, .56, heat));
    c = mix(c, vec3(1., .88, .50), smoothstep(.5, .8, heat));
    c = mix(c, vec3(1., .98, .88), smoothstep(.76, 1.08, heat));
    return c + vec3(1., .36, .07) * pow(1. - z, 3.) * .75;
}
vec3 corona(vec2 p) {
    float r = length(p), h = max(r - 1., 0.);
    vec2 d = p / max(r, 1e-3);
    float rays = fbm(vec3(d * 2.6, r * .55 - uTime * .05)), fine = fbm(vec3(d * 9., r * 1.1 - uTime * .09));
    float light = exp(-h * 3.2) * (.18 + .95 * rays * rays + .5 * rays * fine) + .55 * exp(-h * 13.);
    float height = .010 + .20 * pow(smoothstep(.50, .80, soft(vec3(d * 4.2, uTime * .03 + 4.))), 1.6);
    float arc = exp(-h / height * 1.5) * smoothstep(.30, .68, fbm(vec3(p * 9. - d * uTime * .14, uTime * .07))) * smoothstep(0., .010, h);
    return mix(vec3(1., .30, .05), vec3(1., .74, .38), exp(-h * 4.)) * light * .85 + vec3(1., .34, .08) * arc * 1.6;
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

/* Je Himmelskörper: globe(n) = Farbe der Kugel an der Stelle n im Bild, scene(p) = das ganze Bild.
   OWN_SUN: sunInSky entfällt, die Sonne zeichnet die Szene selbst */
const BODIES = {
    sun: `#define OWN_SUN
` + PLASMA + `
vec3 scene(vec2 p, vec3 sky) {
    float r = length(p);
    vec3 c = sky * .25 + corona(p);
    if (r > 1.) return c;
    vec3 n = vec3(p, sqrt(1. - r * r)), w = uView * n;
    float cs = cos(uSpin), sn = sin(uSpin);
    return mix(plasma(uMap, vec3(cs * w.x + sn * w.y, cs * w.y - sn * w.x, w.z), n.z, uRadius), c, smoothstep(1. - 1.6 / uRadius, 1., r));
}`,
    mercury: `#define OWN_SUN
` + RELIEF + PLASMA + `
vec3 globe(vec3 n) {
    vec3 p = uView * n;
    vec2 uv = sphere(p);
    float s = dot(n, uSun), lod = lodOf(2048., uRadius, n.z);
    vec3 ground = pow(linear(textureLod(uMap, uv, lod).rgb) * 1.5, vec3(1.15)) * vec3(1.10, .98, .86);
    // Die Sonne ist hier so groß, dass ihr Licht ein Stück um die Kugel herumreicht
    float light = smoothstep(-.36, .05, s) * max(dot(relief(p, uv, lod, 2048., 2.3), uView * uSun) + .34, 0.) / 1.34;
    return ground * (light * 2.7 + vec3(.010, .009, .012)) + vec3(1., .55, .22) * pow(1. - n.z, 3.5) * smoothstep(-.1, .9, s) * .55;
}

vec3 scene(vec2 p, vec3 sky) {
    vec2 q = (p - uSunAt.xy) / uSunAt.z;
    float r = length(p), d = length(q);
    vec3 c = sky * .15;
    if (d < 1.) {
        float z = sqrt(1. - d * d);
        c = mix(corona(q), mix(plasma(uMap2, vec3(q, z).zxy, z, uRadius * uSunAt.z), vec3(1., .93, .76), .42 + .34 * z), smoothstep(1., 1. - 3. / uRadius, d));
    } else c += corona(q) * .8 * exp(-(d - 1.) * .8);
    c += vec3(1., .55, .20) * .07 * exp(-max(d - 1., 0.) * 1.6);
    // Natriumschweif, von der Sonne weg
    vec2 away = -uSun.xy / max(length(uSun.xy), 1e-3);
    float along = dot(p, away), across = dot(p, vec2(-away.y, away.x));
    if (along > 0.) c += vec3(1., .55, .16) * .045 * length(uSun.xy) * exp(-along * .55) * bell(across, .55 + along * .22) * (.6 + .8 * fbm(vec3(along * 1.4 - uTime * .12, across * 5., 1.)));
    if (r < 1.) c = mix(globe(vec3(p, sqrt(1. - r * r))), c, smoothstep(1. - 1.6 / uRadius, 1., r));
    return c;
}`,
    venus: RELIEF + `
vec3 globe(vec3 n) {
    vec3 w = uView * n;
    float cs = cos(uSpin), sn = sin(uSpin), s = dot(n, uSun), t = uTime * .012, lod = lodOf(1024., uRadius, n.z);
    vec3 p = vec3(cs * w.x + sn * w.y, cs * w.y - sn * w.x, w.z), sun = uView * uSun;
    sun = vec3(cs * sun.x + sn * sun.y, cs * sun.y - sn * sun.x, sun.z);
    // Wolken, zu den Polen hin zu einem V gebogen
    vec3 v = vec3(p.xy, p.z * 2.4 + 1.1 * abs(p.z)), swirl = vec3(soft(v * 1.5 + t), soft(v * 1.5 + 9. - t), 0.);
    float veil = fbm(v * vec3(1.3, 1.3, 3.4) + swirl * 1.7), fine = fbm(v * vec3(3., 3., 11.) + swirl * 4. + t);
    vec3 cloud = mix(vec3(.62, .37, .14), vec3(1., .84, .58), smoothstep(.25, .72, veil * .72 + fine * .28));
    vec3 c = cloud * smoothstep(-.18, .35, s) * (.35 + .75 * max(s, 0.)) * 1.2 * mix(.6, 1., sqrt(n.z));
    // Radarstreifen: läuft über die Scheibe und legt die glühende Oberfläche frei
    float from = mix(-1.7, 1.7, smoothstep(.12, .88, fract(uTime / 15.))), band = n.x * .96 + n.y * .28 - from + (fbm(p * 3.5 + t) - .47) * .42;
    vec2 uv = sphere(p);
    float height = dot(textureLod(uMap, uv, lod).rgb, vec3(.5, .4, .1));
    vec3 lava = mix(vec3(.035, .004, .002), vec3(.62, .075, .008), smoothstep(.30, .56, height));
    lava = mix(lava, vec3(1., .62, .16), smoothstep(.52, .78, height));
    lava *= .55 + .75 * max(dot(relief(p, uv, lod, 1024., 1.6), normalize(sun + p * .8)), 0.);
    c = mix(c, lava * (.50 + .6 * n.z), smoothstep(.40, .22, abs(band)));
    c += vec3(1., .62, .25) * bell(abs(band) - .33, .045) * .32 * (.35 + smoothstep(-.18, .35, s) * (.35 + .75 * max(s, 0.)));
    return mix(c, vec3(1., .82, .52) * (.03 + .95 * smoothstep(-.2, .5, s)), pow(1. - n.z, 2.6) * .7);
}

vec3 scene(vec2 p, vec3 sky) {
    float r = length(p);
    vec3 c = sky + air(p, vec3(1., .82, .50), .05, .95);
    if (r < 1.) c = mix(globe(vec3(p, sqrt(1. - r * r))), c, smoothstep(1. - 1.6 / uRadius, 1., r));
    return c;
}`,
    moon: RELIEF + `
vec3 globe(vec3 n) {
    vec3 p = uView * n;
    vec2 uv = sphere(p);
    float lod = lodOf(2048., uRadius, n.z);
    vec3 ground = pow(linear(textureLod(uMap, uv, lod).rgb) * 1.5, vec3(1.12)) * vec3(1.02, 1., .96);
    float light = smoothstep(-.015, .10, dot(n, uSun)) * max(dot(relief(p, uv, lod, 2048., 2.), uView * uSun), 0.);
    // Bläuliches Erdlicht auf der Nachtseite, um Neumond am hellsten
    return ground * (light * 1.75 + vec3(.030, .044, .075) * (.45 + 1.3 * max(-uSun.z, 0.)) * (1. - light));
}

// Erde am Himmel des Monds, vom selben Sonnenlicht beschienen
vec3 earth(vec3 c, vec2 p) {
    vec2 m = (p - uEarth.xy) / uEarth.z;
    float r = length(m), radius = uEarth.z * uRadius, h = max(r - 1., 0.), a = uTime * .012;
    const vec3 AIR = vec3(.28, .58, 1.);
    c += AIR * (.50 * exp(-h / .035) + .10 * exp(-h / .16)) * (.06 + .95 * smoothstep(-.4, .55, dot(vec3(m / max(r, 1e-3), 0.), uSun))) * smoothstep(1. - 5. / radius, 1. - 2.5 / radius, r);
    if (r > 1.) return c;
    vec3 n = vec3(m, sqrt(1. - r * r)), q = uEarthView * n;
    vec2 uv = sphere(vec3(cos(a) * q.x + sin(a) * q.y, cos(a) * q.y - sin(a) * q.x, q.z));
    float s = dot(n, uSun);
    vec3 g = pow(textureLod(uMap2, uv, lodOf(2048., radius, n.z)).rgb, vec3(1.9)) * 1.9;
    float cloud = textureLod(uMap3, uv - vec2(uTime * .0004, 0.), lodOf(1024., radius, n.z)).r;
    g = mix(g, vec3(.93, .96, 1.), cloud * .88) * smoothstep(-.10, .22, s) * (.35 + .75 * max(s, 0.)) + vec3(.002, .004, .010);
    g = mix(g, AIR * (.04 + .95 * smoothstep(-.25, .45, s)), pow(1. - n.z, 2.6) * .8);
    return mix(g, c, smoothstep(1. - 1.6 / radius, 1., r));
}

vec3 scene(vec2 p, vec3 sky) {
    float r = length(p);
    vec3 c = earth(sky, p);
    if (r < 1.) c = mix(globe(vec3(p, sqrt(1. - r * r))), c, smoothstep(1. - 1.6 / uRadius, 1., r));
    return c;
}`,
    mars: RELIEF + `
vec3 globe(vec3 n) {
    vec3 p = uView * n;
    vec2 uv = sphere(p);
    float s = dot(n, uSun), lod = lodOf(2048., uRadius, n.z), t = uTime * .02;
    vec3 ground = linear(textureLod(uMap, uv, lod).rgb);
    ground = mix(vec3(dot(ground, vec3(.33))), ground, .72) * vec3(1.25, 1.18, 1.);
    float light = smoothstep(-.05, .18, s) * max(dot(relief(p, uv, lod, 2048., 1.5), uView * uSun), 0.) * 1.6;
    // Staub: eine Front, die langsam über die Scheibe zieht und einen weichen Schatten wirft
    vec3 q = p * 3. + vec3(t * 1.3, -t, t * .3), curl = vec3(soft(q), soft(q + 7.), soft(q + 13.)) - .47;
    float front = smoothstep(.50, .74, fbm(p * 2.1 + vec3(-t * 1.6, t * .7, 0.) + curl * .5));
    float puff = fbm(p * 8. + curl * 3.5 + vec3(-t * 4., 0., 0.));
    vec3 c = ground * light * (1. - .35 * front);
    c = mix(c, vec3(.93, .56, .31) * (.62 + .75 * puff) * smoothstep(-.08, .45, s) * 1.05, front * smoothstep(.30, .62, puff + .12) * .72);
    // Sonnenuntergänge sind auf dem Mars blau
    c = c * mix(.6, 1., sqrt(n.z)) + vec3(.16, .36, .80) * bell(s - .02, .10) * (.05 + .22 * pow(1. - n.z, 1.5));
    return mix(c, vec3(.98, .62, .42) * smoothstep(-.1, .6, s), pow(1. - n.z, 3.) * .55);
}

vec3 scene(vec2 p, vec3 sky) {
    float r = length(p);
    vec3 c = sky + air(p, vec3(1., .60, .40), .022, .6);
    if (r < 1.) c = mix(globe(vec3(p, sqrt(1. - r * r))), c, smoothstep(1. - 1.6 / uRadius, 1., r));
    return c;
}`,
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
    vec4 t = texture(uMap2, vec2(x, .5));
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
    if (t > 0. && x > 0. && x < 1.) light *= 1. - .85 * textureLod(uMap2, vec2(x, .5), 3.).a;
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
    uranus: `
// Schmale, dunkle Ringe, senkrecht wie eine Zielscheibe; rgb schon mit der Deckkraft a verrechnet, z = Tiefe
vec4 ring(vec2 p, out float z) {
    vec3 pole = vec3(uView[0].z, uView[1].z, uView[2].z);
    z = -dot(pole.xy, p) / (abs(pole.z) < 1e-3 ? 1e-3 : pole.z);
    vec3 at = vec3(p, z);
    float r = length(at), px = min(fwidth(r), .1) * .7;
    if (r > 2.2) return vec4(0.);
    float a = .95 * bell(r - 2., max(.010, px)) + .035 * smoothstep(1.55, 1.65, r) * smoothstep(2.05, 1.98, r);
    a += .42 * (bell(r - 1.86, max(.0035, px)) + bell(r - 1.89, max(.0035, px)));
    a += .36 * (bell(r - 1.79, max(.0035, px)) + bell(r - 1.75, max(.0035, px)));
    a += .30 * (bell(r - 1.67, max(.003, px)) + bell(r - 1.64, max(.003, px)));
    float along = dot(at, uSun), light = along < 0. ? smoothstep(.96, 1.03, length(at - uSun * along)) : 1.;
    a = min(a, 1.);
    return vec4(vec3(.74, .90, .95) * (.06 + .86 * light) * a, a);
}

vec3 globe(vec3 n) {
    vec3 w = uView * n;
    float s = dot(n, uSun), cs = cos(uSpin), sn = sin(uSpin);
    vec3 p = vec3(cs * w.x + sn * w.y, cs * w.y - sn * w.x, w.z);
    vec3 ground = linear(textureLod(uMap, sphere(p), lodOf(256., uRadius, n.z)).rgb) * vec3(.80, 1.02, 1.08);
    ground *= .965 + .07 * fbm(vec3(p.xy * 1.5, p.z * 13.));
    ground = mix(ground, vec3(.80, .97, .98), smoothstep(.50, .93, p.z) * .42) * (1. - .07 * bell(p.z - .62, .05)); // helle Haube am Pol
    vec3 c = ground * (smoothstep(-.12, .35, s) * (.28 + .9 * max(s, 0.)) * mix(.6, 1., sqrt(n.z)) * .80 + vec3(.012, .018, .024));
    return mix(c, vec3(.55, .95, 1.) * smoothstep(-.2, .6, s) * .85, pow(1. - n.z, 2.8) * .55);
}

vec3 scene(vec2 p, vec3 sky) {
    float r = length(p), z;
    vec4 rings = ring(p, z);
    vec3 c = sky + air(p, vec3(.55, .95, 1.), .032, .7);
    if (z < 0.) c = c * (1. - rings.a) + rings.rgb;
    if (r < 1.) c = mix(globe(vec3(p, sqrt(1. - r * r))), c, smoothstep(1. - 1.6 / uRadius, 1., r));
    return z < 0. ? c : c * (1. - rings.a) + rings.rgb;
}`,
    pluto: RELIEF + `
vec3 globe(vec3 n) {
    vec3 p = uView * n;
    vec2 uv = sphere(p);
    float s = dot(n, uSun), lod = lodOf(1024., uRadius, n.z);
    vec3 ground = linear(textureLod(uMap, uv, lod).rgb) * vec3(1.16, 1.05, .93);
    float light = smoothstep(-.04, .16, s) * max(dot(relief(p, uv, lod, 1024., 1.), uView * uSun), 0.) * 1.75;
    return mix(ground * (light + vec3(.012, .016, .026)), vec3(.36, .58, 1.) * (.10 + .9 * smoothstep(-.4, .5, s)), pow(1. - n.z, 3.4) * .55);
}

vec3 scene(vec2 p, vec3 sky) {
    // Feine blaue Dunstschichten, zur Sonne hin am hellsten
    float r = length(p), h = max(r - 1., 0.), haze = exp(-h / .030) * .75;
    for (int i = 1; i < 6; i++) haze += .17 * bell(h - float(i) * .021, .0045) * exp(-float(i) * .28);
    vec3 c = sky + vec3(.26, .50, 1.) * haze * (.16 + .95 * smoothstep(-.7, .5, dot(vec3(p / max(r, 1e-3), 0.), uSun)));
    if (r < 1.) c = mix(globe(vec3(p, sqrt(1. - r * r))), c, smoothstep(1. - 1.6 / uRadius, 1., r));
    return c;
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
    vec3 sky = stars(gl_FragCoord.xy / uHeight);
#ifndef OWN_SUN
    sky += sunInSky(p);
#endif
    vec3 c = scene(p, sky);
    c = pow(clamp(c, 0., 1.), vec3(1. / 2.1));
    // Feines Rauschen gegen sichtbare Stufen im Verlauf
    color = vec4(c + (hash(gl_FragCoord.xy) - .5) / 255., 1.);
}`;

const UNIFORMS = ["uCentre", "uRadius", "uHeight", "uTime", "uSpin", "uView", "uSun", "uSunAt", "uMoon", "uFlash", "uTurn", "uEarth", "uEarthView"];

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
/** Richtung zur Sonne, wie der Mond heute wirklich beschienen wird (zunehmend von rechts) */
const moonLight = () => {
    const phase = skyAt(Date.now(), 0, 0).elongation * RAD;
    return unit([Math.sin(phase), .05, -Math.cos(phase)]);
};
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

/** Alle Himmelskörper von der Sonne nach außen, in dieser Reihenfolge wechseln sie bei „Rotierend“ */
export const BODY_ORDER = ["sun", "mercury", "venus", "earth", "moon", "mars", "jupiter", "saturn", "uranus", "neptune", "pluto"];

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
        const images = await Promise.all(this.portrait.maps.map(async map => {
            const [file, width] = map.split(":"), img = new Image();
            img.src = `./src/solar/${file}.webp`;
            await img.decode();
            if (!width) return img;
            const small = Object.assign(document.createElement("canvas"), { width: +width, height: width / 2 });
            small.getContext("2d").drawImage(img, 0, 0, small.width, small.height);
            return small;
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
            gl.uniform1i(gl.getUniformLocation(program, i ? `uMap${i + 1}` : "uMap"), i);
        });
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
        if (p.sway) turn = { ...turn, lon: turn.lon + p.sway * Math.sin((time - 40) * .1) };
        const W = Math.round(w * scale), H = Math.round(h * scale);
        if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
        gl.viewport(0, 0, W, H);
        const home = axes(p.lat, p.lon, p.roll), view = axes(p.lat + turn.lat, p.lon + turn.lon, p.roll);
        const { cx, cy, radius } = this.globe(w, h, zoom), base = radius / zoom;

        // Die Sonne steht fest am Himmel und beleuchtet den Himmelskörper genau von dort, auch beim Drehen.
        // light: Richtung zu ihr in der Ausgangslage, fov: Blickwinkel am Himmel in Bogenmaß je Radius
        let light = [0, 0, 1], fov = MOON_FOV;
        if (p.sunAt || p.sunBy) {
            const [x, y] = p.sunBy || [(p.sunAt[0] * w - cx) / base, (cy - p.sunAt[1] * h) / base];
            const angle = p.sunAngle || SUN_ANGLE, far = Math.hypot(x, y), side = Math.sin(angle) / far;
            light = [side * x, side * y, -Math.cos(angle)];
            fov = angle / far;
        } else if (this.name === "moon") light = moonLight();
        const turned = v => toScreen(view, toPlanet(home, v)), sun = turned(light);
        // Ort und Größe am Himmel. Beim Zoomen rückt er nur halb so stark mit, wie bei der Erde
        const depth = Math.sqrt(zoom), place = (v, size) => {
            const sky = inSky(v), reach = sky.angle / fov / depth;
            return [sky.x * reach, sky.y * reach, size * depth * Math.min(h, w * .82) / radius];
        };
        gl.uniform3fv(u.uSunAt, place(sun, p.sunSize || 0));
        if (p.earthBy) {
            const [x, y] = p.earthBy, far = Math.hypot(x, y), angle = far * fov, side = Math.sin(angle) / far;
            gl.uniform3fv(u.uEarth, place(turned([side * x, side * y, -Math.cos(angle)]), p.earthSize));
            gl.uniformMatrix3fv(u.uEarthView, false, axes(18 + turn.lat * .5, turn.lon - 30, 0).flat());
        }
        gl.uniform3fv(u.uSun, sun);

        gl.uniform2f(u.uCentre, cx * scale, H - cy * scale);
        gl.uniform1f(u.uRadius, radius * scale);
        gl.uniform1f(u.uHeight, H);
        gl.uniform1f(u.uTime, time);
        gl.uniform1f(u.uSpin, p.spin * RAD * time);
        gl.uniformMatrix3fv(u.uView, false, view.flat());
        gl.uniform2f(u.uTurn, turn.lon * RAD, turn.lat * RAD);
        gl.uniform3fv(u.uMoon, turned([-.46, .69, .94]));
        const none = [0, 0, 1, 0], strike = (shift, every) => {
            const f = flash(time, shift, every, view, sun);
            f[3] *= p.flashes;
            return f;
        };
        gl.uniform4fv(u.uFlash, p.flashes && moving ? [...strike(0, 3.4), ...strike(.47, 5.3)] : [...none, ...none]);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
}
