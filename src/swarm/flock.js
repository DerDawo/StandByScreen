/**
 * Schwarm für den Uhr-Stil „Schwarm“ („Boids“ nach Craig Reynolds): Jedes Tier kennt nur seine Nachbarn und hält sich
 * an drei Regeln, nämlich Abstand halten, Richtung angleichen und zusammenbleiben. Mehr braucht es nicht, damit sich
 * alle zusammen bewegen.
 *
 * Welt: Die halbe Bildhöhe ist 1, die Mitte 0, z = 0 ist nah und wächst in die Tiefe.
 */

/** Seitenverhältnis des Bildes (Breite durch Höhe), setzt swarm.js */
export const stage = { aspect: 2.2 };

export const random = (a, b) => a + Math.random() * (b - a);
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const mixAll = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

/** Abstand des Auges zur Ebene z = 0, daraus die Verkleinerung in der Tiefe */
export const EYE = 2.4;
export const near = z => EYE / (EYE + z);

const GRID = 64;
const SHARE = 3; // je Schritt schaut sich nur jedes dritte Tier seine Nachbarn an, das spart den Großteil der Arbeit

export class Flock {
    /**
     * n Tiere. o: speed Tempo, sight Sichtweite, gap Wunschabstand, apart/align/together Stärke der drei Regeln,
     * level bremst steiles Auf und Ab, depth Tiefe des Raums, edgeX/edgeY/edgeForce Rand, scare/scareRadius wie das Antippen wirkt
     */
    constructor(n, o) {
        this.n = n;
        this.o = o;
        this.turn = 0;
        for (const k of ["x", "y", "z", "vx", "vy", "vz", "ax", "ay", "az", "dx", "dy", "dz", "beat", "size"]) this[k] = new Float32Array(n);
        this.head = new Int32Array(GRID * GRID);
        this.next = new Int32Array(n);
        for (let i = 0; i < n; i++) {
            this.dx[i] = 1;
            this.vx[i] = o.speed;
            this.vy[i] = random(-.1, .1);
            this.z[i] = random(0, o.depth);
            this.beat[i] = random(0, 6.28);
            this.size[i] = random(.86, 1.14);
        }
    }

    /** Einteilung in Felder: Nachbarn liegen immer in den neun Feldern rundherum. */
    #sort() {
        const { n, x, y, head, next } = this;
        head.fill(-1);
        for (let i = 0; i < n; i++) {
            const c = this.#cell(y[i]) * GRID + this.#cell(x[i]);
            next[i] = head[c];
            head[c] = i;
        }
    }

    #cell(v) { return clamp(Math.floor(v / this.o.sight) + GRID / 2, 1, GRID - 2); }

    /** touch: { x, y, force } im Bild, pull(i, out) schreibt den Zug zum Ziel des Schwarms nach out. */
    step(dt, touch, pull) {
        const { n, o, x, y, z, vx, vy, vz, ax, ay, az, dx, dy, dz, size, beat, head, next } = this;
        const sight2 = o.sight ** 2, gap2 = o.gap ** 2, out = [0, 0, 0];
        this.#sort();
        this.turn = (this.turn + 1) % SHARE;
        const { turn } = this;
        for (let i = 0; i < n; i++) {
            if (i % SHARE === turn) {
                let m = 0, sx = 0, sy = 0, sz = 0, px = 0, py = 0, pz = 0, qx = 0, qy = 0, qz = 0;
                const cx = this.#cell(x[i]), cy = this.#cell(y[i]);
                for (let gy = -1; gy < 2; gy++) for (let gx = -1; gx < 2; gx++) {
                    for (let j = head[(cy + gy) * GRID + cx + gx]; j >= 0; j = next[j]) {
                        if (j === i) continue;
                        const ex = x[j] - x[i], ey = y[j] - y[i], ez = z[j] - z[i], d2 = ex * ex + ey * ey + ez * ez;
                        if (d2 > sight2) continue;
                        if (d2 < gap2) {
                            const d = Math.sqrt(d2), k = (1 - d / o.gap) / (d + .001);
                            qx -= ex * k; qy -= ey * k; qz -= ez * k;
                        }
                        m++;
                        sx += vx[j]; sy += vy[j]; sz += vz[j];
                        px += ex; py += ey; pz += ez;
                    }
                }
                let fx = qx * o.apart, fy = qy * o.apart, fz = qz * o.apart;
                if (m) {
                    fx += (sx / m - vx[i]) * o.align + px / m * o.together;
                    fy += (sy / m - vy[i]) * o.align + py / m * o.together;
                    fz += (sz / m - vz[i]) * o.align + pz / m * o.together;
                }
                // Am Rand umkehren
                const p = near(z[i]), bx = stage.aspect / p * o.edgeX, by = 1 / p * o.edgeY;
                if (x[i] > bx) fx -= (x[i] - bx + .1) * o.edgeForce;
                if (x[i] < -bx) fx += (-bx - x[i] + .1) * o.edgeForce;
                if (y[i] > by) fy -= (y[i] - by + .05) * o.edgeForce * 2;
                if (y[i] < -by) fy += (-by - y[i] + .05) * o.edgeForce * 2;
                if (z[i] < 0) fz -= z[i] * 5;
                if (z[i] > o.depth) fz -= (z[i] - o.depth) * 4;
                ax[i] = fx; ay[i] = fy; az[i] = fz;
            }
            pull(i, out);
            let fx = ax[i] + out[0], fy = ay[i] + out[1], fz = az[i] + out[2], hurry = 1;
            if (touch.force) {
                const p = near(z[i]), ex = x[i] - touch.x / p, ey = y[i] - touch.y / p, d = Math.hypot(ex, ey) + .01;
                if (d < o.scareRadius) {
                    const k = (1 - d / o.scareRadius) * touch.force;
                    fx += ex / d * k * o.scare;
                    fy += ey / d * k * o.scare;
                    hurry = 1 + (o.scare < 0 ? .4 : 1.6) * k;
                }
            }
            const k = (o.speed * hurry * size[i] / (Math.hypot(vx[i], vy[i], vz[i]) + 1e-4) - 1) * 2.2;
            fx += vx[i] * k;
            fy += vy[i] * k - vy[i] * o.level;
            fz += vz[i] * k;
            vx[i] += fx * dt; vy[i] += fy * dt; vz[i] += fz * dt;
            const v = Math.hypot(vx[i], vy[i], vz[i]) + 1e-4, max = o.speed * 3.2;
            if (v > max) { vx[i] *= max / v; vy[i] *= max / v; vz[i] *= max / v; }
            x[i] += vx[i] * dt; y[i] += vy[i] * dt; z[i] += vz[i] * dt;
            // Blickrichtung folgt der Bewegung etwas träger
            const w = Math.min(1, dt * 5), q = Math.min(v, max);
            dx[i] += (vx[i] / q - dx[i]) * w;
            dy[i] += (vy[i] / q - dy[i]) * w;
            dz[i] += (vz[i] / q - dz[i]) * w;
            beat[i] += dt * (4 + 7 * Math.min(2.5, q / o.speed));
        }
    }
}
