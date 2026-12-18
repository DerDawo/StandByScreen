/**
 * Erzeugt src/worldmap.js: die Landmassen als Punktraster für die Weltkarte (#44).
 * Quelle: Natural Earth 1:50m (gemeinfrei) aus dem npm-Paket world-atlas.
 *
 *   npm i --no-save world-atlas@2 topojson-client@3
 *   node tools/worldmap-dots.js > src/worldmap.js
 *
 * Raster: 2,4° je Punkt, 150 Spalten (180° W bis 180° O) und 60 Zeilen (84° N bis 60° S).
 * Ein Punkt ist Land, wenn seine Mitte oder mindestens zwei von vier Nachbarpunkten
 * (±0,6°) auf Land liegen, damit auch kleinere Inseln (Großbritannien, Japan, Neuseeland) bleiben.
 */
const topo = require("topojson-client");
const t = require("world-atlas/land-50m.json");

const STEP = 2.4, COLS = 150, ROWS = 60, TOP = 84;
const land = topo.feature(t, t.objects.land);
const rings = [];
for (const f of land.features) {
    const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const poly of polys) for (const ring of poly) {
        // Längen stetig machen, Ringe um den Pol (Antarktis) über den Pol schließen
        let off = 0, prev = null;
        const pts = ring.map(([lo, la]) => {
            if (prev !== null) { if (lo - prev > 180) off -= 360; else if (lo - prev < -180) off += 360; }
            prev = lo;
            return [lo + off, la];
        });
        const span = pts[pts.length - 1][0] - pts[0][0];
        if (Math.abs(span) > 180) pts.push([pts[pts.length - 1][0], -90], [pts[0][0], -90]);
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        rings.push({ pts, x0, x1, y0, y1 });
    }
}

function inside(lo, la) {
    let n = 0;
    for (const k of [-360, 0, 360]) {
        const x = lo + k;
        for (const r of rings) {
            if (x < r.x0 || x > r.x1 || la < r.y0 || la > r.y1) continue;
            const p = r.pts;
            for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
                if ((p[i][1] > la) !== (p[j][1] > la)
                    && x < (p[j][0] - p[i][0]) * (la - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) n++;
            }
        }
    }
    return n % 2 === 1;
}

const rows = [];
for (let r = 0; r < ROWS; r++) {
    const la = TOP - STEP / 2 - r * STEP;
    let bits = "";
    for (let c = 0; c < COLS; c++) {
        const lo = -180 + STEP / 2 + c * STEP, d = STEP / 4;
        const near = [[d, 0], [-d, 0], [0, d], [0, -d]].filter(([a, b]) => inside(lo + a, la + b)).length;
        bits += inside(lo, la) || near >= 2 ? "1" : "0";
    }
    // 4 Bit je Hex-Zeichen, auf volle Zeichen aufgefüllt
    rows.push(bits.padEnd(Math.ceil(COLS / 4) * 4, "0").match(/.{4}/g).map(b => parseInt(b, 2).toString(16)).join(""));
}

console.log(`// Erzeugt von tools/worldmap-dots.js aus Natural Earth 1:50m (gemeinfrei). Nicht von Hand ändern.
// Landmassen als Punktraster: ${ROWS} Zeilen von ${TOP}° N nach Süden, ${COLS} Spalten ab 180° W, je ${STEP}°.
export const WORLD_DOTS = { step: ${STEP}, cols: ${COLS}, top: ${TOP}, rows: [
${rows.map(r => `    "${r}",`).join("\n")}
] };`);
