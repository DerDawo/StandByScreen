/**
 * Tageslicht für den Uhr-Stil „Schwarm“ nach dem echten Sonnenstand, darum wird es im Winter früher Nacht als im Sommer.
 * Reihenfolge: Nacht, Morgendämmerung, Morgen, Mittag, Spätnachmittag, Abenddämmerung, Abend und wieder Nacht.
 * Dazwischen gehen die Farben fließend ineinander über. Der Mond hat seine echte Phase und ist nur da, wenn er am Himmel steht.
 */
import { skyAt } from "../sky/sky.js";
import { clamp, mixAll } from "./flock.js";

const RAD = Math.PI / 180;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/* Unter dem Horizont zählt die Höhe der Sonne in Grad, darüber der Anteil des Tages: 0 am Horizont, 10 beim höchsten Stand */
const RISING = [[-14, "night"], [-3, "dawn"], [3.5, "morning"], [9, "noon"]];
const SETTING = [[-14, "night"], [-7, "evening"], [-1, "dusk"], [4.5, "late"], [9, "noon"]];

/** Richtung zu einem anderen Punkt am Himmel (beide als [Höhe, Azimut]): [rechts, oben] */
function toward([alt, az], [alt2, az2]) {
    const s = d => Math.sin(d * RAD), c = d => Math.cos(d * RAD);
    const x = c(alt2) * s(az2 - az), y = c(alt) * s(alt2) - s(alt) * c(alt2) * c(az2 - az), l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
}

/** Zwischen welchen beiden Tageszeiten es gerade ist (k von 0 bis 1) und wie der Mond steht */
export function daylightAt(time, { lat, lon }) {
    const { sun, moon, lit } = skyAt(time, lat, lon);
    const rising = Math.sin(sun[1] * RAD) > 0; // im Osten
    let at = sun[0];
    if (at > 0) {
        // Höchster Stand heute: in ein paar Schritten durch den Tag gesucht
        let top = at;
        for (let h = -14; h <= 14; h += .5) top = Math.max(top, skyAt(time + h * 36e5, lat, lon).sun[0]);
        at = Math.asin(clamp(Math.sin(sun[0] * RAD) / Math.sin(top * RAD), 0, 1)) / RAD / 9;
    }
    const steps = rising ? RISING : SETTING;
    let i = 0;
    while (i < steps.length - 2 && at > steps[i + 1][0]) i++;
    const north = toward(moon, [lat, 0]), light = toward(moon, sun), lz = 2 * lit - 1, side = Math.sqrt(Math.max(0, 1 - lz * lz));
    return {
        from: steps[i][1], to: steps[i + 1][1], k: smooth(steps[i][0], steps[i + 1][0], at),
        moon: { moonUp: smooth(0, 5, moon[0]) * smooth(.01, .04, lit), moonLit: lit, moonSun: [light[0] * side, light[1] * side, lz], moonNorth: north },
    };
}

/** Mischt zwei Einträge einer Farbtabelle */
export const blend = (table, { from, to, k }) => Object.fromEntries(Object.entries(table[from]).map(([key, v]) => [key, mixAll(v, table[to][key], k)]));

/** Mond als Kugel aus dem echten Foto; v: Ort auf der Scheibe (-1 bis 1, oben positiv), ergibt lineare Farbe */
export const MOON = `
uniform sampler2D moonPhoto;
uniform float moonUp, moonLit;
uniform vec3 moonSun;
uniform vec2 moonNorth;
vec3 moonFace(vec2 v) {
    float light = dot(vec3(v, sqrt(max(0., 1. - dot(v, v)))), moonSun);
    vec2 at = vec2(v.x * moonNorth.y - v.y * moonNorth.x, dot(v, moonNorth));
    vec3 c = pow(textureLod(moonPhoto, at * .5 + .5, 0.).rgb, vec3(2.2)) * vec3(1.04, 1., .92);
    return c * (1.35 * smoothstep(-.02, .30, light) + .012 * (1. - moonLit));
}`;
