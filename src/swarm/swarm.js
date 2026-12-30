/**
 * Szene für den Uhr-Stil „Schwarm“: Vögel am Himmel, Fische im Meer oder Leuchtkäfer im Wald, je nach Einstellung.
 * Hier liegt alles, was die drei gemeinsam haben: Zeichenfläche, Auflösung, Tageslicht und Antippen.
 */
import { stage } from "./flock.js";
import { Birds } from "./birds.js";
import { Sea } from "./sea.js";
import { Forest } from "./forest.js";

/** Welcher Schwarm, Schlüssel wie in den Einstellungen der App (SWARM_KINDS in Prefs.kt). Der erste ist der Standard. */
export const SWARMS = { birds: Birds, fish: Sea, fireflies: Forest };

/** Stunde, ab der ein Licht gilt. Leuchtkäfer sieht man am Tag nicht, darum bleibt es bei ihnen immer dämmrig. */
const DAY = [[6, "morning"], [10, "noon"], [17, "evening"], [21, "night"]];
const DUSKY = { morning: "dusk", noon: "evening", evening: "dusk", night: "night" };

const WARM_UP = 150, WARM_UP_STEP = 1 / 30; // so viele Schritte vorab, damit der Schwarm schon in Bewegung ist
const LOWEST_QUALITY = .5;

export class SwarmScene {
    /** light: "auto" (nach der Uhrzeit) oder fest eines aus lights des Schwarms */
    constructor(canvas, { kind, light }) {
        this.canvas = canvas;
        this.type = SWARMS[kind];
        this.fixed = this.type.lights.includes(light) ? light : null;
        this.touch = { x: 0, y: 0, force: 0 };
        this.t = 0;
        this.quality = 1;
        this.swarm = null;
    }

    /** Startet die Grafik und lässt den Schwarm einfliegen, in kleinen Häppchen, damit nichts ruckelt. */
    async setup() {
        const { canvas } = this;
        const gl = canvas.getContext("webgl2", { alpha: false, antialias: this.type === Sea, depth: this.type === Sea });
        if (!gl) throw new Error("WebGL 2 fehlt");
        const swarm = new this.type(gl);
        canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); this.swarm = null; });
        this.#measure();
        swarm.light(this.#light(new Date()), true);
        for (let i = 0; i < WARM_UP;) {
            const start = performance.now();
            while (i < WARM_UP && performance.now() - start < 6) {
                this.t += WARM_UP_STEP;
                swarm.step(WARM_UP_STEP, this.t, this.touch);
                i++;
            }
            await new Promise(done => setTimeout(done, 4));
        }
        await swarm.loaded;
        if (gl.isContextLost()) throw new Error("WebGL-Kontext verloren");
        this.gl = gl;
        this.swarm = swarm;
        this.draw();
    }

    #light(now) {
        if (this.fixed) return this.fixed;
        const [, name] = DAY.findLast(([from]) => now.getHours() >= from) || DAY.at(-1);
        return this.type === Forest ? DUSKY[name] : name;
    }

    /** Licht zur Uhrzeit, mit sanftem Übergang (now: sofort) */
    updateLight(date, now) { this.swarm?.light(this.#light(date), now); }

    /** Größe der Zeichenfläche in Pixeln; auf langsamen Geräten weniger, siehe slower() */
    #measure() {
        const { clientWidth: w, clientHeight: h } = this.canvas;
        stage.aspect = w && h ? w / h : 2.2;
        const k = Math.min(this.type.scale, window.devicePixelRatio || 1) * this.quality;
        return [Math.max(2, Math.round(w * k)), Math.max(2, Math.round(h * k))];
    }

    /** Das Gerät kommt nicht hinterher: weniger Pixel. false, wenn es nicht weiter heruntergeht */
    slower() {
        if (this.quality <= LOWEST_QUALITY) return false;
        this.quality = Math.max(LOWEST_QUALITY, this.quality * .8);
        return true;
    }

    /** x, y in Pixeln der Fläche: Vögel und Fische weichen aus, Leuchtkäfer schicken eine Lichtwelle los. */
    tap(x, y) {
        const { clientWidth: w, clientHeight: h } = this.canvas;
        this.touch.x = (x * 2 - w) / h;
        this.touch.y = (h - y * 2) / h;
        this.touch.force = 1;
        this.swarm?.tap?.(this.touch.x, this.touch.y, this.t);
    }

    step(dt) {
        // Lange Pausen zwischen zwei Bildern in Schritte teilen, sonst schießen die Tiere übers Ziel hinaus
        const n = Math.ceil(dt / .04);
        for (let i = 0; i < n; i++) {
            this.t += dt / n;
            this.touch.force = Math.max(0, this.touch.force - dt / n * 1.3);
            this.swarm.step(dt / n, this.t, this.touch);
        }
    }

    draw() {
        if (!this.swarm) return;
        const [w, h] = this.#measure(), { canvas } = this;
        if (canvas.width !== w || canvas.height !== h || !this.sized) {
            canvas.width = w;
            canvas.height = h;
            this.swarm.resize(w, h);
            this.sized = true;
        }
        this.swarm.draw(this.t);
    }
}
