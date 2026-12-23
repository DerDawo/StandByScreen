/**
 * Bewegtes Wetter für den Uhr-Stil „Himmel“: ziehende Wolken und Nebel (WebGL, klein gerechnet
 * und weich vergrößert), fallender Regen und Schnee sowie Blitze (Canvas 2D). Liegt über dem Himmel
 * aus sky.js, der weiter nur einmal pro Minute gezeichnet wird. Was zu sehen ist, beschreibt die
 * Szene, die drawSky() zurückgibt.
 */
const CLOUD_HEIGHT = 180; // Bildpunkte in der Höhe, der Browser vergrößert weich
const RAIN_FRAME_MS = 30, SLOW_FRAME_MS = 45;

const VERTEX = `#version 300 es
    in vec2 p;
    void main() { gl_Position = vec4(p, 0., 1.); }`;

const FRAGMENT = `#version 300 es
    precision highp float;
    uniform vec2 size;
    uniform vec3 forward, right, up;  // Blick, siehe createView() in sky.js
    uniform vec3 view;                // Maßstab, Mitte x, Mitte y in % der Bildschirmhöhe
    uniform vec3 sun, light, dark, glow;
    uniform float kind;               // 0 lockere Wolken, 1 geschlossene Decke, 2 Nebel
    uniform float from, opacity, sunGlow, sunShine, time, flash;
    uniform sampler2D table;
    out vec4 color;

    float cell(ivec2 c) { return texelFetch(table, c & 255, 0).r; }
    float noise(vec2 p) {
        ivec2 i = ivec2(floor(p));
        vec2 f = fract(p);
        f = f * f * (3. - 2. * f);
        return mix(mix(cell(i), cell(i + ivec2(1, 0)), f.x), mix(cell(i + ivec2(0, 1)), cell(i + ivec2(1, 1)), f.x), f.y);
    }
    // Feine Anteile ziehen etwas schneller als grobe, so verändern die Wolken langsam ihre Form
    float clouds(vec2 p, int octaves) {
        float sum = 0., amp = .5, norm = 0.;
        for (int i = 0; i < octaves; i++) {
            sum += amp * noise(p);
            norm += amp;
            amp *= .5;
            p = vec2(p.x * 1.62 + p.y * 1.18 + 3.1, p.y * 1.62 - p.x * 1.18 + 7.7) + time * .012 * float(i);
        }
        return sum / norm;
    }

    void main() {
        vec2 at = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) * 100. / size.y;
        vec2 q = vec2(at.x - view.y, view.z - at.y) / view.x / 2.;
        float s = dot(q, q);
        vec3 v = (forward * (1. - s) + 2. * (right * q.x + up * q.y)) / (1. + s);
        color = vec4(0.);
        if (v.z < -.12) return; // unter dem Horizont liegt die Landschaft
        float e = degrees(asin(clamp(v.z, 0., 1.)));
        float away = degrees(acos(clamp(dot(v, sun), -1., 1.)));

        float alpha, shade;
        if (kind > 1.5) {
            vec2 p = vec2(v.x * 2.2 + time * .06, v.z * 7. - time * .01);
            float bank = clouds(p, 4);
            alpha = (.5 + .5 * smoothstep(.2, .7, bank)) * (1. - .35 * smoothstep(20., 60., e));
            shade = .15 + 1.1 * smoothstep(.25, .75, bank);
        } else {
            vec2 p = v.xy * 1.875 / (max(v.z, 0.) + .2) + 62. + vec2(time * .028, time * .007);
            float density = clouds(p, 6);
            // Zur Sonne hin dünner = beschienene Kante
            float toSun = clouds(p + sun.xy / max(length(sun.xy), .01) * .2, 4);
            bool loose = kind < .5;
            alpha = smoothstep(from, from + (loose ? .17 : .3), density);
            shade = clamp(.62 + (density - toSun) * 3.2 - (alpha - .5) * (loose ? .35 : .2), 0., 1.);
            if (loose) alpha *= smoothstep(1., 11., e) * .94;
            else {
                alpha = .45 + .55 * alpha;
                shade = .55 + (shade - .55) * (.12 + .88 * smoothstep(4., 34., e)) * .85;
            }
        }
        float shine = .5 * exp(-away / 9.) * sunGlow + sunShine * exp(-away / 6.);
        vec3 c = mix(dark, light, shade) + shine * glow + flash * vec3(.42, .42, .55) * (.35 + .65 * shade);
        alpha *= opacity;
        color = vec4(clamp(c, 0., 1.) * alpha, alpha);
    }`;

const UNIFORMS = ["size", "forward", "right", "up", "view", "sun", "light", "dark", "glow", "kind", "from",
    "opacity", "sunGlow", "sunShine", "time", "flash", "table"];

function createProgram(gl) {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, "p");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || "Shader");
    return program;
}

export class WeatherLayer {
    /** noise: 256×256 Zufallswerte (0 bis 1), isVisible: ob der Stil gerade zu sehen ist */
    constructor(cloudCanvas, dropCanvas, noise, isVisible) {
        this.cloudCanvas = cloudCanvas;
        this.dropCanvas = dropCanvas;
        this.noise = noise;
        this.isVisible = isVisible;
        this.scene = null;
        this.running = false;
        this.gl = null;
        this.drops = [];
        this.lastTime = 0;
        this.nextBolt = 0;
        this.bolt = null;
        this.skip = false;
        this.calm = window.matchMedia("(prefers-reduced-motion: reduce)");
        this.calm.addEventListener("change", () => this.wake());
        document.addEventListener("visibilitychange", () => this.wake());
        // Android kann den Grafikspeicher zurückfordern: danach neu aufbauen
        cloudCanvas.addEventListener("webglcontextlost", e => { e.preventDefault(); this.gl = null; });
        cloudCanvas.addEventListener("webglcontextrestored", () => { this.#setup(); this.wake(); });
    }

    #setup() {
        const gl = this.cloudCanvas.getContext("webgl2", { antialias: false, depth: false, powerPreference: "low-power" });
        if (!gl) return;
        try {
            const program = createProgram(gl);
            gl.useProgram(program);
            gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
            gl.enableVertexAttribArray(0);
            gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
            gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, 256, 256, 0, gl.RED, gl.FLOAT, this.noise);
            for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
            this.at = Object.fromEntries(UNIFORMS.map(n => [n, gl.getUniformLocation(program, n)]));
            this.gl = gl;
        } catch (e) { this.gl = null; } // ohne Wolken weiter, der Himmel ist trotzdem grau
    }

    /** Neue Szene aus drawSky() übernehmen; sie wird sofort einmal gezeichnet */
    setScene(scene) {
        const before = this.scene;
        this.scene = scene;
        this.cloudCanvas.hidden = !scene.clouds;
        this.dropCanvas.hidden = !scene.falling;
        if (scene.clouds && !this.gl) this.#setup();
        if (!before || before.falling !== scene.falling || before.width !== scene.width || before.height !== scene.height) {
            this.#fillDrops();
        }
        if (scene.falling !== "storm") this.bolt = null;
        this.lastTime = 0; // Standbild immer ganz zeichnen, auch die Wolken
        this.#render(performance.now());
        this.wake();
    }

    /** Läuft nur, solange der Stil zu sehen ist und das Wetter sich bewegt */
    wake() {
        if (this.running || !this.#moving()) return;
        this.running = true;
        this.lastTime = 0;
        const frame = t => {
            if (!this.#moving()) { this.running = false; return; }
            this.#render(t);
            const pause = this.#isRaining() ? RAIN_FRAME_MS : SLOW_FRAME_MS;
            setTimeout(() => requestAnimationFrame(frame), Math.max(0, pause - 8));
        };
        requestAnimationFrame(frame);
    }

    #isRaining() { return this.scene.falling === "rain" || this.scene.falling === "storm"; }

    #moving() {
        return !!this.scene && !!(this.scene.clouds || this.scene.falling) && !this.calm.matches && this.isVisible();
    }

    #render(now) {
        const step = this.lastTime ? Math.min(.1, (now - this.lastTime) / 1000) : 0;
        this.lastTime = now;
        const flash = this.scene.falling === "storm" ? this.#lightning(now) : 0;
        // Wolken ziehen langsam: bei Regen reicht jedes zweite Bild, außer es blitzt
        this.skip = !this.skip && step > 0 && this.#isRaining() && !flash;
        if (this.scene.clouds && this.gl && !this.skip) this.#renderClouds(flash);
        if (this.scene.falling) this.#renderDrops(step, now / 1000, flash);
    }

    // ---- Wolken ----

    #renderClouds(flash) {
        const { gl, at, scene, cloudCanvas: canvas } = this, c = scene.clouds, view = scene.view;
        const w = Math.round(CLOUD_HEIGHT * Math.min(3, scene.width / scene.height)), h = CLOUD_HEIGHT;
        if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
        gl.viewport(0, 0, w, h);
        const rgb = v => v.map(x => x / 255);
        gl.uniform2f(at.size, w, h);
        gl.uniform3fv(at.forward, view.forward);
        gl.uniform3fv(at.right, view.right);
        gl.uniform3fv(at.up, view.up);
        gl.uniform3f(at.view, view.scale / view.u, view.cx / view.u, view.cy / view.u);
        gl.uniform3fv(at.sun, c.sun);
        gl.uniform3fv(at.light, rgb(c.light));
        gl.uniform3fv(at.dark, rgb(c.dark));
        gl.uniform3fv(at.glow, rgb(c.glow));
        gl.uniform1f(at.kind, c.kind);
        gl.uniform1f(at.from, c.from);
        gl.uniform1f(at.opacity, c.opacity);
        gl.uniform1f(at.sunGlow, c.sunGlow);
        gl.uniform1f(at.sunShine, c.sunShine);
        gl.uniform1f(at.time, Date.now() % 864e5 / 1000);
        gl.uniform1f(at.flash, flash * c.flash);
        gl.uniform1i(at.table, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // ---- Regen und Schnee ----

    /** Tropfen und Flocken mit near = Nähe (0 fern, 1 nah); nahe sind größer und schneller */
    #fillDrops() {
        const count = { rain: 260, storm: 320, snow: 300 }[this.scene.falling] || 0;
        const { width, height } = this.scene, snow = this.scene.falling === "snow";
        this.drops = Array.from({ length: count }, () => ({
            x: Math.random() * width * 1.1, y: Math.random() * height,
            near: snow ? Math.random() ** 2.2 : Math.random(), phase: Math.random() * 6.28,
        }));
    }

    #renderDrops(step, seconds, flash) {
        const { dropCanvas: canvas, scene } = this, { width, height, falling } = scene, u = height / 100;
        if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
        const ctx = canvas.getContext("2d");
        ctx.clearRect(0, 0, width, height);
        ctx.lineCap = "round";
        if (falling === "snow") {
            for (const d of this.drops) {
                const size = (.35 + d.near * 1.7) * u, fall = (7 + d.near * 17) * u;
                d.y += fall * step;
                d.x += (Math.sin(seconds * .7 + d.phase) * (1.5 + d.near * 3) - 2) * u * step;
                if (d.y > height + size) { d.y = -size; d.x = Math.random() * width * 1.1; }
                if (d.x < -size) d.x += width + 2 * size;
                ctx.globalAlpha = .9 - d.near * .45;
                ctx.drawImage(scene.flake, d.x - size, d.y - size, 2 * size, 2 * size);
            }
        } else {
            ctx.strokeStyle = scene.rainColor;
            for (const d of this.drops) {
                const length = (2.4 + d.near * 6.5) * u, fall = (85 + d.near * 130) * u * step;
                d.y += fall;
                d.x -= fall * .16;
                if (d.y > height) { d.y = -length - Math.random() * 20 * u; d.x = Math.random() * width * 1.16; }
                ctx.globalAlpha = .12 + d.near * .26;
                ctx.lineWidth = (.1 + d.near * .17) * u;
                ctx.beginPath();
                ctx.moveTo(d.x, d.y);
                ctx.lineTo(d.x - length * .16, d.y + length);
                ctx.stroke();
            }
        }
        if (this.bolt && flash > .02) this.#renderBolt(ctx, u, flash);
        ctx.globalAlpha = 1;
    }

    // ---- Blitze ----

    /** Alle 6 bis 16 Sekunden ein Blitz: kurz hell, einmal nachzuckend, dann sanft aus. Helligkeit 0 bis 1 */
    #lightning(now) {
        if (this.calm.matches) return 0;
        if (!this.nextBolt) this.nextBolt = now + 2000;
        if (now >= this.nextBolt) {
            this.bolt = { start: now, lines: this.#growBolt() };
            this.nextBolt = now + 6000 + Math.random() * 10000;
        }
        if (!this.bolt) return 0;
        const t = now - this.bolt.start;
        if (t > 1100) { this.bolt = null; return 0; }
        const pulse = (at, strength, fade) => t < at ? 0 : strength * Math.exp(-(t - at) / fade);
        return Math.min(1, pulse(0, .75, 110) + pulse(380, .9, 190));
    }

    #growBolt() {
        const lines = [], { width, height } = this.scene, u = height / 100;
        const grow = (x, y, steps, thick) => {
            const points = [[x, y]];
            for (let i = 0; i < steps; i++) {
                x += (Math.random() - .5) * 5 * u;
                y += (2 + Math.random() * 3) * u;
                points.push([x, y]);
                if (thick > .3 && Math.random() < .3) grow(x, y, 4, .14);
            }
            lines.push({ points, thick });
        };
        // Bis kurz über die Landschaft in der Bildmitte
        grow(width * (.35 + Math.random() * .3), 3 * u, 17, .42);
        return lines;
    }

    #renderBolt(ctx, u, flash) {
        ctx.save();
        ctx.lineJoin = "round";
        ctx.strokeStyle = "#f2efff";
        for (const [wide, alpha] of [[7, .1], [3.2, .22], [1, 1]]) for (const { points, thick } of this.bolt.lines) {
            ctx.globalAlpha = flash * alpha;
            ctx.lineWidth = thick * wide * u;
            ctx.beginPath();
            points.forEach(([x, y], i) => ctx[i ? "lineTo" : "moveTo"](x, y));
            ctx.stroke();
        }
        ctx.restore();
    }
}
