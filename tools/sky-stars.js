/**
 * Erzeugt src/sky/stars.js: helle Sterne und Sternbildlinien für den Uhr-Stil „Himmel“.
 * Quelle: d3-celestial von Olaf Frohn (BSD-3-Clause), Namen auf Deutsch.
 *
 *   npm i --no-save d3-celestial@0.7
 *   node tools/sky-stars.js > src/sky/stars.js
 *
 * Koordinaten in Grad (Rektaszension, Deklination, J2000). Übernommen werden Sterne bis
 * Größenklasse 5,5 und die 32 großen Sternbilder (Rang 1 und die Auswahl in EXTRA).
 */
const path = require("path");
const data = path.join(path.dirname(require.resolve("d3-celestial/package.json")), "data");
const load = name => require(path.join(data, name)).features;
const round = v => Math.round(v * 100) / 100;

const EXTRA = ["Lyr", "UMi", "Her", "Dra", "Cru"];
const NAMES = { UMa: "Großer Bär", Car: "Kiel des Schiffs" };

const stars = load("stars.6.json")
    .filter(f => f.properties.mag <= 5.5)
    .sort((a, b) => a.properties.mag - b.properties.mag)
    .map(f => [...f.geometry.coordinates.map(round), Math.round(f.properties.mag * 10) / 10,
        Math.round((Number(f.properties.bv) || 0) * 10) / 10]);

const info = new Map(load("constellations.json").map(f => [f.id, f]));
const constellations = load("constellations.lines.json")
    .filter(f => info.get(f.id).properties.rank === "1" || EXTRA.includes(f.id))
    .map(f => ({
        id: f.id,
        name: NAMES[f.id] || info.get(f.id).properties.de,
        lines: f.geometry.coordinates.map(line => line.map(p => p.map(round))),
    }));

console.log(`// Erzeugt von tools/sky-stars.js aus d3-celestial. Nicht von Hand ändern.
//
// d3-celestial: Copyright (c) 2015, Olaf Frohn. All rights reserved.
${require("fs").readFileSync(path.join(data, "..", "LICENSE"), "utf8").split("\n").slice(2).map(l => `// ${l}`.trimEnd()).join("\n").replace(/(\n\/\/)+$/, "")}

// [Rektaszension, Deklination, Größenklasse, Farbindex B-V]
export const STARS = ${JSON.stringify(stars)};
export const CONSTELLATIONS = ${JSON.stringify(constellations)};`);
