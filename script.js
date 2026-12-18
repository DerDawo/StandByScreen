import { WORLD_DOTS } from "./src/worldmap.js";

class App {
    constructor() {
        if (App._instance) {
            throw new Error("App can't be instantiated more than once.")
        }
        App._instance = this;
    }

    initialize() {
        // Farbe und Drehung sofort (ohne Übergang) setzen. Das Hochlaufen der Ziffern
        // startet erst in startRoll(), wenn Schriften und erster Frame bereit sind.
        document.documentElement.classList.add("no-anim");

        if (settings.randomColorChangeEnabled) {
            app.applyRandomColorPalette();
        } else {
            app.applyCurrentColorPalette();
        }
        if (settings.randomRotationChangeEnabled) {
            nunito_clock.applyRandomRotation()
        }

        void document.documentElement.offsetWidth; // Stil ohne Übergang übernehmen
        document.documentElement.classList.remove("no-anim");

        timeInterval.start();

        if (settings.randomColorChangeEnabled) {
            colorInterval.start()
        }

        if (settings.randomRotationChangeEnabled) {
            rotationInterval.start()
        }

        timeout_overlay.setDuration(settings.timeoutDuration);
        timeout_overlay.setEnabled(settings.timeoutDarkenEnabled);

        close_button.showOnOpen();
        this.startRoll();
    }

    /**
     * Startet das Hochlaufen der Ziffern von 0 auf die aktuelle Uhrzeit erst, wenn alles
     * bereit ist: Schriften geladen, Ebenen gezeichnet, zwei Frames ohne Arbeit vergangen.
     * Ab dann bewegt die GPU nur noch fertige Ebenen (transform), ohne Neuzeichnen,
     * und hält so die Bildrate des Displays (60/90/120 Hz).
     */
    startRoll() {
        const fontsReady = document.fonts
            ? Promise.all(["Nunito", "NunitoCal"]
                .map(f => document.fonts.load(`900 100px "${f}"`, "0123456789:").catch(() => null)))
            : Promise.resolve();
        // nie ewig warten (z. B. wenn eine Schrift fehlt)
        const timeout = new Promise(resolve => setTimeout(resolve, 1500));

        // Andere Uhr-Stile sind beim Start nicht zu sehen: nicht mitzeichnen
        font_slider.setOffstage(true);

        Promise.race([fontsReady, timeout]).then(() => {
            requestAnimationFrame(() => requestAnimationFrame(() => {
                nunito_clock.updateTime();
                analog_clock.roll();
                calendar_clock.roll();
                world_clock.roll();
                setTimeout(() => font_slider.setOffstage(false), 1100);
            }));
        });
    }

    applyCurrentColorPalette() {
        const clocks = [nunito_clock, analog_clock, calendar_clock, world_clock];
        if (settings.activeColorPalettes[settings.colorPaletteId] !== 1) {
            // aktuelle Palette wurde abgewählt -> eine aktive wählen (oder weiß)
            this.applyRandomColorPalette();
            return;
        }
        clocks.forEach(c => c.applyColorPalette());
    }

    applyRandomColorPalette() {
        // ensures that the selected is always an active on
        let active_color_palette_indexes = settings.activeColorPalettes.map((num, index) => num === 1 ? index : -1).filter(index => index !== -1);

        let id = getRandomItem(active_color_palette_indexes)

        // ensures that the selected palette is not the same as the previous one, 
        // when there is more then one active color
        if ((settings.colorPaletteId) && (settings.activeColorPalettes.filter((num) => num === 1).length > 1)) {
            while ((id === settings.colorPaletteId)) {
                id = getRandomItem(active_color_palette_indexes);
            }
        }

        if (id === undefined) {
            nunito_clock.applyNoPalette();
            analog_clock.applyNoPalette();
            calendar_clock.applyNoPalette();
            world_clock.applyNoPalette();
            return
        }

        settings.setColorPaletteId(id);
        nunito_clock.applyColorPalette();
        analog_clock.applyColorPalette();
        calendar_clock.applyColorPalette();
        world_clock.applyColorPalette();
    }

}

class Settings {
    #randomColorChangeEnabled = true;
    #randomRotationChangeEnabled = true;
    #timeoutDarkenEnabled = true;
    #colorIntervalTime = 60000; // 1 minute
    #rotationIntervalTime = 60000; // 1 minute
    #timeoutDuration = 900000; // 15 minutes
    #colorPalettes = [
        ["#cc5803dd", "#e2711ddd", "#ff9505dd", "#ffb627dd", "#ffc971dd"], //orange
        ["#ffd6ffdd", "#e7c6ffdd", "#c8b6ffdd", "#b8c0ffdd", "#bbd0ffdd"], //purple
        ["#f08080dd", "#f4978edd", "#f8ad9ddd", "#fbc4abdd", "#ffdab9dd"], //coral
        ["#d8f3dcdd", "#b7e4c7dd", "#95d5b2dd", "#74c69ddd", "#52b788dd"], //green
        ["#d7e3fcdd", "#ccdbfddd", "#c1d3fedd", "#b6ccfedd", "#abc4ffdd"], //blue
        ["#ff0a54dd", "#ff477edd", "#ff5c8add", "#ff7096dd", "#ff85a1dd"], //pink
        ["#ffee70dd", "#ffec5cdd", "#ffe747dd", "#ffe433dd", "#ffdd1fdd"] //yellow
    ]
    #storageKey = "standbyscreen-settings";
    #colorPaletteId = 0; // default palette id
    #noPalette = "#ffffffdd";
    #fonts = ["Nunito", "Analog", "Kalender", "Weltkarte"]; // Kalender hat den Platz von Six Caps, Weltkarte den von Badeen

    constructor() {

        if (Settings._instance) {
            throw new Error("Settings can't be instantiated more than once.")
        }
        Settings._instance = this;

        this.randomColorChangeEnabled = this.#randomColorChangeEnabled;
        this.randomRotationChangeEnabled = this.#randomRotationChangeEnabled;
        this.timeoutDarkenEnabled = this.#timeoutDarkenEnabled;
        this.colorIntervalTime = this.#colorIntervalTime; // 1 minute
        this.rotationIntervalTime = this.#rotationIntervalTime; // 1 minute
        this.timeoutDuration = this.#timeoutDuration; // 15 minutes
        this.colorPalettes = this.#colorPalettes; // predefined color palettes
        this.activeColorPalettes = this.#defaultActivePalettes(); // all palettes active
        this.colorPaletteId = this.#colorPaletteId; // default palette id
        this.noPalette = this.#noPalette;
        this.fonts = this.#fonts; // predefined fonts
        this.fontIndex = 0;
        this.activeFonts = this.fonts.map(() => 1); // alle Uhr-Stile im Wischen
        this.load();
    }

    #defaultActivePalettes() {
        return this.#colorPalettes.map(() => 1);
    }

    toJSON() {
        return {
            randomColorChangeEnabled: this.randomColorChangeEnabled,
            randomRotationChangeEnabled: this.randomRotationChangeEnabled,
            timeoutDarkenEnabled: this.timeoutDarkenEnabled,
            colorIntervalTime: this.colorIntervalTime,
            rotationIntervalTime: this.rotationIntervalTime,
            timeoutDuration: this.timeoutDuration,
            activeColorPalettes: this.activeColorPalettes,
            colorPaletteId: this.colorPaletteId,
            fontIndex: this.fontIndex,
            activeFonts: this.activeFonts,
        };
    }

    // Einstellungen dauerhaft speichern (überleben Neustart der App/Seite).
    // In der App liegen sie nativ (dort werden sie auch bearbeitet), localStorage bleibt
    // als Rückfall für den Browser und für alte App-Versionen.
    save() {
        const json = JSON.stringify(this.toJSON());
        try { localStorage.setItem(this.#storageKey, json); } catch (e) { /* Speicher nicht verfügbar */ }
        if (nativeBridge) {
            try { nativeBridge.saveSettings(json); } catch (e) { /* Brücke nicht verfügbar */ }
        }
    }

    // Reihenfolge: Standardwerte <- localStorage (alter Stand) <- native Einstellungen.
    // So werden die bisherigen Werte beim ersten Start mit nativen Einstellungen übernommen.
    load() {
        this.#apply(this.#read(() => localStorage.getItem(this.#storageKey)));
        if (nativeBridge) {
            this.#apply(this.#read(() => nativeBridge.getSettings()));
            this.save(); // zusammengeführten Stand an die App zurückgeben
        }
    }

    #read(getter) {
        try {
            const data = JSON.parse(getter() || "null");
            return data && typeof data === "object" ? data : null;
        } catch (e) { return null; }
    }

    #apply(data) {
        if (!data) return;
        const bool = (v, d) => typeof v === "boolean" ? v : d;
        const num = (v, d) => Number.isFinite(v) && v > 0 ? v : d;
        this.randomColorChangeEnabled = bool(data.randomColorChangeEnabled, this.randomColorChangeEnabled);
        this.randomRotationChangeEnabled = bool(data.randomRotationChangeEnabled, this.randomRotationChangeEnabled);
        this.timeoutDarkenEnabled = bool(data.timeoutDarkenEnabled, this.timeoutDarkenEnabled);
        this.colorIntervalTime = num(data.colorIntervalTime, this.colorIntervalTime);
        this.rotationIntervalTime = num(data.rotationIntervalTime, this.rotationIntervalTime);
        this.timeoutDuration = num(data.timeoutDuration, this.timeoutDuration);
        if (Array.isArray(data.activeColorPalettes) && data.activeColorPalettes.length === this.colorPalettes.length) {
            this.activeColorPalettes = data.activeColorPalettes.map(v => v === 1 ? 1 : 0);
        }
        if (Number.isInteger(data.colorPaletteId) && data.colorPaletteId >= 0 && data.colorPaletteId < this.colorPalettes.length) {
            this.colorPaletteId = data.colorPaletteId;
        }
        if (Number.isInteger(data.fontIndex) && data.fontIndex >= 0 && data.fontIndex < this.fonts.length) {
            this.fontIndex = data.fontIndex;
        }
        if (Array.isArray(data.activeFonts) && data.activeFonts.length === this.fonts.length
            && data.activeFonts.some(v => v === 1)) {
            this.activeFonts = data.activeFonts.map(v => v === 1 ? 1 : 0);
        }
    }

    setRandomColorChangeEnabled(value) {
        this.randomColorChangeEnabled = value;
        this.save();
    }

    setRandomRotationChangeEnabled(value) {
        this.randomRotationChangeEnabled = value;
        this.save();
    }

    setTimeoutDarkenEnabled(value) {
        this.timeoutDarkenEnabled = value;
        this.save();
    }

    setColorIntervalTime(value) {
        this.colorIntervalTime = value;
        this.save();
    }

    setRotationIntervalTime(value) {
        this.rotationIntervalTime = value;
        this.save();
    }

    setTimeoutDuration(value) {
        this.timeoutDuration = value;
        this.save();
    }

    setActiveColorPalettes(value) {
        if (Array.isArray(value) && value.length === 7) {
            this.activeColorPalettes = value;
            this.save();
        } else {
            console.error("Invalid color palettes array");
        }
    }

    setColorPaletteId(value) {
        this.colorPaletteId = value;
        this.save();
    }

    log() {
        console.log("Settings:");
        console.log("Random Color Change Enabled:", this.randomColorChangeEnabled);
        console.log("Random Rotation Change Enabled:", this.randomRotationChangeEnabled);
        console.log("Timeout Darken Enabled:", this.timeoutDarkenEnabled);
        console.log("Color Interval Time:", this.colorIntervalTime);
        console.log("Rotation Interval Time:", this.rotationIntervalTime);
        console.log("Timeout Duration:", this.timeoutDuration);
        console.log("Active Color Palettes:", this.activeColorPalettes);
        console.log("Color Palette ID:", this.colorPaletteId);
    }
}

class TimeoutOverlay {
    constructor() {
        this.element = $id("timeout-overlay");
        this.timeout = null;
        this.isVisible = false;
        this.timeoutDuration = 5000; // default duration
        this.enabled = true;

        this.element.addEventListener('click', () => {
            if (!this.isVisible) return;
            this.hide();
        })
    }

    setEnabled(enabled) {
        this.enabled = enabled;
        if (!this.enabled) {
            this.hide();
        } else {
            this.show();
        }
    }

    setDuration(duration) {
        this.timeoutDuration = duration;
        // laufenden Countdown mit der neuen Dauer neu starten
        if (this.enabled && !this.isVisible) {
            clearTimeout(this.timeout);
            this.show();
        }
    }

    show() {
        if (this.isVisible || !this.enabled) return;
        clearTimeout(this.timeout);

        this.timeout = setTimeout(() => {
            this.element.classList.remove("hidden");
            this.element.classList.add("hide");
            setTimeout(() => {
                this.element.classList.remove("hide");
            }
                , 10);
            this.isVisible = true;

        }, this.timeoutDuration);
    }

    hide() {
        clearTimeout(this.timeout);

        this.element.classList.add("hide");

        setTimeout(
            () => { this.element.classList.add("hidden"); },
            500
        );

        this.isVisible = false;

        this.show();
    }

    reset() {
        this.hide();
    }

}

class FontSlider {
    constructor() {
        this.slider = document.getElementsByClassName("slider")[0];
        this.slidesContainer = document.getElementsByClassName("slides")[0];
        // Nur die in der App gewählten Uhr-Stile sind per Wischen erreichbar.
        // Abgewählte Slides bleiben im DOM (die Uhren brauchen sie), werden aber ausgeblendet.
        const allSlides = Array.from(this.slidesContainer.children);
        this.fontIds = allSlides.map((_, i) => i).filter(i => settings.activeFonts[i] === 1);
        if (this.fontIds.length === 0) this.fontIds = allSlides.map((_, i) => i);
        allSlides.forEach((slide, i) => { if (!this.fontIds.includes(i)) slide.style.display = "none"; });
        this.slides = this.fontIds.map(i => allSlides[i]);
        this.totalSlides = this.slides.length;

        this.currentIndex = 0;
        this.startX = 0;
        this.currentTranslate = 0;
        this.prevTranslate = 0;
        this.isDragging = false;
        this.animationID = 0;

        // Bind Events
        this.slidesContainer.addEventListener('touchstart', this.touchStart.bind(this), { passive: true });
        this.slidesContainer.addEventListener('touchmove', this.touchMove.bind(this), { passive: true });
        this.slidesContainer.addEventListener('touchend', this.touchEnd.bind(this));

        this.slidesContainer.addEventListener('mousedown', this.touchStart.bind(this));
        this.slidesContainer.addEventListener('mousemove', this.touchMove.bind(this));
        this.slidesContainer.addEventListener('mouseup', this.touchEnd.bind(this));
        this.slidesContainer.addEventListener('mouseleave', () => { if (this.isDragging) this.touchEnd(); });

        // Handle resize
        window.addEventListener('resize', this.setSlidePositionByIndex.bind(this));

    }

    // Core translate logic
    setSliderPosition() {
        this.slidesContainer.style.transform = `translateX(${this.currentTranslate}px)`;
    }

    animation() {
        this.setSliderPosition();
        if (this.isDragging) requestAnimationFrame(this.animation.bind(this));
    }

    getPositionX(e) {
        return e.type.includes('mouse') ? e.pageX : e.touches[0].clientX;
    }

    // Dragging handlers
    touchStart(e) {
        this.isDragging = true;
        this.startX = this.getPositionX(e);
        this.animationID = requestAnimationFrame(this.animation.bind(this));
        this.slidesContainer.style.transition = 'none';
        this.setOffstage(false);
        analog_clock.wake();
    }

    /** Nicht sichtbare Uhr-Stile während des ersten Hochlaufens nicht zeichnen. */
    setOffstage(on) {
        this.slides.forEach((slide, i) => slide.classList.toggle("offstage", on && i !== this.currentIndex));
    }

    touchMove(e) {
        if (!this.isDragging) return;
        const dx = this.getPositionX(e) - this.startX;
        this.currentTranslate = this.prevTranslate + dx;
    }

    touchEnd() {
        cancelAnimationFrame(this.animationID);
        this.isDragging = false;

        const movedBy = this.currentTranslate - this.prevTranslate;

        if (movedBy < -50 && this.currentIndex < this.totalSlides - 1) {
            this.currentIndex++;
            font_snackbar.show(settings.fonts[this.fontIds[this.currentIndex]])
        }
        else if (movedBy > 50 && this.currentIndex > 0){
            this.currentIndex--;
            font_snackbar.show(settings.fonts[this.fontIds[this.currentIndex]])
        } 

        settings.fontIndex = this.fontIds[this.currentIndex];
        settings.save();
        this.setSlidePositionByIndex()
    }

    /** index = Uhr-Stil insgesamt; ist er abgewählt, startet der erste gewählte. */
    restore(index) {
        this.currentIndex = Math.max(0, this.fontIds.indexOf(index));
        this.slidesContainer.style.transition = 'none';
        this.currentTranslate = -this.currentIndex * this.slider.offsetWidth;
        this.prevTranslate = this.currentTranslate;
        this.setSliderPosition();
    }

    setSlidePositionByIndex() {
        this.currentTranslate = -this.currentIndex * this.slider.offsetWidth;
        this.prevTranslate = this.currentTranslate;
        this.slidesContainer.style.transition = 'transform 0.3s ease';
        this.setSliderPosition();
        analog_clock.wake();
    }
}

class FontSnackBar {
    constructor() {
        this.container = $id('snackbar-container');
        this.currentSnackbar = null;
        this.fadeTimeout = null;
        this.removeTimeout = null;
    }

    show(message, duration = 3000) {

        // If one exists, fade it out first
        if (this.currentSnackbar) {
            clearTimeout(this.fadeTimeout);
            clearTimeout(this.removeTimeout);

            this.currentSnackbar.classList.remove('show'); // starts fade out

            // After fade-out transition, remove it and show new one
            this.fadeTimeout = setTimeout(() => {
                this.container.removeChild(this.currentSnackbar);
                this.currentSnackbar = null;
                this.#createAndShow(message, duration);
            }, 300); // must match CSS transition duration
        } else {
            this.#createAndShow(message, duration);
        }
    }

    #createAndShow(message, duration) {
        const snackbar = document.createElement('div');
        snackbar.className = 'snackbar';
        snackbar.textContent = message;

        this.container.appendChild(snackbar);

        // Force reflow to ensure the transition starts
        void snackbar.offsetWidth;
        snackbar.classList.add('show');

        this.currentSnackbar = snackbar;
        console.log()
        // Auto-dismiss after `duration`
        this.removeTimeout = setTimeout(() => {
            snackbar.classList.remove('show');
            // Remove from DOM after fade-out
            this.fadeTimeout = setTimeout(() => {
                if (snackbar.parentNode) snackbar.parentNode.removeChild(snackbar);
                this.currentSnackbar = null;
            }, 300);
        }, duration);
    }

}

class Clock {
    constructor(element) {
        this.element = element;
        this.hourTens = this.element.getElementsByClassName("time")[0];
        this.hourOnes = this.element.getElementsByClassName("time")[1];
        this.dots = this.element.getElementsByClassName("time")[2];
        this.minutesTens = this.element.getElementsByClassName("time")[3];
        this.minutesOnes = this.element.getElementsByClassName("time")[4];

        this.element.addEventListener("click", this.clockClicked.bind(this));
    }

    updateTime() {
        const now = new Date();
        const hours = String(now.getHours());
        const minutes = String(now.getMinutes());

        if (minutes.length == 1) {
            document.documentElement.style.setProperty("--playful-minute-tens-translation", 0);
            document.documentElement.style.setProperty("--playful-minute-ones-translation", `-${100 * Number(minutes[0])}dvh`);
        }

        if (minutes.length == 2) {
            document.documentElement.style.setProperty("--playful-minute-tens-translation", `-${100 * Number(minutes[0])}dvh`);
            document.documentElement.style.setProperty("--playful-minute-ones-translation", `-${100 * Number(minutes[1])}dvh`);
        }

        if (hours.length == 1) {
            document.documentElement.style.setProperty("--playful-hour-tens-translation", 0);
            document.documentElement.style.setProperty("--playful-hour-ones-translation", `-${100 * Number(hours[0])}dvh`);
        }

        if (hours.length == 2) {
            document.documentElement.style.setProperty("--playful-hour-tens-translation", `-${100 * Number(hours[0])}dvh`);
            document.documentElement.style.setProperty("--playful-hour-ones-translation", `-${100 * Number(hours[1])}dvh`);
        }
    }

    clockClicked() {
        if (settings.randomColorChangeEnabled) {
            app.applyRandomColorPalette();
        }
        if (settings.randomRotationChangeEnabled) {
            nunito_clock.applyRandomRotation();
        }
        close_button.show();
    }

    cycleThroughColorPalettes() {
        let active_color_palette_indexes = settings.activeColorPalettes.map((num, index) => num === 1 ? index : -1).filter(index => index !== -1);

        if (active_color_palette_indexes.length === 0) {
            this.applyNoPalette();
            return;
        }

        settings.colorPaletteId = (settings.colorPaletteId + 1) % active_color_palette_indexes.length;
        if (settings.colorPaletteId === 0) {
            settings.colorPaletteId = active_color_palette_indexes[0];
        }
        this.applyColorPalette();
    }

    applyColorPalette() {
        let palette = settings.colorPalettes[settings.colorPaletteId];
        this.hourTens.style.color = palette[0]
        this.hourOnes.style.color = palette[1]
        this.dots.style.color = palette[2]
        this.minutesTens.style.color = palette[3]
        this.minutesOnes.style.color = palette[4]
    }

    applyNoPalette() {
        this.hourTens.style.color = settings.noPalette
        this.hourOnes.style.color = settings.noPalette
        this.dots.style.color = settings.noPalette
        this.minutesTens.style.color = settings.noPalette
        this.minutesOnes.style.color = settings.noPalette
    }
}

/**
 * Analoge Uhr über den ganzen Bildschirm (#24, Entwurf „C5“).
 * Zifferblatt = abgerundetes Rechteck (Superellipse), winkeltreu: 12 oben an der langen Seite,
 * 3 und 9 an den kurzen Seiten. Die Striche alle 5 Minuten laufen vom Bildschirmrand weit nach
 * innen, die Minutenstriche starten ebenfalls am Rand. Keine Ziffern.
 * Minuten- und Sekundenzeiger passen ihre Länge der Richtung an, der Stundenzeiger ist fest.
 */
class AnalogClock {
    // Maße in Teilen der Bildschirmhöhe (Entwurf: Höhe 900)
    static #MAJOR_IN = 120 / 900;   // Strich alle 5 Minuten endet so weit innen
    static #MINOR_IN = 44 / 900;    // Minutenstrich endet so weit innen
    static #ROLL_MS = 1000;         // Hochlaufen beim Öffnen, wie die Ziffern der Digitaluhren

    constructor() {
        this.element = $id("analog");
        this.face = this.element.querySelector(".analog-face");
        this.hour = this.element.querySelector(".hour");
        this.minute = this.element.querySelector(".minute");
        this.second = this.element.querySelector(".second");
        this.parts = h => [h, h.querySelector(".body"), h.querySelector(".tip")];
        this.running = false;
        this.rollStart = null;
        this.secondSeg = -1;
        this.started = false; // bis zum Hochlaufen stehen die Zeiger auf 12
        this.size = null;

        this.element.addEventListener("click", this.clockClicked.bind(this));
        window.addEventListener("resize", () => { this.build(); this.wake(); });
        document.addEventListener("visibilitychange", () => this.wake());
        this.build();
    }

    /** Abstand von der Mitte bis zur Superellipse (n = 4), die um `inset` Pixel vom Rand eingerückt ist */
    #reach(dx, dy, inset) {
        const a = this.size.w / 2 - inset, b = this.size.h / 2 - inset;
        return 1 / Math.pow((Math.abs(dx) / a) ** 4 + (Math.abs(dy) / b) ** 4, 1 / 4);
    }

    /** Abstand von der Mitte bis knapp hinter den Bildschirmrand (Striche sollen ganz bis zum Rand gehen) */
    #edge(dx, dy) {
        const a = this.size.w / 2 + 30, b = this.size.h / 2 + 30;
        return Math.min(Math.abs(dx) > 1e-9 ? a / Math.abs(dx) : Infinity, Math.abs(dy) > 1e-9 ? b / Math.abs(dy) : Infinity);
    }

    /** Striche passend zur aktuellen Bildschirmgröße zeichnen (einmal, und bei Drehen des Geräts) */
    build() {
        const w = this.element.clientWidth || window.innerWidth;
        const h = this.element.clientHeight || window.innerHeight;
        if (!w || !h || (this.size && this.size.w === w && this.size.h === h)) return;
        this.size = { w, h };
        const u = h / 900, cx = w / 2, cy = h / 2;
        this.u = u;

        let lines = "";
        for (let i = 0; i < 60; i++) {
            const a = i / 60 * 2 * Math.PI, dx = Math.sin(a), dy = -Math.cos(a);
            const major = i % 5 === 0;
            const r1 = this.#edge(dx, dy);
            const r2 = this.#reach(dx, dy, (major ? AnalogClock.#MAJOR_IN : AnalogClock.#MINOR_IN) * h);
            lines += `<line class="${major ? "major" : "minor"} seg${Math.floor(i / 12)}" x1="${(cx + dx * r1).toFixed(1)}" y1="${(cy + dy * r1).toFixed(1)}" x2="${(cx + dx * r2).toFixed(1)}" y2="${(cy + dy * r2).toFixed(1)}" stroke-width="${((major ? 9 : 3.5) * u).toFixed(2)}"/>`;
        }
        this.face.setAttribute("viewBox", `0 0 ${w} ${h}`);
        this.face.innerHTML = lines;

        this.hour.style.setProperty("--w", `${26 * u}px`);
        this.minute.style.setProperty("--w", `${20 * u}px`);
        this.second.style.setProperty("--w", `${6 * u}px`);
        this.element.querySelector(".minute-pin").style.setProperty("--r2", `${40 * u}px`);
        this.element.querySelector(".second-pin").style.setProperty("--r2", `${22 * u}px`);
        this.draw(this.#rolled(performance.now()));
    }

    /** Uhrzeit als Anteile einer Umdrehung: [Stunde, Minute, Sekunde] */
    #now() {
        const d = new Date();
        const s = d.getSeconds() + d.getMilliseconds() / 1000;
        const m = d.getMinutes() + s / 60;
        const hr = d.getHours() % 12 + m / 60;
        return [hr / 12, m / 60, s / 60];
    }

    #rolled(t) {
        if (!this.started) return [0, 0, 0];
        const now = this.#now();
        if (this.rollStart === null) return now;
        const p = Math.min(1, (t - this.rollStart) / AnalogClock.#ROLL_MS);
        if (p >= 1) { this.rollStart = null; return now; }
        const e = 1 - (1 - p) ** 3;
        return now.map(v => v * e);
    }

    #setHand(hand, turn, length, tail = 0) {
        const [root, body, tip] = this.parts(hand);
        root.style.transform = `rotate(${(turn * 360).toFixed(3)}deg)`;
        body.style.transform = `translateY(${tail.toFixed(2)}px) scaleY(${((length + tail) / 100).toFixed(4)})`;
        tip.style.transform = `translateY(${(-length).toFixed(2)}px)`;
    }

    draw([h, m, s]) {
        if (!this.size) return;
        const u = this.u, H = this.size.h;
        const dir = t => [Math.sin(t * 2 * Math.PI), -Math.cos(t * 2 * Math.PI)];
        this.#setHand(this.hour, h, 215 * u);
        const [mx, my] = dir(m);
        this.#setHand(this.minute, m, 0.76 * this.#reach(mx, my, AnalogClock.#MAJOR_IN * H));
        // Sekundenzeiger in der Farbe des Abschnitts, über dem er gerade steht
        const seg = Math.min(4, Math.floor(s * 5));
        if (seg !== this.secondSeg) {
            this.secondSeg = seg;
            this.second.parentElement.style.setProperty("--second", `var(--p${seg})`);
        }
        const [sx, sy] = dir(s);
        const ls = this.#reach(sx, sy, AnalogClock.#MAJOR_IN * H + 16 * u); // etwas Abstand zu den Strichen
        this.#setHand(this.second, s, ls, ls * 0.08);
    }

    /** Läuft nur, solange die analoge Uhr zu sehen ist (spart Akku bei den anderen Uhren). */
    isVisible() {
        if (document.hidden) return false;
        if (font_slider.isDragging) return true;
        return font_slider.fontIds[font_slider.currentIndex] === ANALOG_INDEX;
    }

    wake() {
        if (this.running || !this.isVisible()) return;
        this.running = true;
        const frame = t => {
            if (!this.isVisible()) { this.running = false; return; }
            this.draw(this.#rolled(t));
            requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
    }

    /** Beim Öffnen: Zeiger gleiten von 12 Uhr auf die aktuelle Zeit */
    roll() {
        this.started = true;
        this.rollStart = performance.now();
        this.draw([0, 0, 0]);
        this.wake();
    }

    updateTime() { /* läuft selbst per requestAnimationFrame */ }

    /**
     * Farben wie Entwurf 2 „Farbiger Strahlenkranz“: Die Striche laufen im Uhrzeigersinn durch
     * die fünf Farben der Palette (je 12 Minuten eine Farbe), Stunden- und Minutenzeiger bleiben
     * weiß, der Sekundenzeiger nimmt die Farbe des Abschnitts an, über dem er gerade steht.
     */
    applyColorPalette() {
        this.#color(settings.colorPalettes[settings.colorPaletteId]);
    }

    applyNoPalette() {
        this.#color(null);
    }

    #color(palette) {
        for (let i = 0; i < 5; i++) {
            if (palette) this.element.style.setProperty(`--p${i}`, palette[i]);
            else this.element.style.removeProperty(`--p${i}`);
        }
        this.element.classList.toggle("no-palette", !palette);
    }

    clockClicked() {
        if (settings.randomColorChangeEnabled) {
            app.applyRandomColorPalette();
        }
        close_button.show();
    }
}

/**
 * Kalender mit Uhr (#23, Entwurf „2a“), hat den Platz von Six Caps übernommen.
 * Links große Digitaluhr (Ziffern rollen wie bei Nunito nur per transform), darüber Wetter
 * und Akku, darunter das Datum ausgeschrieben. Rechts der Monat, Woche ab Montag, heute als
 * Kreis in der Akzentfarbe. Wetter: Open-Meteo (ohne Konto) mit dem ungefähren Standort aus
 * der App; ohne Standort-Berechtigung bleibt das Wetter einfach weg.
 */
class CalendarClock {
    static #WEEKDAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
    static #DAY_NAMES = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
    static #MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
    static #WEATHER_KEY = "standbyscreen-weather";
    static #WEATHER_MAX_AGE = 30 * 60 * 1000; // alle 30 Minuten neu
    static #ICONS = {
        sun: '<circle cx="12" cy="12" r="4.5" fill="currentColor"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></g>',
        moon: '<path fill="currentColor" d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>',
        partly: '<circle cx="8.5" cy="8.5" r="3.6" fill="currentColor"/><g stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M8.5 1.8v1.4M1.8 8.5h1.4M3.8 3.8l1 1M13.2 3.8l-1 1"/></g><path fill="currentColor" d="M8.5 20a4.3 4.3 0 0 1-.4-8.6 5.6 5.6 0 0 1 10.6 1.4A3.7 3.7 0 0 1 18 20z"/>',
        cloud: '<path fill="currentColor" d="M7 19a5 5 0 0 1-.6-10A6.5 6.5 0 0 1 19 10.5a4.3 4.3 0 0 1-.8 8.5z"/>',
        fog: '<path fill="currentColor" d="M7 13a4.5 4.5 0 0 1-.5-9A6 6 0 0 1 18.2 5.4 3.9 3.9 0 0 1 17.6 13z"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 16.5h16M6 20h12"/></g>',
        rain: '<path fill="currentColor" d="M7 15a4.5 4.5 0 0 1-.5-9A6 6 0 0 1 18.2 7.4 3.9 3.9 0 0 1 17.6 15z"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 18l-1 3M12.5 18l-1 3M17 18l-1 3"/></g>',
        snow: '<path fill="currentColor" d="M7 14a4.5 4.5 0 0 1-.5-9A6 6 0 0 1 18.2 6.4 3.9 3.9 0 0 1 17.6 14z"/><g fill="currentColor"><circle cx="8" cy="18" r="1.4"/><circle cx="12.5" cy="20" r="1.4"/><circle cx="17" cy="18" r="1.4"/></g>',
        storm: '<path fill="currentColor" d="M7 14a4.5 4.5 0 0 1-.5-9A6 6 0 0 1 18.2 6.4 3.9 3.9 0 0 1 17.6 14z"/><path fill="currentColor" d="M12.5 14 9 19h2.6l-1.1 4 4.5-6h-2.6l1.3-3z"/>',
    };

    constructor() {
        this.element = $id("calendar");
        this.clock = this.element.querySelector(".cal-clock");
        this.date = this.element.querySelector(".cal-date");
        this.month = this.element.querySelector(".cal-month");
        this.year = this.element.querySelector(".cal-year");
        this.grid = this.element.querySelector(".cal-grid");
        this.weather = this.element.querySelector(".cal-weather");
        this.battery = this.element.querySelector(".cal-battery");
        this.started = false; // bis zum Hochlaufen stehen die Ziffern auf 0
        this.dayKey = "";
        this.weatherLoading = false;

        const roll = k => `<span class="dg" style="color:var(--c${k})"><b>${[...Array(10).keys()].map(i => `<i>${i}</i>`).join("")}</b></span>`;
        this.clock.innerHTML = `${roll(0)}${roll(1)}<span class="colon">:</span>${roll(3)}${roll(4)}`;
        this.rolls = Array.from(this.clock.querySelectorAll(".dg b"));

        this.element.addEventListener("click", this.clockClicked.bind(this));
        document.addEventListener("visibilitychange", () => { if (!document.hidden) this.updateTime(); });
        this.updateDay(new Date());
        this.updateBattery();
    }

    /** Beim Öffnen: Ziffern laufen von 0 hoch, Kalender und Datum blenden ein */
    roll() {
        this.started = true;
        this.element.classList.add("shown");
        this.updateTime();
    }

    updateTime() {
        const now = new Date();
        if (now.toDateString() !== this.dayKey) this.updateDay(now);
        if (this.started) {
            const hm = String(now.getHours()).padStart(2, "0") + String(now.getMinutes()).padStart(2, "0");
            this.rolls.forEach((r, i) => { r.style.transform = `translateY(-${hm[i]}em)`; });
        }
        this.updateBattery();
        this.updateWeather();
    }

    /** Datum und Monatsraster, auch um Mitternacht (neuer Tag bzw. Monat) */
    updateDay(d) {
        this.dayKey = d.toDateString();
        const C = CalendarClock;
        this.date.textContent = `${C.#DAY_NAMES[d.getDay()]}, ${d.getDate()}. ${C.#MONTHS[d.getMonth()]}`;
        this.month.textContent = C.#MONTHS[d.getMonth()];
        this.year.textContent = d.getFullYear();

        const y = d.getFullYear(), m = d.getMonth();
        const offset = (new Date(y, m, 1).getDay() + 6) % 7; // Woche beginnt am Montag
        const days = new Date(y, m + 1, 0).getDate();
        const prevDays = new Date(y, m, 0).getDate();
        const rows = Math.ceil((offset + days) / 7);
        let html = C.#WEEKDAYS.map((w, i) => `<div class="wd${i > 4 ? " we" : ""}">${w}</div>`).join("");
        for (let i = 0; i < rows * 7; i++) {
            const n = i - offset + 1, weekend = i % 7 > 4;
            let cls, label;
            if (n < 1) { cls = "out"; label = prevDays + n; }
            else if (n > days) { cls = "out"; label = n - days; }
            else { cls = n === d.getDate() ? "today" : weekend ? "we" : ""; label = n; }
            html += `<div class="day ${cls}"><span>${label}</span></div>`;
        }
        this.grid.innerHTML = html;
    }

    // ---- Akku: in der App von Android, im Browser über die Battery-API (falls vorhanden) ----

    updateBattery() {
        let info = null;
        if (nativeBridge && typeof nativeBridge.getBattery === "function") {
            try { info = JSON.parse(nativeBridge.getBattery() || "null"); } catch (e) { /* ältere App */ }
            this.#showBattery(info);
        } else if (navigator.getBattery) {
            navigator.getBattery()
                .then(b => this.#showBattery({ level: Math.round(b.level * 100), charging: b.charging }))
                .catch(() => this.#showBattery(null));
        } else {
            this.#showBattery(null);
        }
    }

    #showBattery(info) {
        const ok = info && Number.isFinite(info.level);
        this.battery.hidden = !ok;
        if (!ok) return;
        const level = Math.max(0, Math.min(100, Math.round(info.level)));
        this.battery.style.setProperty("--level", level / 100);
        this.battery.classList.toggle("charging", !!info.charging);
        this.battery.classList.toggle("low", level < 20 && !info.charging);
        this.battery.querySelector(".level").textContent = `${level} %`;
    }

    // ---- Wetter: Open-Meteo, Standort kommt aus der App ----

    /** Nur laden, wenn der Kalender überhaupt unter den gewählten Uhr-Stilen ist */
    #weatherWanted() {
        return font_slider.fontIds.includes(CALENDAR_INDEX);
    }

    #location() {
        if (!nativeBridge || typeof nativeBridge.getLocation !== "function") return null;
        try {
            const [lat, lon] = String(nativeBridge.getLocation() || "").split(",").map(Number);
            return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
        } catch (e) { return null; }
    }

    #readCache() {
        try { return JSON.parse(localStorage.getItem(CalendarClock.#WEATHER_KEY) || "null"); } catch (e) { return null; }
    }

    /** Gespeichertes Wetter zeigen, solange es nicht zu alt ist; sonst lieber gar keins */
    #showCachedWeather(maxAge) {
        const c = this.#readCache();
        if (c && Date.now() - c.time < maxAge) this.#showWeather(c);
        else this.weather.hidden = true;
    }

    updateWeather() {
        if (this.weatherLoading || !this.#weatherWanted()) return;
        // Ohne Standort (Wetter in der App aus oder nicht erlaubt): kein Wetter
        const loc = this.#location();
        if (!loc) { this.weather.hidden = true; return; }
        const cache = this.#readCache();
        if (cache && Date.now() - cache.time < CalendarClock.#WEATHER_MAX_AGE) {
            if (this.weather.hidden) this.#showWeather(cache);
            return;
        }

        this.weatherLoading = true;
        const url = "https://api.open-meteo.com/v1/forecast"
            + `?latitude=${loc.lat.toFixed(2)}&longitude=${loc.lon.toFixed(2)}`
            + "&current=temperature_2m,weather_code,is_day"
            + "&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1";
        fetch(url)
            .then(r => r.ok ? r.json() : Promise.reject(r.status))
            .then(j => {
                const data = {
                    time: Date.now(),
                    temp: Math.round(j.current.temperature_2m),
                    code: j.current.weather_code,
                    day: j.current.is_day === 1,
                    hi: Math.round(j.daily.temperature_2m_max[0]),
                    lo: Math.round(j.daily.temperature_2m_min[0]),
                };
                if (![data.temp, data.code, data.hi, data.lo].every(Number.isFinite)) throw new Error("Wetterdaten unvollständig");
                try { localStorage.setItem(CalendarClock.#WEATHER_KEY, JSON.stringify(data)); } catch (e) { /* egal */ }
                this.#showWeather(data);
            })
            .catch(() => this.#showCachedWeather(3 * 3600 * 1000)) // offline: bis 3 Stunden altes Wetter
            .finally(() => { this.weatherLoading = false; });
    }

    /** WMO-Wettercode -> Symbol und Beschreibung */
    static #describe(code, day) {
        if (code === 0) return [day ? "sun" : "moon", day ? "Sonnig" : "Klar"];
        if (code === 1) return [day ? "sun" : "moon", "Überwiegend klar"];
        if (code === 2) return ["partly", "Teilweise bewölkt"];
        if (code === 3) return ["cloud", "Bewölkt"];
        if (code === 45 || code === 48) return ["fog", "Nebel"];
        if (code >= 51 && code <= 57) return ["rain", "Nieselregen"];
        if (code === 66 || code === 67) return ["rain", "Eisregen"];
        if (code >= 61 && code <= 65) return ["rain", "Regen"];
        if (code >= 71 && code <= 77) return ["snow", "Schnee"];
        if (code >= 80 && code <= 82) return ["rain", "Regenschauer"];
        if (code === 85 || code === 86) return ["snow", "Schneeschauer"];
        if (code >= 95) return ["storm", "Gewitter"];
        return ["cloud", ""];
    }

    #showWeather(w) {
        const [icon, text] = CalendarClock.#describe(w.code, w.day !== false);
        const minus = v => String(v).replace("-", "−");
        this.weather.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${CalendarClock.#ICONS[icon]}</svg><span></span><small><span class="desc"></span><span class="range"></span></small>`;
        this.weather.querySelector("span").textContent = `${minus(w.temp)}°`;
        this.weather.querySelector(".desc").textContent = text;
        this.weather.querySelector(".range").textContent = `${text ? " · " : ""}H ${minus(w.hi)}° T ${minus(w.lo)}°`;
        this.weather.hidden = false;
    }

    // ---- Farben: Ziffern je eine Palettenfarbe, Heute-Kreis und Monat in der Akzentfarbe ----

    applyColorPalette() {
        this.#color(settings.colorPalettes[settings.colorPaletteId]);
    }

    applyNoPalette() {
        this.#color(null);
    }

    #color(palette) {
        for (let i = 0; i < 5; i++) {
            if (palette) this.element.style.setProperty(`--c${i}`, palette[i]);
            else this.element.style.removeProperty(`--c${i}`);
        }
    }

    clockClicked() {
        if (settings.randomColorChangeEnabled) {
            app.applyRandomColorPalette();
        }
        close_button.show();
    }
}
/**
 * Weltkarte mit Tag-Nacht-Grenze (#44, Entwurf „A“ mit Punktkarte), hat den Platz von Badeen.
 * Die Landmassen sind ein Punktraster (src/worldmap.js), auf der Tagseite hell, auf der
 * Nachtseite dunkel, dazwischen ein weicher Übergang über die Dämmerung. Die Grenze kommt aus
 * dem Sonnenstand (Deklination und Zeitgleichung) und wird einmal pro Minute neu gezeichnet.
 * Mit Standort (nur ungefähr und nur, wenn in der App erlaubt) sitzt dort ein Punkt in der
 * Akzentfarbe, sonst wird die Zeitzone als Streifen markiert. Uhr unten links wie beim Kalender.
 */
class WorldMapClock {
    static #DAYS = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
    static #MONTHS = ["Jan", "Feb", "März", "Apr", "Mai", "Juni", "Juli", "Aug", "Sep", "Okt", "Nov", "Dez"];
    static #R = Math.PI / 180;

    constructor() {
        this.element = $id("worldmap");
        this.canvas = this.element.querySelector(".wm-map");
        this.clock = this.element.querySelector(".wm-clock");
        this.place = this.element.querySelector(".wm-place");
        this.started = false; // bis zum Hochlaufen stehen die Ziffern auf 0
        this.palette = null;
        this.location = null;
        this.dots = this.#decodeDots();

        const roll = k => `<span class="dg" style="color:var(--c${k})"><b>${[...Array(10).keys()].map(i => `<i>${i}</i>`).join("")}</b></span>`;
        this.clock.innerHTML = `${roll(0)}${roll(1)}<span class="colon">:</span>${roll(3)}${roll(4)}`;
        this.rolls = Array.from(this.clock.querySelectorAll(".dg b"));

        this.element.addEventListener("click", this.clockClicked.bind(this));
        window.addEventListener("resize", () => this.draw());
        document.addEventListener("visibilitychange", () => { if (!document.hidden) this.updateTime(); });
        this.#updateLocation();
        this.#updatePlace(new Date());
        this.draw(); // Karte vor dem Hochlaufen fertig zeichnen, danach nur noch einblenden
    }

    /** Punktraster als Liste [Breite, Länge] der Landpunkte */
    #decodeDots() {
        const { step, cols, top, rows } = WORLD_DOTS, dots = [];
        rows.forEach((row, r) => {
            for (let c = 0; c < cols; c++) {
                if (parseInt(row[c >> 2], 16) & (8 >> (c & 3))) {
                    dots.push([top - step / 2 - r * step, -180 + step / 2 + c * step]);
                }
            }
        });
        return dots;
    }

    roll() {
        this.started = true;
        this.element.classList.add("shown");
        this.updateTime();
    }

    updateTime() {
        const now = new Date();
        if (this.started) {
            const hm = String(now.getHours()).padStart(2, "0") + String(now.getMinutes()).padStart(2, "0");
            this.rolls.forEach((r, i) => { r.style.transform = `translateY(-${hm[i]}em)`; });
        }
        this.#updateLocation();
        this.#updatePlace(now);
        this.draw(now);
    }

    /** Ungefährer Standort aus der App ("lat,lon"), sonst null: dann wird die Zeitzone markiert */
    #updateLocation() {
        this.location = null;
        if (!nativeBridge || typeof nativeBridge.getMapLocation !== "function") return;
        try {
            const [lat, lon] = String(nativeBridge.getMapLocation() || "").split(",").map(Number);
            if (Number.isFinite(lat) && Number.isFinite(lon)) this.location = { lat, lon };
        } catch (e) { /* ältere App-Version */ }
    }

    /** „Berlin · MEZ · Fr, 18. Dez“: Ort aus der Zeitzone des Geräts */
    #updatePlace(d) {
        let city = "";
        try {
            const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
            city = zone.includes("/") ? zone.split("/").pop().replace(/_/g, " ") : "";
        } catch (e) { /* ohne Intl kein Ort */ }
        let short = "";
        try {
            const part = new Intl.DateTimeFormat("de-DE", { timeZoneName: "short" }).formatToParts(d).find(p => p.type === "timeZoneName");
            short = part ? part.value : "";
        } catch (e) { /* egal */ }
        const C = WorldMapClock;
        const date = `${C.#DAYS[d.getDay()]}, ${d.getDate()}. ${C.#MONTHS[d.getMonth()]}`;
        const text = [city, short, date].filter(Boolean).join(" · ");
        if (this.place.dataset.text === text) return;
        this.place.dataset.text = text;
        this.place.textContent = "";
        if (city) {
            const b = document.createElement("b");
            b.textContent = city;
            this.place.append(b, ` · ${[short, date].filter(Boolean).join(" · ")}`);
        } else {
            this.place.textContent = text;
        }
    }

    // ---- Sonnenstand ----

    /** Deklination und Länge des Punktes, an dem die Sonne im Zenit steht (Grad) */
    static sun(d) {
        const R = WorldMapClock.#R;
        const n = d.getTime() / 864e5 - 10957.5; // Tage seit J2000
        const L = (280.460 + 0.9856474 * n) % 360;
        const g = (357.528 + 0.9856003 * n) * R;
        const lam = (L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * R;
        const eps = (23.439 - 4e-7 * n) * R;
        const dec = Math.asin(Math.sin(eps) * Math.sin(lam)) / R;
        const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)) / R;
        const eot = ((L - ra) % 360 + 540) % 360 - 180; // Zeitgleichung in Grad
        const utc = d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600;
        const lon = ((-15 * (utc - 12) - eot) % 360 + 540) % 360 - 180;
        return { dec, lon };
    }

    /** 0 = Tag, 1 = Nacht, weicher Übergang bis zur Sonne 9° unter dem Horizont */
    static night(sun, lat, lon) {
        const R = WorldMapClock.#R;
        const alt = Math.asin(Math.sin(lat * R) * Math.sin(sun.dec * R)
            + Math.cos(lat * R) * Math.cos(sun.dec * R) * Math.cos((lon - sun.lon) * R)) / R;
        if (alt >= 0.5) return 0;
        if (alt <= -9) return 1;
        const t = (0.5 - alt) / 9.5;
        return t * t * (3 - 2 * t);
    }

    // ---- Zeichnen ----

    #color(i, alpha = 1) {
        const hex = (this.palette ? this.palette[i] : "#ffffff").slice(1, 7);
        const [r, g, b] = [0, 2, 4].map(k => parseInt(hex.slice(k, k + 2), 16));
        return `rgba(${r},${g},${b},${alpha})`;
    }

    draw(now = new Date()) {
        const w = this.element.clientWidth, h = this.element.clientHeight;
        if (!w || !h) return; // Uhr-Stil abgewählt
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const W = Math.round(w * dpr), H = Math.round(h * dpr);
        if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
        const c = this.canvas.getContext("2d");
        c.clearRect(0, 0, W, H);

        const sun = WorldMapClock.sun(now);
        const offset = -now.getTimezoneOffset() / 60;
        const loc = this.location;
        // Ganze Erde in der Breite, um den eigenen Längengrad zentriert; Kartenmitte bei 12° N
        const centre = loc ? loc.lon : offset * 15;
        const sc = W / 360, lon0 = centre - 180, top = 12 + H / sc / 2;
        const X = lon => ((((lon - lon0) % 360) + 360) % 360) * sc;
        const Y = lat => (top - lat) * sc;
        const unit = h * dpr / 100; // 1 dvh in Gerätepixeln
        const step = WORLD_DOTS.step, r = step * sc * 0.33;

        // Zeitzone (ohne Standort): Punkte im Streifen der eigenen Zeitzone in der Akzentfarbe
        const accent = this.#color(2).match(/\d+/g).slice(0, 3).map(Number);
        const inZone = lon => !loc && Math.abs(((lon - offset * 15) % 360 + 540) % 360 - 180) <= 7.5;

        for (const [lat, lon] of this.dots) {
            const n = WorldMapClock.night(sun, lat, lon);
            let rgb = [155 - 110 * n, 155 - 110 * n, 165 - 112 * n];
            if (inZone(lon)) rgb = rgb.map((v, i) => v * 0.35 + accent[i] * 0.65 * (1 - n * 0.5));
            c.fillStyle = `rgb(${rgb.map(Math.round).join(",")})`;
            c.beginPath();
            c.arc(X(lon), Y(lat), r * (1 - 0.15 * n), 0, 2 * Math.PI);
            c.fill();
        }

        // Tag-Nacht-Grenze als feine Punktspur in der Palette
        const R = WorldMapClock.#R;
        c.fillStyle = this.#color(3, 0.65);
        const tanDec = Math.tan((Math.abs(sun.dec) < 0.01 ? 0.01 : sun.dec) * R);
        for (let lon = lon0; lon < lon0 + 360; lon += 0.7) {
            const lat = Math.atan(-Math.cos((lon - sun.lon) * R) / tanDec) / R;
            c.beginPath();
            c.arc(X(lon), Y(lat), r * 0.5, 0, 2 * Math.PI);
            c.fill();
        }

        // Sonne im Zenit
        const sx = X(sun.lon), sy = Y(sun.dec), sr = unit * 0.9;
        const glow = c.createRadialGradient(sx, sy, 0, sx, sy, sr * 6);
        glow.addColorStop(0, "rgba(255,246,216,.8)");
        glow.addColorStop(0.25, "rgba(255,229,154,.33)");
        glow.addColorStop(1, "rgba(255,229,154,0)");
        c.fillStyle = glow;
        c.beginPath(); c.arc(sx, sy, sr * 6, 0, 2 * Math.PI); c.fill();
        c.fillStyle = "#fffbe8";
        c.beginPath(); c.arc(sx, sy, sr, 0, 2 * Math.PI); c.fill();

        // Standort
        if (loc) {
            const x = X(loc.lon), y = Y(loc.lat), mr = unit * 1.6;
            const halo = c.createRadialGradient(x, y, 0, x, y, mr * 4);
            halo.addColorStop(0, this.#color(2, 0.67));
            halo.addColorStop(1, this.#color(2, 0));
            c.fillStyle = halo;
            c.beginPath(); c.arc(x, y, mr * 4, 0, 2 * Math.PI); c.fill();
            c.fillStyle = "#000";
            c.beginPath(); c.arc(x, y, mr * 1.35, 0, 2 * Math.PI); c.fill();
            c.fillStyle = this.#color(2);
            c.beginPath(); c.arc(x, y, mr, 0, 2 * Math.PI); c.fill();
        }
    }

    // ---- Farben: Ziffern je eine Palettenfarbe, Standort und Zeitzone in der Akzentfarbe ----

    applyColorPalette() {
        this.#setPalette(settings.colorPalettes[settings.colorPaletteId]);
    }

    applyNoPalette() {
        this.#setPalette(null);
    }

    #setPalette(palette) {
        this.palette = palette;
        for (let i = 0; i < 5; i++) {
            if (palette) this.element.style.setProperty(`--c${i}`, palette[i]);
            else this.element.style.removeProperty(`--c${i}`);
        }
        this.draw();
    }

    clockClicked() {
        if (settings.randomColorChangeEnabled) {
            app.applyRandomColorPalette();
        }
        close_button.show();
    }
}

class NunitoClock extends Clock {
    constructor() {
        super($id("nunito"));
    }

    applyRandomRotation() {
        document.documentElement.style.setProperty("--playful-hour-tens-rotation", `${getRandomNumber(-10, 10)}deg`);
        document.documentElement.style.setProperty("--playful-hour-ones-rotation", `${getRandomNumber(-10, 10)}deg`);
        document.documentElement.style.setProperty("--playful-dots-rotation", `${getRandomNumber(-10, 10)}deg`);
        document.documentElement.style.setProperty("--playful-minute-tens-rotation", `${getRandomNumber(-10, 10)}deg`);
        document.documentElement.style.setProperty("--playful-minute-ones-rotation", `${getRandomNumber(-10, 10)}deg`);
    }

    applyZeroRotation() {
        document.documentElement.style.setProperty("--playful-hour-tens-rotation", `0deg`);
        document.documentElement.style.setProperty("--playful-hour-ones-rotation", `0deg`);
        document.documentElement.style.setProperty("--playful-dots-rotation", `0deg`);
        document.documentElement.style.setProperty("--playful-minute-tens-rotation", `0deg`);
        document.documentElement.style.setProperty("--playful-minute-ones-rotation", `0deg`);
    }

    clockClicked() {
        if (settings.randomColorChangeEnabled) {
            app.applyRandomColorPalette();
        }
        if (settings.randomRotationChangeEnabled) {
            this.applyRandomRotation();
        }
        close_button.show();
    }
}

/**
 * Dezenter Schließen-Button oben links. Beim Öffnen des Standby sofort sichtbar und nach
 * ca. 3 Sekunden mit einem Tipp-Puls ausgeblendet, danach erscheint er nach Antippen der Uhr.
 */
class CloseButton {
    static #HINT_KEY = "standbyscreen-close-hint-seen";

    constructor(element, hint) {
        this.element = element;
        this.hint = hint;
        this.timeout = null;
        this.element.addEventListener("click", (e) => {
            e.stopPropagation();
            if (nativeBridge) nativeBridge.close();
        });
        this.element.addEventListener("animationend", () => this.element.classList.remove("pulse"));
    }

    /**
     * Beim Öffnen des Standby. Startet der Standby automatisch (nachts beim Laden),
     * bleibt er aus, damit im Dunkeln nichts unnötig aufleuchtet.
     */
    showOnOpen() {
        if (!nativeBridge) return;
        let automatic = false;
        try {
            automatic = typeof nativeBridge.startedAutomatically === "function" && nativeBridge.startedAutomatically();
        } catch (e) { /* ältere App-Version */ }
        if (automatic) return;

        let firstTime = false;
        try {
            firstTime = !localStorage.getItem(CloseButton.#HINT_KEY);
            if (firstTime) localStorage.setItem(CloseButton.#HINT_KEY, "1");
        } catch (e) { /* Speicher nicht verfügbar */ }
        this.show(firstTime ? 5000 : 3000, firstTime);
    }

    show(duration = 4000, withHint = false) {
        if (!nativeBridge) return;
        this.element.classList.remove("pulse");
        this.element.classList.add("show");
        if (withHint) this.hint.classList.add("show");
        clearTimeout(this.timeout);
        this.timeout = setTimeout(() => this.hide(), duration);
    }

    hide() {
        // Puls läuft bei voller Deckkraft, das Ausblenden startet per CSS leicht verzögert
        void this.element.offsetWidth;
        this.element.classList.add("pulse");
        this.element.classList.remove("show");
        this.hint.classList.remove("show");
    }
}

class SyncedInterval {
    constructor(interval, callback, name) {
        this.interval = interval;
        this.callback = callback;
        this.timeoutId = null;
        this.stopped = false;
        this.name = name;
    }

    setInterval(interval) {
        this.interval = interval;
        if (this.stopped) return;
        this.restart();
    }

    start() {
        this.stopped = false;
        this.scheduleNext();
    }

    getNextDelay() {
        const now = new Date();
        return this.interval - (now.getTime() % this.interval);
    }

    scheduleNext() {
        if (this.stopped) return;
        const delay = this.getNextDelay();
        this.timeoutId = setTimeout(() => {
            this.callback();
            this.scheduleNext();
        }, delay);
    }

    stop() {
        this.stopped = true;
        clearTimeout(this.timeoutId);
    }

    restart() {
        this.stop();
        this.start();
    }
}

// Brücke zur nativen App (fehlt im Browser und in alten App-Versionen)
const nativeBridge = window.StandbyNative || null;
if (nativeBridge) document.documentElement.classList.add("has-native");

// settings instance
const settings = new Settings();

// Position der analogen Uhr unter den Uhr-Stilen (Slide-Reihenfolge in index.html)
const ANALOG_INDEX = 1;
const CALENDAR_INDEX = 2;

// font_slider instance
const font_slider = new FontSlider();

// font_snackbar instance
const font_snackbar = new FontSnackBar();

// playful clock instance
const nunito_clock = new NunitoClock();
const analog_clock = new AnalogClock();
const calendar_clock = new CalendarClock();
const world_clock = new WorldMapClock();

// timeout overlay instance
const timeout_overlay = new TimeoutOverlay();
timeout_overlay.setDuration(settings.timeoutDuration);

// close button instance
const close_button = new CloseButton($id("close-standby"), $id("close-hint"));
// Die App ruft das auf, wenn der schon geladene Standby erneut geöffnet wird
window.onStandbyShown = () => close_button.showOnOpen();;

// Application instance
const app = new App();

// intervals
const timeInterval = new SyncedInterval(
    60000,
    () => { nunito_clock.updateTime(); calendar_clock.updateTime(); world_clock.updateTime(); },
    "Time"
);
const colorInterval = new SyncedInterval(
    settings.colorIntervalTime,
    app.applyRandomColorPalette,
    "Color"
);
const rotationInterval = new SyncedInterval(
    settings.rotationIntervalTime,
    nunito_clock.applyRandomRotation.bind(nunito_clock),
    "Rotation"
);

// utility functions
function $id(id) { return document.getElementById(id) };
function getRandomNumber(min, max) { return Math.floor(Math.random() * (Math.floor(max) - Math.ceil(min) + 1)) + Math.ceil(min) };
function getRandomItem(list) { return list[Math.floor(Math.random() * list.length)] };

// EventListeners
document.addEventListener('DOMContentLoaded', function () {
    font_slider.restore(settings.fontIndex);
    app.initialize();
});

document.body.addEventListener("click", function () {
    timeout_overlay.reset()
});
