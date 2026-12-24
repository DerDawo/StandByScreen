import { WORLD_DOTS } from "./src/worldmap.js";
import { drawSky, moonOverEarth, moonPhaseName, moonReady, NOISE } from "./src/sky/sky.js";
import { WeatherLayer } from "./src/sky/weather.js";
import { SolarScene, PLANETS, VIEWS, TAILS, SPEEDS, toRgb } from "./src/solar/solar.js";

/**
 * Für `ms` Millisekunden eine flüssige Animation (Hochlaufen, Wischen, Überblenden):
 * nur dann fordert die App die höchste Bildrate des Displays an. Sonst entscheidet das
 * System, dauerhaft 120 Hz kosten viel Akku und Wärme (#74).
 */
function boostFrameRate(ms) {
    const b = window.StandbyNative;
    if (b && typeof b.boostFrameRate === "function") b.boostFrameRate(Math.round(ms));
}

/**
 * Laufende Zeiger und Balken außerhalb von Animationen nur ~20-mal pro Sekunde zeichnen statt
 * bei jedem Frame des Displays (bis 120-mal). Sieht gleich flüssig aus, spart Akku (#74).
 */
const IDLE_FRAME_MS = 45;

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
            nunito_clock.applyRandomRotation(3000); // erst nach dem Hochlaufen pendeln
        }

        void document.documentElement.offsetWidth; // Stil ohne Übergang übernehmen
        document.documentElement.classList.remove("no-anim");

        timeInterval.start();

        if (settings.randomColorChangeEnabled) {
            colorInterval.start()
        }

        if (settings.randomRotationChangeEnabled && settings.rotationMode === "once") {
            rotationInterval.start()
        }

        timeout_overlay.setDuration(settings.timeoutDuration);
        timeout_overlay.setEnabled(settings.timeoutDarkenEnabled);

        menu_button.showOnOpen();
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
        boostFrameRate(2500);

        Promise.race([fontsReady, timeout]).then(() => {
            boostFrameRate(1600);
            requestAnimationFrame(() => requestAnimationFrame(() => {
                nunito_clock.updateTime();
                analog_clock.roll();
                calendar_clock.roll();
                world_clock.roll();
                loadbar_clock.roll();
                photo_clock.roll();
                sky_clock.roll();
                earth_clock.roll();
                orbit_clock.roll();
                weather.refresh();
                setTimeout(() => font_slider.setOffstage(false), 1100);
            }));
        });
    }

    applyCurrentColorPalette() {
        const clocks = [nunito_clock, analog_clock, calendar_clock, world_clock, loadbar_clock, photo_clock, sky_clock, earth_clock, orbit_clock];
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
            loadbar_clock.applyNoPalette();
            photo_clock.applyNoPalette();
            sky_clock.applyNoPalette();
            earth_clock.applyNoPalette();
            orbit_clock.applyNoPalette();
            return
        }

        settings.setColorPaletteId(id);
        nunito_clock.applyColorPalette();
        analog_clock.applyColorPalette();
        calendar_clock.applyColorPalette();
        world_clock.applyColorPalette();
        loadbar_clock.applyColorPalette();
        photo_clock.applyColorPalette();
        sky_clock.applyColorPalette();
        earth_clock.applyColorPalette();
        orbit_clock.applyColorPalette();
    }

}

class Settings {
    #randomColorChangeEnabled = true;
    #randomRotationChangeEnabled = true;
    #timeoutDarkenEnabled = true;
    #colorIntervalTime = 60000; // 1 minute
    #rotationMode = "once"; // "once" = jede Minute, "gradual" = fließend hin und her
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
    // Uhr-Stil „Orbit“; view, tail und speed sind Schlüssel aus src/solar/solar.js, colors "planets" oder "clock"
    #orbit = { view: "tilted", tail: "short", speed: "fast", colors: "planets", names: false };
    #storageKey = "standbyscreen-settings";
    #colorPaletteId = 0; // default palette id
    #noPalette = "#ffffffdd";
    #fonts = ["Verspielt", "Analog", "Kalender", "Weltkarte", "Digital", "Galerie", "Himmel", "Erde", "Orbit"]; // Kalender hat den Platz von Six Caps, Weltkarte den von Badeen

    constructor() {

        if (Settings._instance) {
            throw new Error("Settings can't be instantiated more than once.")
        }
        Settings._instance = this;

        this.randomColorChangeEnabled = this.#randomColorChangeEnabled;
        this.randomRotationChangeEnabled = this.#randomRotationChangeEnabled;
        this.timeoutDarkenEnabled = this.#timeoutDarkenEnabled;
        this.colorIntervalTime = this.#colorIntervalTime; // 1 minute
        this.rotationMode = this.#rotationMode;
        this.timeoutDuration = this.#timeoutDuration; // 15 minutes
        this.colorPalettes = this.#colorPalettes; // predefined color palettes
        this.activeColorPalettes = this.#defaultActivePalettes(); // all palettes active
        this.colorPaletteId = this.#colorPaletteId; // default palette id
        this.noPalette = this.#noPalette;
        this.fonts = this.#fonts; // predefined fonts
        this.fontIndex = 0;
        this.activeFonts = this.fonts.map(() => 1); // alle Uhr-Stile im Wischen
        this.orbit = { ...this.#orbit };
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
            rotationMode: this.rotationMode,
            timeoutDuration: this.timeoutDuration,
            activeColorPalettes: this.activeColorPalettes,
            colorPaletteId: this.colorPaletteId,
            fontIndex: this.fontIndex,
            activeFonts: this.activeFonts,
            orbit: this.orbit,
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
        if (data.rotationMode === "once" || data.rotationMode === "gradual") this.rotationMode = data.rotationMode;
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
        // Ältere Stände kennen neue Uhr-Stile noch nicht: die kommen eingeschaltet dazu
        if (Array.isArray(data.activeFonts) && data.activeFonts.length <= this.fonts.length
            && data.activeFonts.some(v => v === 1)) {
            this.activeFonts = this.fonts.map((_, i) => i < data.activeFonts.length ? (data.activeFonts[i] === 1 ? 1 : 0) : 1);
        }
        if (data.orbit && typeof data.orbit === "object") {
            const { view, tail, speed, colors, names } = data.orbit;
            if (Object.hasOwn(VIEWS, view)) this.orbit.view = view;
            if (Object.hasOwn(TAILS, tail)) this.orbit.tail = tail;
            if (Object.hasOwn(SPEEDS, speed)) this.orbit.speed = speed;
            if (colors === "planets" || colors === "clock") this.orbit.colors = colors;
            this.orbit.names = bool(names, this.orbit.names);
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
        console.log("Rotation Mode:", this.rotationMode);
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
        boostFrameRate(1000);
        this.lastBoost = performance.now();
        this.isDragging = true;
        this.startX = this.getPositionX(e);
        this.animationID = requestAnimationFrame(this.animation.bind(this));
        this.slidesContainer.style.transition = 'none';
        this.setOffstage(false);
        nunito_clock.wake();
        analog_clock.wake();
        loadbar_clock.wake();
        photo_clock.wake();
        orbit_clock.wake();
    }

    /** Nicht sichtbare Uhr-Stile während des ersten Hochlaufens nicht zeichnen. */
    setOffstage(on) {
        this.slides.forEach((slide, i) => slide.classList.toggle("offstage", on && i !== this.currentIndex));
    }

    touchMove(e) {
        if (!this.isDragging) return;
        const dx = this.getPositionX(e) - this.startX;
        this.currentTranslate = this.prevTranslate + dx;
        // Während des Wischens flüssig bleiben (nicht bei jedem Event nachfragen)
        const now = performance.now();
        if (now - this.lastBoost > 300) { this.lastBoost = now; boostFrameRate(1000); }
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

    /** Wischen abbrechen, ohne die Uhr zu wechseln (ein zweiter Finger zoomt Erde oder Orbit). */
    cancelDrag() {
        if (!this.isDragging) return;
        cancelAnimationFrame(this.animationID);
        this.isDragging = false;
        this.setSlidePositionByIndex();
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
        boostFrameRate(800);
        this.setSliderPosition();
        nunito_clock.wake();
        analog_clock.wake();
        loadbar_clock.wake();
        photo_clock.wake();
        orbit_clock.wake();
        sky_clock.draw();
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
        menu_button.show();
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
 * Der Sekundenzeiger springt von Sekunde zu Sekunde, dazwischen wird nichts gezeichnet.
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
        this.timer = null; // wartet auf den nächsten Sprung
        this.rollStart = null;
        this.rollTarget = null;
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

    /** Uhrzeit als Anteile einer Umdrehung: [Stunde, Minute, Sekunde], in ganzen Sekunden */
    #now(d = new Date()) {
        const s = d.getSeconds();
        const m = d.getMinutes() + s / 60;
        const hr = d.getHours() % 12 + m / 60;
        return [hr / 12, m / 60, s / 60];
    }

    #rolled(t) {
        if (!this.started) return [0, 0, 0];
        if (this.rollStart === null) return this.#now();
        const p = Math.min(1, (t - this.rollStart) / AnalogClock.#ROLL_MS);
        if (p >= 1) { this.rollStart = null; return this.#now(); }
        const e = 1 - (1 - p) ** 3;
        return this.rollTarget.map(v => v * e);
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
        if (!this.isVisible()) return;
        if (this.running && this.timer === null) return; // nächstes Frame ist schon angefordert
        clearTimeout(this.timer);
        this.timer = null;
        this.running = true;
        const frame = t => {
            if (!this.isVisible()) { this.running = false; return; }
            this.draw(this.#rolled(t));
            // Beim Hochlaufen und Wischen jedes Frame, sonst erst wieder zur nächsten vollen Sekunde
            if (this.rollStart !== null || font_slider.isDragging) requestAnimationFrame(frame);
            else this.timer = setTimeout(() => {
                this.timer = null;
                requestAnimationFrame(frame);
            }, 1000 - Date.now() % 1000);
        };
        requestAnimationFrame(frame);
    }

    /** Beim Öffnen: Zeiger gleiten von 12 Uhr auf die Zeit, die am Ende des Hochlaufens gilt */
    roll() {
        this.started = true;
        this.rollStart = performance.now();
        this.rollTarget = this.#now(new Date(Date.now() + AnalogClock.#ROLL_MS));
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
        menu_button.show();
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

        const roll = k => `<span class="dg" style="color:var(--c${k})"><b>${[...Array(10).keys()].map(i => `<i>${i}</i>`).join("")}</b></span>`;
        this.clock.innerHTML = `${roll(0)}${roll(1)}<span class="colon">:</span>${roll(3)}${roll(4)}`;
        this.rolls = Array.from(this.clock.querySelectorAll(".dg b"));

        this.element.addEventListener("click", this.clockClicked.bind(this));
        document.addEventListener("visibilitychange", () => { if (!document.hidden) this.updateTime(); });
        this.updateDay(new Date());
        this.updateBattery();
        const line = this.element.querySelector(".cal-media");
        media.subscribe(d => MediaInfo.showLine(line, d));
        weather.subscribe(w => this.#showWeather(w));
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
        readBattery(info => this.#showBattery(info));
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

    // ---- Wetter: kommt vom gemeinsamen Wetterdienst (WeatherService) ----

    #showWeather(w) {
        if (!w || !weather.forCalendar) { this.weather.hidden = true; return; }
        const [icon, text] = WeatherService.describe(w.code, w.day !== false);
        const minus = WeatherService.minus;
        this.weather.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${WeatherService.ICONS[icon]}</svg><span></span><small><span class="desc"></span><span class="range"></span></small>`;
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
        menu_button.show();
    }
}
/**
 * Himmel (früher „Wetter“): der Himmel über dem eigenen Standort mit Sonne, Mond in seiner echten
 * Phase, Sternen und Wolken, am unteren Rand der Horizont als runder Ausschnitt. Darauf die Uhr
 * (Ziffern rollen wie beim Kalender), Datum, Musik, Wetter und Akku. Gezeichnet wird in
 * src/sky/sky.js, einmal pro Minute; Wolken, Regen, Schnee und Blitze bewegen sich darüber
 * (src/sky/weather.js), solange der Stil zu sehen ist. Wetter vom WeatherService; ohne Standort steht der Himmel
 * ungefähr nach der Zeitzone und unten ein Hinweis.
 */
class SkyClock {
    static #DAY_NAMES = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
    static #MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

    constructor() {
        this.element = $id("weather");
        this.canvas = this.element.querySelector(".wx-sky");
        this.front = this.element.querySelector(".wx-front");
        this.weatherLayer = new WeatherLayer(this.element.querySelector(".wx-clouds"),
            this.element.querySelector(".wx-drops"), NOISE, () => this.isVisible());
        this.clock = this.element.querySelector(".wx-clock");
        this.date = this.element.querySelector(".wx-date");
        this.info = this.element.querySelector(".wx-info");
        this.now = this.element.querySelector(".wx-now");
        this.range = this.element.querySelector(".wx-range");
        this.off = this.element.querySelector(".wx-off");
        this.battery = this.element.querySelector(".wx-battery");
        this.mediaLine = this.element.querySelector(".wx-media");
        this.art = this.mediaLine.querySelector(".wx-art");
        this.started = false;
        this.dayKey = "";
        this.data = null;
        this.palette = null;
        this.night = true;
        this.drawnKey = "";

        const roll = k => `<span class="dg" style="color:var(--c${k})"><b>${[...Array(10).keys()].map(i => `<i>${i}</i>`).join("")}</b></span>`;
        this.clock.innerHTML = `${roll(0)}${roll(1)}<span class="colon">:</span>${roll(3)}${roll(4)}`;
        this.rolls = Array.from(this.clock.querySelectorAll(".dg b"));

        this.element.addEventListener("click", this.clockClicked.bind(this));
        window.addEventListener("resize", () => this.draw());
        document.addEventListener("visibilitychange", () => { if (!document.hidden) this.updateTime(); });
        this.updateBattery();
        media.subscribe(d => this.#showMedia(d));
        weather.subscribe(w => { this.data = w; this.#showWeather(); this.draw(); });
        moonReady.then(() => { this.drawnKey = ""; this.draw(); });
    }

    roll() {
        this.started = true;
        this.element.classList.add("shown");
        this.updateTime();
    }

    updateTime() {
        const now = new Date();
        if (now.toDateString() !== this.dayKey) {
            this.dayKey = now.toDateString();
            const C = SkyClock;
            this.date.textContent = `${C.#DAY_NAMES[now.getDay()]}, ${now.getDate()}. ${C.#MONTHS[now.getMonth()]}`;
        }
        if (this.started) {
            const hm = String(now.getHours()).padStart(2, "0") + String(now.getMinutes()).padStart(2, "0");
            this.rolls.forEach((r, i) => { r.style.transform = `translateY(-${hm[i]}em)`; });
        }
        this.updateBattery();
        this.#showWeather();
        this.draw();
    }

    updateBattery() {
        readBattery(info => {
            const ok = info && Number.isFinite(info.level);
            this.battery.hidden = !ok;
            if (!ok) return;
            const level = Math.max(0, Math.min(100, Math.round(info.level)));
            this.battery.style.setProperty("--level", level / 100);
            this.battery.classList.toggle("charging", !!info.charging);
            this.battery.classList.toggle("low", level < 20 && !info.charging);
            this.battery.querySelector(".level").textContent = `${level} %`;
        });
    }

    #showMedia(d) {
        MediaInfo.showLine(this.mediaLine, d);
        const art = d && d.playing && typeof d.art === "string" && d.art.startsWith("data:image/") ? d.art : "";
        if (art) { if (this.art.getAttribute("src") !== art) this.art.src = art; }
        else this.art.removeAttribute("src");
        this.art.hidden = !art;
        this.mediaLine.classList.toggle("has-art", !!art);
    }

    #showWeather() {
        const on = weather.forStyle, w = on ? this.data : null;
        this.now.hidden = !w;
        this.range.hidden = !w;
        // Hinweis nur, wenn der Standort in der App aus ist (nicht bloß noch am Laden)
        this.off.hidden = on;
        if (!w) return;
        const [icon, text] = WeatherService.describe(w.code, w.day !== false);
        const minus = WeatherService.minus;
        this.now.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${WeatherService.ICONS[icon]}</svg><span></span><small></small>`;
        this.now.querySelector("span").textContent = `${minus(w.temp)}°`;
        this.now.querySelector("small").textContent = text;
        this.range.textContent = `H ${minus(w.hi)}° T ${minus(w.lo)}°`;
    }

    /** Ohne Standort: Längengrad aus der Zeitzone, Breitengrad grob aus der Sommerzeit */
    static #zonePlace() {
        const y = new Date().getFullYear();
        const jan = new Date(y, 0, 1).getTimezoneOffset(), jul = new Date(y, 6, 1).getTimezoneOffset();
        return { lat: jan === jul ? 20 : jan > jul ? 50 : -34, lon: -Math.max(jan, jul) / 4 };
    }

    static #weatherKind(w) {
        if (!w || w.code === 0) return "clear";
        const [icon] = WeatherService.describe(w.code, true);
        return icon === "sun" ? "clear" : icon;
    }

    isVisible() {
        return this.started && !document.hidden && font_slider.fontIds[font_slider.currentIndex] === WEATHER_INDEX;
    }

    /** Nur wenn der Stil zu sehen oder einen Wisch entfernt ist, und höchstens einmal pro Minute */
    draw() {
        const index = font_slider.fontIds.indexOf(WEATHER_INDEX);
        if (index < 0 || Math.abs(index - font_slider.currentIndex) > 1 || document.hidden) return;
        const width = this.element.clientWidth, height = this.element.clientHeight;
        if (!width || !height) return;
        const place = weather.styleLocation || SkyClock.#zonePlace();
        const w = weather.forStyle ? this.data : null, kind = SkyClock.#weatherKind(w), time = Date.now();
        const key = [Math.floor(time / 60000), width, height, place.lat, place.lon, kind].join();
        if (key !== this.drawnKey) {
            this.drawnKey = key;
            this.seen = drawSky(this.canvas, this.front, {
                width, height, ratio: Math.min(2, window.devicePixelRatio || 1),
                time, lat: place.lat, lon: place.lon, weather: kind,
            });
            this.weatherLayer.setScene(this.seen.scene);
        }
        this.weatherLayer.wake();

        const { sky, constellation } = this.seen, moonUp = sky.moon[0] > 0 && sky.lit > .015;
        const moon = moonUp ? moonPhaseName(sky.elongation) : "";
        const times = !constellation && !moon && w && w.sunrise && w.sunset ? `↑ ${w.sunrise}   ↓ ${w.sunset}` : "";
        this.info.textContent = [constellation, moon].filter(Boolean).join(" · ") || times;

        const night = sky.sun[0] < -6;
        if (night !== this.night) { this.night = night; this.#paintDigits(); }
    }

    applyColorPalette() {
        this.palette = settings.colorPalettes[settings.colorPaletteId];
        this.#paintDigits();
    }

    applyNoPalette() {
        this.palette = null;
        this.#paintDigits();
    }

    /** Nachts leuchten die Palettenfarben, am hellen Tag sind sie stark aufgehellt und so gut lesbar */
    #paintDigits() {
        for (let i = 0; i < 5; i++) {
            if (!this.palette) { this.element.style.removeProperty(`--c${i}`); continue; }
            const rgb = [1, 3, 5].map(k => parseInt(this.palette[i].slice(k, k + 2), 16));
            const color = this.night ? this.palette[i] : `rgb(${rgb.map(v => Math.round(v + (255 - v) * .75))})`;
            this.element.style.setProperty(`--c${i}`, color);
        }
    }

    clockClicked() {
        if (settings.randomColorChangeEnabled) {
            app.applyRandomColorPalette();
        }
        menu_button.show();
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
        const line = this.element.querySelector(".wm-media");
        media.subscribe(d => MediaInfo.showLine(line, d));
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
        menu_button.show();
    }
}

/**
 * Erde: der Blick aus dem All auf die Erdkugel, die groß vom unteren Rand in den Bildschirm ragt,
 * mit Atmosphäre, dahinter Sterne, Sonne und Mond (echte Stellung und Phase). Tag und Nacht folgen dem echten Sonnenstand (wie bei der
 * Weltkarte), auf der Nachtseite leuchten die Städte. Mit Standort (nur ungefähr und nur, wenn in
 * der App erlaubt) dreht sich die Kugel dorthin und zeigt ihn als Punkt in der Akzentfarbe, sonst
 * steht die eigene Zeitzone in der Mitte. Gezeichnet wird mit WebGL: beim Öffnen dreht sich die
 * Kugel kurz herein, danach nur noch ein Bild pro Minute (außer man dreht oder zoomt sie mit den Fingern). Texturen: tools/earth-textures.py.
 */
class EarthClock {
    static #DAYS = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
    static #MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
    static #SPIN_MS = 2400;
    static #HOME_MS = 1800;
    static #IDLE_MS = 7000; // so lange bleibt die Kugel nach dem Drehen oder Zoomen stehen
    static #ZOOM = [0.6, 2.2]; // ganz draußen ist die ganze Kugel zu sehen, ganz drinnen etwa ein Kontinent
    // Lichter, Wolken und Mondhöhen sind reine Helligkeit: ein Kanal reicht und spart Speicher
    static #TEXTURES = [
        { name: "day", file: "day", color: true }, { name: "lights", file: "lights" }, { name: "clouds", file: "clouds" },
        { name: "moon", file: "moon", color: true }, { name: "moonHeight", file: "moon-height" },
    ];
    // Sternebenen von hinten nach vorn: wie stark sie Drehen und Zoomen mitmachen
    static #STARS = [
        { name: "skyFar", turn: 0.4, zoom: 0.15 },
        { name: "skyMid", turn: 0.75, zoom: 0.4 },
        { name: "skyNear", turn: 1.25, zoom: 0.7 },
    ];
    static #ORBIT = 0.6; // Abstand der Kamera zur Erde, gemessen an dem des Monds (stark übertrieben)
    static #R = Math.PI / 180;

    static #VERTEX = `#version 300 es
        in vec2 p;
        void main() { gl_Position = vec4(p, 0., 1.); }`;

    static #FRAGMENT = `#version 300 es
        precision highp float;
        uniform vec2 centre;    // Mittelpunkt der Kugel in Pixeln (von unten links)
        uniform float radius;   // Radius in Pixeln
        uniform mat3 view;      // Bildschirm (Ost, Nord, zum Betrachter) -> Erde
        uniform vec3 sun;       // Richtung zur Sonne im selben System wie der Bildschirm
        uniform float drift;    // Wolken ziehen langsam nach Osten (Anteil einer Umdrehung)
        uniform float star;     // Maß für die Größe der Sterne in Pixeln
        uniform vec2 sunAt, moonAt; // Sonne und Mond am Himmel dahinter, Einheit wie p (Kugelradien)
        uniform mat3 moonView;  // Bildschirm am Ort des Monds -> Mond (x zur Erde, z nach Norden)
        uniform vec3 moonSun;   // Richtung zur Sonne im System des Monds
        uniform float disc;     // Radius des Monds in Kugelradien
        uniform mat3 skyFar, skyMid, skyNear; // wie view, für die drei Sternebenen
        uniform vec3 skyFov;    // Blickwinkel der Sternebenen, Bogenmaß je Kugelradius
        uniform sampler2D day, lights, clouds, moon, moonHeight;
        out vec4 color;
        const float PI = 3.14159265;

        float hash(vec2 p) {
            vec3 q = fract(vec3(p.xyx) * .1031);
            q += dot(q, q.yzx + 33.33);
            return fract((q.x + q.y) * q.z);
        }

        // Eine Ebene Sterne: Blickrichtung des Pixels, Sternenfelder auf einem Würfel darum herum.
        // sky dreht die Ebene, fov ist ihr Blickwinkel, cells die Zahl der Felder je halber Würfelkante,
        // empty der Anteil leerer Felder, size und light bestimmen Größe und Helligkeit.
        vec3 starLayer(vec2 p, mat3 sky, float fov, float cells, float empty, vec2 size, vec2 light) {
            float angle = length(p) * fov;
            vec3 d = sky * vec3(p / max(length(p), 1e-4) * sin(angle), -cos(angle));
            vec3 a = abs(d);
            int axis = a.x > a.y && a.x > a.z ? 0 : a.y > a.z ? 1 : 2;
            vec3 q = axis == 0 ? d : axis == 1 ? d.yzx : d.zxy;
            float side = sign(q.x);
            vec2 cell = floor(q.yz / a[axis] * cells);
            vec2 id = cell + vec2(float(axis) * 64. + 200. + cells, side * 64. + 200.);
            if (hash(id) < empty) return vec3(0.);
            vec3 s = normalize(vec3(side, (cell + .25 + .5 * vec2(hash(id + 7.), hash(id + 19.))) / cells));
            s = (axis == 0 ? s : axis == 1 ? s.zxy : s.yzx) * sky; // zurück in die Bildschirmrichtung
            vec2 at = normalize(s.xy) * acos(clamp(-s.z, -1., 1.)) / fov;
            float b = pow(hash(id + 31.), 3.);
            float r = length(p - at) * radius / (star * mix(size.x, size.y, b));
            vec3 tint = mix(vec3(.72, .83, 1.), vec3(1., .90, .76), hash(id + 43.));
            return tint * mix(light.x, light.y, b) * (exp(-r * r) + .10 * exp(-r * .9));
        }

        // Drei Ebenen hintereinander: Beim Drehen und Zoomen ziehen die vorderen schneller vorbei
        vec3 stars(vec2 p) {
            return starLayer(p, skyFar, skyFov.x, 27., .80, vec2(.018, .026), vec2(.20, .50))
                + starLayer(p, skyMid, skyFov.y, 15., .86, vec2(.024, .042), vec2(.42, 1.0))
                + starLayer(p, skyNear, skyFov.z, 8., .80, vec2(.046, .076), vec2(.85, 1.4));
        }

        // Mond als Kugel: Karte und Höhen der echten Oberfläche, beleuchtet aus der Richtung der Sonne
        vec3 addMoon(vec3 sky, vec2 p) {
            vec2 m = (p - moonAt) / disc;
            float r = length(m);
            if (r > 6.) return sky;
            float full = .5 + .5 * dot(moonView[2], moonSun);
            sky += vec3(.30, .36, .48) * full * .22 * exp(-max(r - 1., 0.) * 1.8);
            if (r > 1.) return sky;
            vec3 n = moonView * vec3(m, sqrt(1. - r * r));
            vec2 uv = vec2(atan(n.y, n.x) / (2. * PI) + .5, .5 - asin(clamp(n.z, -1., 1.)) / PI);
            float lod = max(log2(1024. / (2. * PI * disc * radius)), 0.);
            // Neigung des Geländes aus den Höhen: Kraterränder fangen Licht und werfen Schatten
            vec2 e = vec2(1. / 1024., 1. / 512.) * exp2(lod);
            float dx = textureLod(moonHeight, uv + vec2(e.x, 0.), lod).r - textureLod(moonHeight, uv - vec2(e.x, 0.), lod).r;
            float dy = textureLod(moonHeight, uv - vec2(0., e.y), lod).r - textureLod(moonHeight, uv + vec2(0., e.y), lod).r;
            vec3 east = normalize(vec3(-n.y, n.x, 1e-5));
            vec3 bumped = normalize(n - 3.2 * exp2(-lod) * (dx * east + dy * cross(n, east)));
            vec3 ground = pow(textureLod(moon, uv, lod).rgb, vec3(1.9)) * 2.5;
            float light = smoothstep(-.03, .10, dot(n, moonSun)) * smoothstep(-.02, .75, dot(bumped, moonSun));
            // Zum Rand hin etwas dunkler, das macht die Kugel rund
            light *= .55 + .45 * sqrt(1. - r * r);
            return mix(sky, ground * (.02 + 1.15 * light), smoothstep(1., 1. - 1.5 / (disc * radius), r));
        }

        vec3 sunGlow(vec2 p) {
            float r = length(p - sunAt) / (disc * .75);
            return vec3(1., .97, .90) * smoothstep(1.12, .88, r)
                + vec3(1., .86, .62) * .85 * exp(-max(r - .9, 0.) * 1.1)
                + vec3(1., .66, .36) * .26 * exp(-r * .30);
        }

        void main() {
            vec2 p = (gl_FragCoord.xy - centre) / radius;
            float r = length(p);
            float px = 1. / radius;
            vec3 rim = vec3(p / max(r, .001), 0.);
            float rimSun = dot(rim, sun);

            // Atmosphäre außerhalb der Kugel: heller Saum, nach außen auslaufend
            float h = max(r - 1., 0.);
            float lit = smoothstep(-.35, .5, rimSun);
            vec3 air = mix(vec3(.10, .32, .95), vec3(.30, .62, 1.), lit);
            float dusk = exp(-pow((rimSun + .05) / .16, 2.));
            air = mix(air, vec3(1., .56, .30), dusk * .18);
            float glow = .80 * exp(-h / .014) + .50 * exp(-h / .045) + .20 * exp(-h / .13);
            vec3 space = vec3(0.);
            if (r > 1. - 2. * px) {
                // Sonne und Mond liegen immer hinter der Erde und ihrer Atmosphäre
                space = addMoon(stars(p), p) * (1. - exp(-h / .06)) + sunGlow(p) * (1. - .6 * exp(-h / .03));
                space += air * glow * (.50 + .70 * lit);
                // Steht die Sonne knapp am Rand, glüht die Atmosphäre dort auf
                space += vec3(1., .72, .42) * exp(-h / .02) * exp(-length(p - sunAt) / .22) * 1.2;
            }

            vec3 globe = vec3(0.);
            if (r < 1.) {
                vec3 n = vec3(p, sqrt(1. - r * r));
                vec3 e = view * n;
                vec2 uv = vec2(atan(e.y, e.x) / (2. * PI) + .5, .5 - asin(clamp(e.z, -1., 1.)) / PI);
                // Stufe selbst wählen, sonst entsteht an der Datumsgrenze eine Naht
                float texel = 4096. / (2. * PI * radius);
                float lod = log2(max(texel / sqrt(max(n.z, .02)), 1.));
                float s = dot(n, sun);
                float light = smoothstep(-.10, .22, s);
                float shade = light * (.35 + .75 * max(s, 0.));

                vec3 ground = pow(textureLod(day, uv, lod).rgb, vec3(1.9)) * 1.9;
                float water = smoothstep(.0, .10, ground.b - ground.r * 1.15);
                vec2 cuv = vec2(uv.x - drift, uv.y);
                float cloud = textureLod(clouds, cuv, max(lod - 1., 0.)).r;
                float shadow = textureLod(clouds, cuv - vec2(.0012, .0012), max(lod, 1.)).r;

                vec3 lit3 = ground * (1. - .45 * shadow);
                // Sonne spiegelt sich im Meer
                float spec = pow(max(dot(reflect(-sun, n), vec3(0., 0., 1.)), 0.), 26.);
                lit3 += water * spec * vec3(.34, .30, .22);
                lit3 = mix(lit3, vec3(.93, .96, 1.), cloud * .88);
                vec3 warm = mix(vec3(1.), vec3(1.25, .72, .45), exp(-pow((s - .04) / .11, 2.)) * .75);
                globe = lit3 * shade * warm;

                // Nachtseite: schwaches Mondlicht und die Lichter der Städte
                float night = 1. - smoothstep(-.16, .04, s);
                float city = textureLod(lights, uv, lod).r + .7 * textureLod(lights, uv, lod + 2.5).r;
                globe += (ground * vec3(.026, .037, .072) + cloud * vec3(.007, .010, .019) + vec3(.001, .003, .009)) * (1. - light);
                globe += vec3(1., .68, .34) * city * 1.25 * night * (1. - .65 * cloud);

                // Dunst zum Rand hin
                float haze = pow(1. - n.z, 2.6);
                vec3 hazeColor = mix(vec3(.30, .58, 1.), vec3(1., .55, .32), exp(-pow(s / .13, 2.)) * .5);
                globe = mix(globe, hazeColor * (.10 + .95 * smoothstep(-.25, .45, s)), haze * .80);
                // Blauer Saum innen am Rand, auch auf der Nachtseite: schließt an den Schein außen an
                globe += vec3(.07, .24, .80) * pow(1. - n.z, 4.) * .55;
                globe = pow(clamp(globe, 0., 1.), vec3(1. / 2.05));
            }
            vec3 c = mix(globe, space, smoothstep(1. - 1.5 * px, 1., r));
            // Feines Rauschen gegen sichtbare Stufen im Verlauf
            c += (hash(gl_FragCoord.xy + .5) - .5) / 255.;
            color = vec4(c, 1.);
        }`;

    constructor() {
        this.element = $id("earth");
        this.canvas = this.element.querySelector(".ea-globe");
        this.clock = this.element.querySelector(".ea-clock");
        this.date = this.element.querySelector(".ea-date");
        this.marker = this.element.querySelector(".ea-marker");
        this.started = false; // bis zum Hochlaufen stehen die Ziffern auf 0
        this.location = null;
        this.gl = null;
        this.turn = { lon: 0, lat: 0 }; // Grad, um die die Kugel aus der Ausgangslage gedreht ist
        this.zoom = 1;

        const roll = k => `<span class="dg" style="color:var(--c${k})"><b>${[...Array(10).keys()].map(i => `<i>${i}</i>`).join("")}</b></span>`;
        this.clock.innerHTML = `${roll(0)}${roll(1)}<span class="colon">:</span>${roll(3)}${roll(4)}`;
        this.rolls = Array.from(this.clock.querySelectorAll(".dg b"));

        this.#enableDragging(); // vor clockClicked, damit Drehen nicht als Antippen zählt
        this.element.addEventListener("click", this.clockClicked.bind(this));
        window.addEventListener("resize", () => this.draw());
        document.addEventListener("visibilitychange", () => { if (!document.hidden) this.updateTime(); });
        // Android kann den Grafikspeicher zurückfordern: danach neu aufbauen
        this.canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); this.gl = null; });
        this.canvas.addEventListener("webglcontextrestored", () => this.#load());
        this.#updateLocation();
        this.#updateDate(new Date());
        const line = this.element.querySelector(".ea-media");
        media.subscribe(d => MediaInfo.showLine(line, d));
        // Abgewählt: die Bilder gar nicht erst laden
        this.ready = font_slider.fontIds.includes(EARTH_INDEX) ? this.#load() : Promise.resolve();
    }

    roll() {
        this.started = true;
        this.updateTime();
        this.ready.then(() => {
            this.element.classList.add("shown");
            if (!this.gl) { this.element.classList.add("landed"); return; }
            const visible = font_slider.fontIds[font_slider.currentIndex] === EARTH_INDEX;
            if (visible) this.#spinIn(); else { this.draw(); this.element.classList.add("landed"); }
        });
    }

    updateTime() {
        const now = new Date();
        if (this.started) {
            const hm = String(now.getHours()).padStart(2, "0") + String(now.getMinutes()).padStart(2, "0");
            this.rolls.forEach((r, i) => { r.style.transform = `translateY(-${hm[i]}em)`; });
        }
        this.#updateLocation();
        this.#updateDate(now);
        this.draw(now);
    }

    /**
     * Ungefährer Standort aus der App ("lat,lon"), sonst null. Die Web-App kommt per Update oft
     * früher an als die App selbst: Kennt die den eigenen Schalter noch nicht, gilt der der Weltkarte.
     */
    #updateLocation() {
        this.location = null;
        if (!nativeBridge) return;
        const getter = ["getEarthLocation", "getMapLocation"].find(n => typeof nativeBridge[n] === "function");
        if (!getter) return;
        try {
            const parts = String(nativeBridge[getter]() || "").split(",");
            const [lat, lon] = parts.map(Number);
            if (parts.length === 2 && Number.isFinite(lat) && Number.isFinite(lon)) this.location = { lat, lon };
        } catch (e) { /* ältere App-Version */ }
    }

    #updateDate(d) {
        const C = EarthClock;
        const day = C.#DAYS[d.getDay()], date = `${d.getDate()}. ${C.#MONTHS[d.getMonth()]}`;
        if (this.date.dataset.text === day + date) return;
        this.date.dataset.text = day + date;
        const b = document.createElement("b");
        b.textContent = day;
        this.date.replaceChildren(b, date);
    }

    // ---- Drehen ----

    /** Kugel dreht sich beim Öffnen von Westen herein und bremst am Ziel ab. */
    #spinIn() {
        this.turn = { lon: -75, lat: 0 };
        this.#turnHome(EarthClock.#SPIN_MS, 4);
    }

    /** Zurück zur Ausgangslage, auf dem kürzesten Weg. */
    #turnHome(ms = EarthClock.#HOME_MS, power = 3) {
        const zoom = this.zoom;
        // Volle Umdrehungen bleiben stehen, sonst sprängen die Sternebenen
        const home = Math.round(this.turn.lon / 360) * 360;
        const from = { lon: this.turn.lon - home, lat: this.turn.lat };
        this.#animate(ms, t => {
            const k = Math.min(1, t / ms);
            const rest = power === 3 ? 1 - k * k * (3 - 2 * k) : Math.pow(1 - k, power);
            this.turn = { lon: home + from.lon * rest, lat: from.lat * rest };
            this.zoom = Math.pow(zoom, rest);
            if (k === 1) this.element.classList.add("landed");
            return k < 1;
        });
    }

    /** Zeichnet jeden Frame, bis `step(ms seit Start, ms seit letztem Frame)` false liefert. */
    #animate(ms, step) {
        cancelAnimationFrame(this.frame);
        boostFrameRate(Math.min(ms + 200, 10000));
        const start = performance.now();
        let last = start;
        const tick = now => {
            const more = step(Math.max(0, now - start), Math.max(0, now - last));
            last = now;
            this.draw();
            if (more) this.frame = requestAnimationFrame(tick);
        };
        this.frame = requestAnimationFrame(tick);
    }

    /**
     * Mit einem Finger auf der Kugel drehen, mit etwas Schwung beim Loslassen, mit zwei Fingern
     * zoomen. Nach ein paar Sekunden Ruhe geht es von selbst zurück. Neben der Kugel wechselt Wischen wie gewohnt den Uhr-Stil.
     */
    #enableDragging() {
        // Mitte der Finger und ihr Abstand (0 bei nur einem Finger oder der Maus)
        const point = e => {
            const [a, b] = e.touches || [e];
            if (!b) return { x: a.clientX, y: a.clientY, spread: 0 };
            return {
                x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2,
                spread: Math.max(20, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
            };
        };
        const el = this.element;
        let drag = null, moved = false;

        const start = e => {
            if (!this.gl || !this.globe) return;
            const p = point(e);
            if (p.spread) {
                // Zoomen geht überall, auch wenn der erste Finger neben der Kugel lag
                font_slider.cancelDrag();
                moved = true;
            } else {
                moved = false;
                const { left, top } = el.getBoundingClientRect(), g = this.globe;
                if (Math.hypot(p.x - left - g.cx, p.y - top - g.cy) > g.radius) return;
            }
            e.stopPropagation(); // sonst wechselt der Uhr-Stil
            cancelAnimationFrame(this.frame);
            clearTimeout(this.homeTimer);
            el.classList.add("landed");
            drag = { ...p, time: performance.now(), vx: 0, vy: 0, way: 0, boosted: 0 };
        };
        const move = e => {
            if (!drag) return;
            e.stopPropagation();
            const p = point(e), now = performance.now(), dt = Math.max(1, now - drag.time);
            const dx = p.x - drag.x, dy = p.y - drag.y;
            if (p.spread && drag.spread) {
                const [min, max] = EarthClock.#ZOOM;
                this.zoom = Math.max(min, Math.min(max, this.zoom * p.spread / drag.spread));
            }
            drag.way += Math.hypot(dx, dy);
            if (drag.way > 8) moved = true;
            // Geschwindigkeit geglättet, für den Schwung beim Loslassen
            const f = Math.min(1, dt / 50);
            drag.vx += (dx / dt - drag.vx) * f;
            drag.vy += (dy / dt - drag.vy) * f;
            Object.assign(drag, p, { time: now });
            this.#turnBy(dx, dy);
            if (now - drag.boosted > 300) { drag.boosted = now; boostFrameRate(1000); }
            // höchstens einmal pro Frame zeichnen
            cancelAnimationFrame(this.frame);
            this.frame = requestAnimationFrame(() => this.draw());
        };
        const end = e => {
            if (!drag) return;
            e.stopPropagation();
            if (e.touches && e.touches.length) {
                // Ein Finger liegt noch: ohne Sprung und ohne Schwung vom Zoomen weiterdrehen
                Object.assign(drag, point(e), { time: performance.now(), vx: 0, vy: 0 });
                return;
            }
            let { vx, vy } = drag;
            const resting = performance.now() - drag.time > 80; // Finger lag schon still
            drag = null;
            if (moved) timeout_overlay.reset(); // zählt wie ein Antippen: nicht gleich abdunkeln
            if (!resting && Math.hypot(vx, vy) > 0.05) {
                this.#animate(1500, (t, dt) => {
                    this.#turnBy(vx * dt, vy * dt);
                    const brake = Math.exp(-dt / 350);
                    vx *= brake; vy *= brake;
                    return Math.hypot(vx, vy) > 0.01;
                });
            } else if (this.turn.lon % 360 === 0 && !this.turn.lat && this.zoom === 1) {
                return;
            }
            clearTimeout(this.homeTimer);
            this.homeTimer = setTimeout(() => this.#turnHome(), EarthClock.#IDLE_MS);
        };

        el.addEventListener("touchstart", start, { passive: true });
        el.addEventListener("touchmove", move, { passive: true });
        el.addEventListener("touchend", end);
        el.addEventListener("touchcancel", end);
        el.addEventListener("mousedown", start);
        el.addEventListener("mousemove", move);
        el.addEventListener("mouseup", end);
        el.addEventListener("mouseleave", end);
        // Nach dem Drehen ist das Loslassen kein Antippen (würde die Farbe wechseln)
        el.addEventListener("click", e => { if (moved) { moved = false; e.stopImmediatePropagation(); } }, true);
    }

    /** Dreht um eine Fingerbewegung in Pixeln, sodass die Erde am Finger bleibt. */
    #turnBy(dx, dy) {
        const deg = 1 / this.globe.radius / EarthClock.#R, home = this.globe.lat;
        this.turn = {
            lon: this.turn.lon - dx * deg,
            lat: Math.max(-85, Math.min(85, home + this.turn.lat + dy * deg)) - home,
        };
    }

    // ---- WebGL ----

    /** Lädt die Texturen und baut das Programm. Ohne WebGL 2 bleibt die schlichte Kugel aus dem CSS. */
    async #load() {
        const C = EarthClock;
        try {
            const images = await Promise.all(C.#TEXTURES.map(async ({ file }) => {
                const img = new Image();
                img.src = `./src/earth/${file}.webp`;
                await img.decode();
                return img;
            }));
            const gl = this.canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false });
            if (!gl || gl.isContextLost()) return;
            const program = gl.createProgram();
            for (const [type, source] of [[gl.VERTEX_SHADER, C.#VERTEX], [gl.FRAGMENT_SHADER, C.#FRAGMENT]]) {
                const shader = gl.createShader(type);
                gl.shaderSource(shader, source);
                gl.compileShader(shader);
                if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
                gl.attachShader(program, shader);
            }
            gl.linkProgram(program);
            if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
            gl.useProgram(program);

            gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
            const p = gl.getAttribLocation(program, "p");
            gl.enableVertexAttribArray(p);
            gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);

            images.forEach((img, i) => {
                gl.activeTexture(gl.TEXTURE0 + i);
                gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
                const [inner, format] = C.#TEXTURES[i].color ? [gl.RGB8, gl.RGB] : [gl.R8, gl.RED];
                gl.texImage2D(gl.TEXTURE_2D, 0, inner, format, gl.UNSIGNED_BYTE, img);
                gl.generateMipmap(gl.TEXTURE_2D);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                gl.uniform1i(gl.getUniformLocation(program, C.#TEXTURES[i].name), i);
            });
            this.uniforms = Object.fromEntries(["centre", "radius", "view", "sun", "drift", "star", "sunAt", "moonAt", "moonView", "moonSun", "disc", "skyFov", ...C.#STARS.map(l => l.name)]
                .map(n => [n, gl.getUniformLocation(program, n)]));
            this.gl = gl;
            this.draw();
        } catch (e) {
            console.warn("Erde: WebGL nicht verfügbar", e);
        }
    }

    draw(now = new Date()) {
        const w = this.element.clientWidth, h = this.element.clientHeight;
        if (!w || !h) return; // Uhr-Stil abgewählt
        const C = EarthClock, R = C.#R;
        // Kugel ragt vom unteren Rand herein: rund drei Viertel davon sind zu sehen
        const base = Math.min(h * 0.56, w * 0.46), cx = w / 2, radius = base * this.zoom;
        // Der Standort liegt etwas über der Kugelmitte, in der Mitte des sichtbaren Teils.
        // Gezoomt wird um diesen Punkt, damit er im Bild bleibt.
        const above = Math.sin(24 * R);
        const cy = h * 0.16 + base * (1 - above) + radius * above;
        const loc = this.location;
        const lon = loc ? loc.lon : -now.getTimezoneOffset() / 4;
        const lat = loc ? Math.max(-50, Math.min(35, loc.lat - 24)) : 20;
        this.globe = { cx, cy, radius, lat };
        /** Achsen des Bildschirms (Ost, Nord, zum Betrachter), wenn man so weit gedreht hat; share = Anteil davon */
        const axes = share => {
            const la = (lat + this.turn.lat * share) * R, lo = (lon + this.turn.lon * share) * R;
            return [
                [-Math.sin(lo), Math.cos(lo), 0],
                [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)],
                [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)],
            ];
        };
        const [east, north, front] = axes(1);
        const toScreen = (lat, lon) => {
            const v = [Math.cos(lat * R) * Math.cos(lon * R), Math.cos(lat * R) * Math.sin(lon * R), Math.sin(lat * R)];
            return [east, north, front].map(a => a[0] * v[0] + a[1] * v[1] + a[2] * v[2]);
        };

        this.marker.hidden = !loc;
        if (loc) {
            const [x, y, z] = toScreen(loc.lat, loc.lon);
            this.marker.classList.toggle("behind", z < 0.05); // auf der Rückseite der Kugel
            const size = Math.round(h * 0.012) * 2; // gerade Pixelzahl, sonst wird der Punkt oval
            this.marker.style.width = this.marker.style.height = `${size}px`;
            this.marker.style.left = `${Math.round(cx + x * radius) - size / 2}px`;
            this.marker.style.top = `${Math.round(cy - y * radius) - size / 2}px`;
        }

        const gl = this.gl;
        if (!gl) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const W = Math.round(w * dpr), H = Math.round(h * dpr);
        if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
        gl.viewport(0, 0, W, H);
        const sun = WorldMapClock.sun(now);
        const u = this.uniforms;
        gl.uniform2f(u.centre, cx * dpr, H - cy * dpr);
        gl.uniform1f(u.radius, radius * dpr);
        gl.uniformMatrix3fv(u.view, false, [...east, ...north, ...front]);
        gl.uniform1f(u.drift, now.getTime() / 864e5 / 20 % 1); // einmal herum in 20 Tagen
        // Sonne und Mond sind weit weg: beim Zoomen rücken sie nur halb so stark zusammen
        const depth = Math.sqrt(this.zoom), fov = 0.8 * depth;
        const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
        const unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
        const inSky = v => {
            const flat = Math.hypot(v[0], v[1]) || 1e-6, angle = Math.acos(Math.max(-1, Math.min(1, -v[2])));
            return { angle, x: v[0] / flat, y: v[1] / flat };
        };
        const sunDir = toScreen(sun.dec, sun.lon), s = inSky(sunDir);
        gl.uniform3fv(u.sun, sunDir);
        gl.uniform2f(u.sunAt, s.x * s.angle / fov, s.y * s.angle / fov);

        /** Bildschirmachsen (rechts, oben, zum Betrachter) an einer Stelle des Himmels */
        const localAxes = (v, { angle, x, y } = inSky(v)) => {
            const away = [Math.cos(angle) * x, Math.cos(angle) * y, Math.sin(angle)], across = [-y, x, 0];
            return [away.map((a, i) => a * x - across[i] * y), away.map((a, i) => a * y + across[i] * x), v.map(a => -a)];
        };
        // Mond: Stellung und Phase sind echt, und er zeigt der Erde immer dieselbe Seite. Die Kamera
        // kreist in einigem Abstand um die Erde, deshalb dreht sich die Mondkugel beim Drehen mit.
        const over = moonOverEarth(now.getTime()), moonDir = toScreen(over.dec, over.lon), m = inSky(moonDir);
        const toEarth = moonDir.map(v => -v), pole = [0, north[2], front[2]];
        const moonNorth = unit(pole.map((v, i) => v - toEarth[i] * dot(pole, toEarth)));
        const moonAxes = [toEarth, cross(moonNorth, toEarth), moonNorth];
        const look = unit([moonDir[0], moonDir[1], moonDir[2] - C.#ORBIT]), lookAxes = localAxes(look);
        const light = localAxes(moonDir).map(a => dot(a, sunDir)); // Sonne, vom Bildschirm am Mond aus gesehen
        const lit = [0, 1, 2].map(i => lookAxes.reduce((sum, a, k) => sum + a[i] * light[k], 0));
        gl.uniform2f(u.moonAt, m.x * m.angle / fov, m.y * m.angle / fov);
        gl.uniformMatrix3fv(u.moonView, false, lookAxes.flatMap(v => moonAxes.map(a => dot(a, v))));
        gl.uniform3fv(u.moonSun, moonAxes.map(a => dot(a, lit)));
        gl.uniform1f(u.disc, h * 0.05 * depth / radius);

        for (const layer of C.#STARS) gl.uniformMatrix3fv(u[layer.name], false, axes(layer.turn).flat());
        gl.uniform3fv(u.skyFov, C.#STARS.map(layer => 0.8 * Math.pow(this.zoom, 1 - layer.zoom)));
        gl.uniform1f(u.star, h * dpr / 22);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // ---- Farben ----

    applyColorPalette() {
        settings.colorPalettes[settings.colorPaletteId].forEach((c, i) => this.element.style.setProperty(`--c${i}`, c));
    }

    applyNoPalette() {
        for (let i = 0; i < 5; i++) this.element.style.setProperty(`--c${i}`, settings.noPalette);
    }

    clockClicked() {
        if (settings.randomColorChangeEnabled) {
            app.applyRandomColorPalette();
        }
        menu_button.show();
    }
}

/**
 * Orbit: das Sonnensystem fliegt durchs Weltall, die Planeten ziehen Schweife hinter sich her
 * (src/solar/solar.js). Oben rechts die Uhr, links Wetter, Datum und Musikplayer. In der Mitte dreht
 * ein Finger die Ansicht, zwei Finger zoomen überall, Antippen fliegt zu einem Planeten. Nach ein paar
 * Sekunden Ruhe geht es von selbst zurück. Am linken und rechten Rand wechselt Wischen den Uhr-Stil.
 */
class OrbitClock {
    static #DAYS = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
    static #MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
    static #TURN_AREA = [0.27, 0.8]; // Teil der Breite, in dem ein Finger dreht statt den Stil zu wechseln
    // Der Flug ist gemächlich, dafür reichen ~33 Bilder pro Sekunde, abgedunkelt noch weniger (#74)
    static #FRAME_MS = 30;
    static #DIMMED_FRAME_MS = 66;

    constructor() {
        this.element = $id("orbit");
        this.clock = this.element.querySelector(".or-clock");
        this.date = this.element.querySelector(".or-date");
        this.weather = this.element.querySelector(".or-weather");
        this.planet = this.element.querySelector(".or-planet");
        this.started = false; // bis zum Hochlaufen stehen die Ziffern auf 0
        this.running = false;
        this.ready = false;
        this.data = null;
        this.calm = window.matchMedia("(prefers-reduced-motion: reduce)");
        const { view, tail, speed, names } = settings.orbit;
        this.scene = new SolarScene(this.element.querySelector(".or-space"), { view, tail, speed });
        this.names = names ? PLANETS.map(p => {
            const label = document.createElement("span");
            label.textContent = p.name;
            return label;
        }) : [];
        this.element.querySelector(".or-names").append(...this.names);

        const roll = k => `<span class="dg" style="color:var(--c${k})"><b>${[...Array(10).keys()].map(i => `<i>${i}</i>`).join("")}</b></span>`;
        this.clock.innerHTML = `${roll(0)}${roll(1)}<span class="colon">:</span>${roll(3)}${roll(4)}`;
        this.rolls = Array.from(this.clock.querySelectorAll(".dg b"));

        this.#enableGestures(); // vor clockClicked, damit Drehen nicht als Antippen zählt
        this.element.addEventListener("click", this.clockClicked.bind(this));
        window.addEventListener("resize", () => this.wake());
        document.addEventListener("visibilitychange", () => { if (!document.hidden) { this.updateTime(); this.wake(); } });
        this.calm.addEventListener("change", () => this.wake());
        this.player = new MediaPlayer(this.element.querySelector(".or-media"), "or");
        weather.subscribe(w => { this.data = w; this.#showWeather(); });
        this.#updateDate(new Date());
    }

    roll() {
        this.started = true;
        this.updateTime();
        // Die 3D-Szene nur vorbereiten, wenn der Stil gewählt ist, und ohne das Hochlaufen einer anderen Uhr zu stören
        if (font_slider.fontIds.includes(ORBIT_INDEX)) {
            if (font_slider.fontIds[font_slider.currentIndex] === ORBIT_INDEX) this.#setup();
            else setTimeout(() => this.#setup(), 1300);
        }
        this.element.classList.add("shown");
    }

    #setup() {
        try {
            this.ready = this.scene.setup();
        } catch (e) {
            console.warn("Orbit: WebGL nicht verfügbar", e);
        }
        this.scene.draw(); // liegt schon bereit, wenn man herüberwischt
        this.wake();
    }

    updateTime() {
        const now = new Date();
        if (this.started) {
            const hm = String(now.getHours()).padStart(2, "0") + String(now.getMinutes()).padStart(2, "0");
            this.rolls.forEach((r, i) => { r.style.transform = `translateY(-${hm[i]}em)`; });
        }
        this.#updateDate(now);
        this.#showWeather();
    }

    #updateDate(d) {
        const C = OrbitClock;
        const day = C.#DAYS[d.getDay()], date = `${d.getDate()}. ${C.#MONTHS[d.getMonth()]}`;
        if (this.date.dataset.text === day + date) return;
        this.date.dataset.text = day + date;
        const b = document.createElement("b");
        b.textContent = day;
        this.date.replaceChildren(b, ` ${date}`);
    }

    #showWeather() {
        const w = weather.forOrbit ? this.data : null;
        this.weather.hidden = !w;
        if (!w) return;
        const [icon, text] = WeatherService.describe(w.code, w.day !== false), minus = WeatherService.minus;
        this.weather.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${WeatherService.ICONS[icon]}</svg><b></b><small><span></span><span></span></small>`;
        this.weather.querySelector("b").textContent = `${minus(w.temp)}°`;
        const [first, second] = this.weather.querySelectorAll("small span");
        first.textContent = text;
        second.textContent = `${minus(w.hi)}° / ${minus(w.lo)}°`;
    }

    // ---- Ablauf ----

    /** Läuft nur, solange der Stil zu sehen ist (spart Akku bei den anderen Uhren). */
    isVisible() {
        if (document.hidden || !this.ready) return false;
        if (font_slider.isDragging) return font_slider.fontIds.includes(ORBIT_INDEX);
        return font_slider.fontIds[font_slider.currentIndex] === ORBIT_INDEX;
    }

    wake() {
        if (this.running || !this.isVisible()) return;
        this.running = true;
        let last = performance.now();
        const frame = now => {
            if (!this.isVisible()) { this.running = false; return; }
            const scene = this.scene;
            scene.step(Math.min(0.1, Math.max(0, now - last) / 1000), !this.calm.matches);
            last = now;
            scene.draw();
            this.#showNames();
            this.planet.classList.toggle("on", scene.target >= 0);
            const pause = timeout_overlay.isVisible ? OrbitClock.#DIMMED_FRAME_MS : OrbitClock.#FRAME_MS;
            if (scene.busy || font_slider.isDragging) requestAnimationFrame(frame);
            else setTimeout(() => requestAnimationFrame(frame), pause - 8);
        };
        requestAnimationFrame(frame);
    }

    /** Namen neben den Planeten. Wo sich zwei überdecken würden, bleibt nur der des größeren. */
    #showNames() {
        if (!this.names.length) return;
        const size = this.element.clientHeight * 0.034, taken = [];
        const places = this.scene.places().map((p, i) => ({ ...p, i })).sort((a, b) => PLANETS[b.i].r - PLANETS[a.i].r);
        for (const { x, y, radius, ahead, i } of places) {
            const left = x + Math.max(size / 2, radius + size / 4);
            const free = ahead && i !== this.scene.target && taken.every(t => Math.abs(t.left - left) > size * 4.2 || Math.abs(t.y - y) > size * 1.2);
            this.names[i].hidden = !free;
            if (!free) continue;
            taken.push({ left, y });
            this.names[i].style.transform = `translate(${left.toFixed(1)}px, ${y.toFixed(1)}px)`;
        }
    }

    // ---- Finger ----

    #flyTo(index) {
        this.scene.flyTo(index);
        boostFrameRate(2500);
        if (index >= 0) {
            const b = document.createElement("b");
            b.textContent = PLANETS[index].name;
            this.planet.replaceChildren(b, `Ein Umlauf dauert ${PLANETS[index].year}`);
        }
        this.wake();
    }

    #enableGestures() {
        // Mitte der Finger und ihr Abstand (0 bei nur einem Finger oder der Maus)
        const point = e => {
            const [a, b] = e.touches || [e];
            if (!b) return { x: a.clientX, y: a.clientY, spread: 0 };
            return {
                x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2,
                spread: Math.max(20, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
            };
        };
        const el = this.element;
        let drag = null, moved = false;

        const start = e => {
            const p = point(e);
            if (!p.spread) moved = false; // auch auf einem Knopf, sonst verschluckt der Klick nach dem Zoomen
            if (!this.ready || e.target.closest("button")) return;
            if (p.spread) {
                // Zoomen geht überall, auch wenn der erste Finger am Rand lag
                font_slider.cancelDrag();
                moved = true;
            } else {
                const { left, width } = el.getBoundingClientRect(), share = (p.x - left) / width;
                if (share < OrbitClock.#TURN_AREA[0] || share > OrbitClock.#TURN_AREA[1]) return;
            }
            e.stopPropagation(); // sonst wechselt der Uhr-Stil
            this.scene.touch(true);
            drag = { ...p, time: performance.now(), vx: 0, vy: 0, way: 0, boosted: 0 };
            this.wake();
        };
        const move = e => {
            if (!drag) return;
            e.stopPropagation();
            const p = point(e), now = performance.now(), dt = Math.max(1, now - drag.time);
            const dx = p.x - drag.x, dy = p.y - drag.y;
            if (p.spread && drag.spread) this.scene.zoomBy(p.spread / drag.spread);
            drag.way += Math.hypot(dx, dy);
            if (drag.way > 8) moved = true;
            // Geschwindigkeit geglättet, für den Schwung beim Loslassen
            const f = Math.min(1, dt / 50);
            drag.vx += (dx / dt - drag.vx) * f;
            drag.vy += (dy / dt - drag.vy) * f;
            Object.assign(drag, p, { time: now });
            if (moved) this.scene.turnBy(dx, dy);
            if (now - drag.boosted > 300) { drag.boosted = now; boostFrameRate(1000); }
        };
        const end = e => {
            if (!drag) return;
            e.stopPropagation();
            if (e.touches && e.touches.length) {
                // Ein Finger liegt noch: ohne Sprung und ohne Schwung vom Zoomen weiterdrehen
                Object.assign(drag, point(e), { time: performance.now(), vx: 0, vy: 0 });
                return;
            }
            this.scene.touch(false);
            if (moved) {
                timeout_overlay.reset(); // zählt wie ein Antippen: nicht gleich abdunkeln
                const resting = performance.now() - drag.time > 80; // Finger lag schon still
                if (!resting) this.scene.spin = [drag.vx * 1000, drag.vy * 1000];
                boostFrameRate(1500);
            }
            drag = null;
        };

        el.addEventListener("touchstart", start, { passive: true });
        el.addEventListener("touchmove", move, { passive: true });
        el.addEventListener("touchend", end);
        el.addEventListener("touchcancel", end);
        el.addEventListener("mousedown", start);
        el.addEventListener("mousemove", move);
        el.addEventListener("mouseup", end);
        el.addEventListener("mouseleave", end);
        el.addEventListener("wheel", e => {
            if (!this.ready) return;
            this.scene.touch(false);
            this.scene.zoomBy(Math.exp(-e.deltaY * 0.0015));
        }, { passive: true });
        // Nach dem Drehen ist das Loslassen kein Antippen (würde die Farbe wechseln). Antippen eines
        // Planeten fliegt hin, danach führt jedes Antippen daneben zurück.
        el.addEventListener("click", e => {
            if (moved) { moved = false; e.stopImmediatePropagation(); return; }
            if (!this.ready || e.target.closest("button")) return;
            const { left, top } = el.getBoundingClientRect();
            const planet = this.scene.planetAt(e.clientX - left, e.clientY - top);
            if (planet < 0 && this.scene.target < 0) return;
            e.stopImmediatePropagation();
            timeout_overlay.reset();
            if (planet !== this.scene.target) this.#flyTo(planet);
        }, true);
    }

    // ---- Farben ----

    applyColorPalette() {
        this.#color(settings.colorPalettes[settings.colorPaletteId]);
    }

    applyNoPalette() {
        this.#color(Array(5).fill(settings.noPalette));
    }

    #color(palette) {
        palette.forEach((c, i) => this.element.style.setProperty(`--c${i}`, c));
        this.scene.palette = settings.orbit.colors === "clock" ? palette.map(toRgb) : null;
    }

    clockClicked() {
        if (settings.randomColorChangeEnabled) {
            app.applyRandomColorPalette();
        }
        menu_button.show();
    }
}

/**
 * Uhr-Stil „Verspielt“. Die Ziffern stehen leicht schräg, Antippen würfelt eine neue Lage aus.
 * Rotationsmodus:
 * - "once": mit jeder Minute kippt jede Ziffer (mit kurzem Übergang) in eine neue Lage.
 * - "gradual": jede Ziffer pendelt für sich fließend hin und her.
 */
class NunitoClock extends Clock {
    static #MAX_DEG = 10;
    static #MIN_DEG = 3;             // so weit pendelt jede Ziffer mindestens über die Mitte hinaus
    static #SWING_SPEED = [1.2, 2.2]; // mittleres Tempo in Grad pro Sekunde, je Schwung zufällig
    static #ROTATIONS = ["hour-tens", "hour-ones", "dots", "minute-tens", "minute-ones"]
        .map(name => `--playful-${name}-rotation`);

    constructor() {
        super($id("nunito"));
        this.pose = NunitoClock.#ROTATIONS.map(() => 0);
        this.swings = null; // je Ziffer { from, to, start, end }, nur im Modus "gradual"
        this.running = false;
        document.addEventListener("visibilitychange", () => this.wake());
    }

    #randomPose() {
        return this.pose.map(() => getRandomNumber(-NunitoClock.#MAX_DEG, NunitoClock.#MAX_DEG));
    }

    #setPose(pose) {
        this.pose = pose;
        // Am Element statt am Dokument, damit nur diese Uhr neu berechnet wird
        pose.forEach((deg, i) => this.element.style.setProperty(NunitoClock.#ROTATIONS[i], `${deg.toFixed(3)}deg`));
    }

    /**
     * Sofort eine neue Lage (Start, Antippen und Minutenwechsel). Im Modus "gradual" pendelt es
     * nach `hold` Millisekunden von dort weiter, so lange läuft der Übergang bzw. das Hochlaufen.
     */
    applyRandomRotation(hold = 1100) {
        this.element.classList.remove("drifting");
        this.#setPose(this.#randomPose());
        this.swings = null;
        if (settings.rotationMode !== "gradual") return;
        const start = Date.now() + hold;
        this.swings = this.pose.map(deg => this.#nextSwing(deg, start));
        this.element.classList.add("gradual");
        this.wake();
    }

    /** Der nächste Schwung geht immer auf die andere Seite, unterschiedlich weit und schnell */
    #nextSwing(from, start) {
        const { random } = Math;
        const side = from === 0 ? (random() < 0.5 ? -1 : 1) : -Math.sign(from);
        const to = side * (NunitoClock.#MIN_DEG + random() * (NunitoClock.#MAX_DEG - NunitoClock.#MIN_DEG));
        const [slow, fast] = NunitoClock.#SWING_SPEED;
        const seconds = Math.abs(to - from) / (slow + random() * (fast - slow));
        return { from, to, start, end: start + seconds * 1000 };
    }

    /** Lage zum Zeitpunkt `now`; sanft anfahren und abbremsen, damit das Umkehren nicht ruckt */
    #swingTo(now) {
        return this.swings.map((swing, i) => {
            if (now >= swing.end) swing = this.swings[i] = this.#nextSwing(swing.to, now);
            const p = Math.max(0, (now - swing.start) / (swing.end - swing.start));
            return swing.from + (swing.to - swing.from) * (1 - Math.cos(Math.PI * p)) / 2;
        });
    }

    /** Läuft nur, solange die Uhr zu sehen ist */
    isVisible() {
        if (document.hidden) return false;
        if (font_slider.isDragging) return true;
        return font_slider.fontIds[font_slider.currentIndex] === NUNITO_INDEX;
    }

    wake() {
        if (this.running || !this.swings || !this.isVisible()) return;
        this.running = true;
        const frame = () => {
            if (!this.swings || !this.isVisible()) { this.running = false; return; }
            const now = Date.now();
            if (now >= this.swings[0].start) {
                this.element.classList.add("drifting");
                this.#setPose(this.#swingTo(now));
            }
            setTimeout(() => requestAnimationFrame(frame), IDLE_FRAME_MS);
        };
        requestAnimationFrame(frame);
    }

    clockClicked() {
        if (settings.randomColorChangeEnabled) {
            app.applyRandomColorPalette();
        }
        if (settings.randomRotationChangeEnabled) {
            this.applyRandomRotation();
        }
        menu_button.show();
    }
}

/**
 * Dezenter Menü-Button oben links, führt ins Hauptmenü der App. Beim Öffnen des Standby
 * sofort sichtbar und nach ca. 3 Sekunden mit einem Tipp-Puls ausgeblendet, danach erscheint er nach Antippen der Uhr.
 */
class MenuButton {
    static #HINT_KEY = "standbyscreen-close-hint-seen";

    constructor(element, hint) {
        this.element = element;
        this.hint = hint;
        this.timeout = null;
        // Ältere App-Versionen (Web-Update kam vor dem App-Update) können nur schließen
        this.opensMenu = !nativeBridge || typeof nativeBridge.openMenu === "function";
        if (!this.opensMenu) {
            this.element.querySelector("span").textContent = "Schließen";
            this.element.setAttribute("aria-label", "Standby schließen");
            this.hint.textContent = "Bildschirm antippen holt „Schließen“ zurück";
        }
        this.element.addEventListener("click", (e) => {
            e.stopPropagation();
            if (!nativeBridge) return;
            if (this.opensMenu) nativeBridge.openMenu();
            else nativeBridge.close();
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
            firstTime = !localStorage.getItem(MenuButton.#HINT_KEY);
            if (firstTime) localStorage.setItem(MenuButton.#HINT_KEY, "1");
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

/**
 * Ladebalken-Uhr (#45, Entwurf „C3“): zwei Balken laden sich am Bildschirmrand auf, gleichmäßig
 * verteilt wie Variante B der Analoguhr (12 oben Mitte, 3 und 9 an den kurzen Seiten).
 * Außen die Stunde (Verlauf über die ersten drei Palettenfarben), innen die Minute.
 * In der Mitte 7-Segment-Ziffern, jede in ihrer Palettenfarbe wie bei Nunito, Sekunden oben rechts.
 *
 * Ebenen: Spur und Striche als SVG (einmal gezeichnet), die beiden Balken auf einem Canvas
 * (pro Frame nur zwei Linien), die Ziffern als SVG, das sich nur ändert, wenn eine Ziffer wechselt.
 */
class LoadbarClock {
    static #ROLL_MS = 1000; // Hochlaufen beim Öffnen, wie die anderen Uhren
    static #SEGMENTS = { 0: "abcdef", 1: "bc", 2: "abged", 3: "abgcd", 4: "fgbc", 5: "afgcd", 6: "afgedc", 7: "abc", 8: "abcdefg", 9: "abcdfg" };

    constructor() {
        this.element = $id("loadbar");
        this.face = this.element.querySelector(".lb-face");
        this.canvas = this.element.querySelector(".lb-bars");
        this.digitsSvg = this.element.querySelector(".lb-digits");
        this.ctx = this.canvas.getContext("2d");
        this.running = false;
        this.rollStart = null;
        this.started = false; // bis zum Hochlaufen stehen Balken und Ziffern auf 0
        this.size = null;
        this.palette = null;
        this.shown = [];

        this.element.addEventListener("click", this.clockClicked.bind(this));
        window.addEventListener("resize", () => { this.build(); this.wake(); });
        document.addEventListener("visibilitychange", () => this.wake());
        this.build();
    }

    /**
     * Abgerundetes Rechteck, um `ins` vom Rand eingerückt. f = Anteil am Umfang
     * (0 = oben Mitte, im Uhrzeigersinn, gleichmäßig nach Weglänge).
     * at(f) liefert Punkt und Normale nach innen.
     */
    #frame(w, h, ins, radius) {
        const x0 = ins, y0 = ins, x1 = w - ins, y1 = h - ins, r = Math.max(4, radius - ins), cx = w / 2;
        const segs = [
            ["L", cx, y0, x1 - r, y0], ["A", x1 - r, y0 + r, -Math.PI / 2],
            ["L", x1, y0 + r, x1, y1 - r], ["A", x1 - r, y1 - r, 0],
            ["L", x1 - r, y1, x0 + r, y1], ["A", x0 + r, y1 - r, Math.PI / 2],
            ["L", x0, y1 - r, x0, y0 + r], ["A", x0 + r, y0 + r, Math.PI],
            ["L", x0 + r, y0, cx, y0],
        ];
        const lens = segs.map(s => s[0] === "L" ? Math.hypot(s[3] - s[1], s[4] - s[2]) : Math.PI * r / 2);
        const L = lens.reduce((a, b) => a + b, 0);
        const at = f => {
            let d = (((f % 1) + 1) % 1) * L;
            for (let i = 0; i < segs.length; i++) {
                const s = segs[i];
                if (d <= lens[i] || i === segs.length - 1) {
                    const t = lens[i] ? Math.min(1, d / lens[i]) : 0;
                    if (s[0] === "L") {
                        const dx = (s[3] - s[1]) / (lens[i] || 1), dy = (s[4] - s[2]) / (lens[i] || 1);
                        return [s[1] + (s[3] - s[1]) * t, s[2] + (s[4] - s[2]) * t, -dy, dx];
                    }
                    const a = s[3] + t * Math.PI / 2, nx = Math.cos(a), ny = Math.sin(a);
                    return [s[1] + nx * r, s[2] + ny * r, -nx, -ny];
                }
                d -= lens[i];
            }
        };
        let d = `M${cx} ${y0}`;
        const path = new Path2D();
        path.moveTo(cx, y0);
        segs.forEach(s => {
            if (s[0] === "L") { path.lineTo(s[3], s[4]); d += `L${s[3]} ${s[4]}`; }
            else {
                path.arc(s[1], s[2], r, s[3], s[3] + Math.PI / 2);
                const e = s[3] + Math.PI / 2;
                d += `A${r} ${r} 0 0 1 ${s[1] + Math.cos(e) * r} ${s[2] + Math.sin(e) * r}`;
            }
        });
        return { at, path, d: d + "Z", L };
    }

    /** 7-Segment-Ziffer als sieben Polygone, links oben bei (x, y) */
    #digit(x, y, w, h, t, cls) {
        const g = t * .18, hh = h / 2, pts = a => a.map(p => p.map(v => v.toFixed(1)).join(",")).join(" ");
        const H = (px, py, len) => pts([[px + g, py], [px + t / 2 + g, py - t / 2], [px + len - t / 2 - g, py - t / 2], [px + len - g, py], [px + len - t / 2 - g, py + t / 2], [px + t / 2 + g, py + t / 2]]);
        const V = (px, py, len) => pts([[px, py + g], [px + t / 2, py + t / 2 + g], [px + t / 2, py + len - t / 2 - g], [px, py + len - g], [px - t / 2, py + len - t / 2 - g], [px - t / 2, py + t / 2 + g]]);
        const parts = { a: H(0, 0, w), b: V(w, 0, hh), c: V(w, hh, hh), d: H(0, h, w), e: V(0, hh, hh), f: V(0, 0, hh), g: H(0, hh, w) };
        const skew = .08; // leichte Schräglage wie bei einem Wecker
        return `<g class="${cls}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) matrix(1 0 ${-skew} 1 ${(skew * h / 2).toFixed(1)} 0)">`
            + Object.entries(parts).map(([k, p]) => `<polygon data-s="${k}" points="${p}"/>`).join("") + `</g>`;
    }

    /** Alles Statische passend zur Bildschirmgröße zeichnen (einmal, und beim Drehen des Geräts) */
    build() {
        const w = this.element.clientWidth || window.innerWidth;
        const h = this.element.clientHeight || window.innerHeight;
        if (!w || !h || (this.size && this.size.w === w && this.size.h === h)) return;
        this.size = { w, h };
        const u = h / 900, R = 110 * u;
        this.u = u;
        this.outer = this.#frame(w, h, 30 * u, R);
        this.inner = this.#frame(w, h, 62 * u, R);

        // Spur der Balken und Striche (Minuten klein, alle 5 Minuten groß)
        let s = `<path class="lb-track" d="${this.outer.d}" stroke-width="${(18 * u).toFixed(2)}"/>`
            + `<path class="lb-track inner" d="${this.inner.d}" stroke-width="${(7 * u).toFixed(2)}"/>`;
        for (let i = 0; i < 60; i++) {
            const major = i % 5 === 0, [x, y, nx, ny] = this.inner.at(i / 60), a = 18 * u, b = (major ? 52 : 34) * u;
            s += `<line class="${major ? "major" : "minor"}" x1="${(x + nx * a).toFixed(1)}" y1="${(y + ny * a).toFixed(1)}" x2="${(x + nx * b).toFixed(1)}" y2="${(y + ny * b).toFixed(1)}" stroke-width="${((major ? 7 : 3) * u).toFixed(2)}"/>`;
        }
        this.face.setAttribute("viewBox", `0 0 ${w} ${h}`);
        this.face.innerHTML = s;

        // Ziffern: HH:MM groß, Sekunden klein oben rechts; bei schmalen Bildschirmen kleiner
        const k = Math.min(1, (w - 260 * u) / (978 * u)) * u;
        const dh = 290 * k, dw = 145 * k, t = 28 * k, gp = 44 * k, colw = 58 * k, sw = 62 * k, sg = 20 * k, sh = 126 * k;
        const total = 4 * dw + 3 * gp + colw + 64 * k + 2 * sw + sg;
        let x = w / 2 - total / 2, y = h / 2 - dh / 2, d = "";
        for (let i = 0; i < 4; i++) {
            d += this.#digit(x, y, dw, dh, t, `lb-d lb-d${i}`);
            x += dw + gp;
            if (i === 1) {
                [.3, .7].forEach(f => { d += `<circle class="lb-colon" cx="${(x + colw / 2 - gp / 2 - 6 * k).toFixed(1)}" cy="${(y + dh * f).toFixed(1)}" r="${(t * .55).toFixed(1)}"/>`; });
                x += colw;
            }
        }
        x += 64 * k - gp;
        for (let i = 0; i < 2; i++) d += this.#digit(x + i * (sw + sg), y, sw, sh, 13 * k, "lb-d lb-sec");
        this.digitsSvg.setAttribute("viewBox", `0 0 ${w} ${h}`);
        this.digitsSvg.innerHTML = d;
        this.digitGroups = Array.from(this.digitsSvg.querySelectorAll(".lb-d")).map(g => Array.from(g.children));
        this.shown = [];

        const dpr = Math.min(window.devicePixelRatio || 1, 3);
        this.canvas.width = Math.round(w * dpr);
        this.canvas.height = Math.round(h * dpr);
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        this.#makeStyles();
        this.draw(this.#rolled(performance.now()));
    }

    /** Farben der Balken (Verlauf außen über die ersten drei Palettenfarben) */
    #makeStyles() {
        if (!this.size) return;
        const p = this.palette || Array(5).fill(settings.noPalette);
        const { w, h } = this.size;
        if (typeof this.ctx.createConicGradient === "function") {
            const g = this.ctx.createConicGradient(-Math.PI / 2, w / 2, h / 2);
            g.addColorStop(0, p[0]); g.addColorStop(.49, p[1]); g.addColorStop(.98, p[2]); g.addColorStop(1, p[2]);
            this.outerStyle = g;
        } else {
            this.outerStyle = p[1];
        }
        this.innerStyle = p[4];
    }

    /** Uhrzeit: Ziffern und Anteile [Stunde, Minute] einer Runde */
    #now() {
        const d = new Date();
        const s = d.getSeconds() + d.getMilliseconds() / 1000;
        const m = d.getMinutes() + s / 60;
        return { H: d.getHours(), M: d.getMinutes(), S: d.getSeconds(), hour: m / 60, minute: s / 60 };
    }

    #rolled(t) {
        const n = this.#now();
        if (!this.started) return { H: 0, M: 0, S: 0, hour: 0, minute: 0 };
        if (this.rollStart === null) return n;
        const p = Math.max(0, Math.min(1, (t - this.rollStart) / LoadbarClock.#ROLL_MS));
        if (p >= 1) { this.rollStart = null; return n; }
        const e = 1 - (1 - p) ** 3;
        return { H: Math.floor(n.H * e), M: Math.floor(n.M * e), S: Math.floor(n.S * e), hour: n.hour * e, minute: n.minute * e };
    }

    #bar(frame, f, width, style) {
        if (f <= 1e-5) return;
        const ctx = this.ctx;
        ctx.lineWidth = width;
        ctx.strokeStyle = style;
        ctx.setLineDash([f * frame.L, frame.L * 2]);
        ctx.stroke(frame.path);
    }

    draw(n) {
        if (!this.size) return;
        const ctx = this.ctx, u = this.u;
        ctx.clearRect(0, 0, this.size.w, this.size.h);
        ctx.lineCap = "butt";
        this.#bar(this.outer, n.hour, 18 * u, this.outerStyle);
        ctx.lineCap = "round";
        this.#bar(this.inner, n.minute, 7 * u, this.innerStyle);

        // Ziffern nur anfassen, wenn sich eine ändert
        const pad = v => String(v).padStart(2, "0");
        const str = pad(n.H) + pad(n.M) + pad(n.S);
        for (let i = 0; i < 6; i++) {
            if (this.shown[i] === str[i]) continue;
            this.shown[i] = str[i];
            const on = LoadbarClock.#SEGMENTS[str[i]];
            this.digitGroups[i].forEach(p => p.classList.toggle("on", on.includes(p.dataset.s)));
        }
    }

    /** Läuft nur, solange die Ladebalken-Uhr zu sehen ist (spart Akku bei den anderen Uhren). */
    isVisible() {
        if (document.hidden) return false;
        if (font_slider.isDragging) return font_slider.fontIds.includes(LOADBAR_INDEX);
        return font_slider.fontIds[font_slider.currentIndex] === LOADBAR_INDEX;
    }

    wake() {
        if (this.running || !this.isVisible()) return;
        this.running = true;
        const frame = t => {
            if (!this.isVisible()) { this.running = false; return; }
            this.draw(this.#rolled(t));
            // Beim Hochlaufen und Wischen jedes Frame, sonst sparsam
            if (this.rollStart !== null || font_slider.isDragging) requestAnimationFrame(frame);
            else setTimeout(() => requestAnimationFrame(frame), IDLE_FRAME_MS);
        };
        requestAnimationFrame(frame);
    }

    /** Beim Öffnen: Balken laufen von 12 Uhr auf den aktuellen Stand, Ziffern zählen von 0 hoch */
    roll() {
        this.started = true;
        this.rollStart = performance.now();
        this.draw(this.#rolled(this.rollStart));
        this.wake();
    }

    updateTime() { /* läuft selbst per requestAnimationFrame */ }

    applyColorPalette() {
        this.#color(settings.colorPalettes[settings.colorPaletteId]);
    }

    applyNoPalette() {
        this.#color(null);
    }

    #color(palette) {
        this.palette = palette;
        for (let i = 0; i < 5; i++) {
            if (palette) this.element.style.setProperty(`--c${i}`, palette[i]);
            else this.element.style.removeProperty(`--c${i}`);
        }
        this.element.classList.toggle("no-palette", !palette);
        this.#makeStyles();
        if (!this.running && this.size) this.draw(this.#rolled(performance.now()));
    }

    clockClicked() {
        if (settings.randomColorChangeEnabled) {
            app.applyRandomColorPalette();
        }
        menu_button.show();
    }
}

/**
 * Foto-Ansicht (#49, Entwurf A). Links eine Diashow der Fotos, die in der App ausgewählt wurden
 * (die App liefert sie verkleinert unter /photos/), rechts Datum, Uhr in den Palettenfarben und
 * bis zu drei Benachrichtigungen. Was von einer Benachrichtigung zu sehen ist (nur Anzahl,
 * Absender, mit Text), entscheidet schon die App; hier wird nur angezeigt.
 * Jedes Bild wird vor dem Wechsel fertig dekodiert, das Überblenden selbst ist reines CSS
 * (opacity), so ruckelt nichts und das Display behält seine volle Bildrate.
 */
class PhotoClock {
    static #HOLD_MS = 10000; // so lange bleibt ein Bild stehen
    static #MAX_NOTES = 3;
    static #DAY_NAMES = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
    static #MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

    constructor() {
        this.element = $id("photos");
        this.frame = this.element.querySelector(".ph-frame");
        this.imgs = Array.from(this.element.querySelectorAll(".ph-img"));
        this.empty = this.element.querySelector(".ph-empty");
        this.date = this.element.querySelector(".ph-date");
        this.clock = this.element.querySelector(".ph-clock");
        this.notes = this.element.querySelector(".ph-notes");
        this.started = false; // bis zum Hochlaufen stehen die Ziffern auf 0
        this.front = 0;       // welches der beiden <img> gerade zu sehen ist
        this.queue = [];      // noch nicht gezeigte Fotos dieser Runde (zufällige Reihenfolge)
        this.current = null;
        this.timer = null;
        this.notesData = [];

        const roll = k => `<span class="dg" style="color:var(--c${k})"><b>${[...Array(10).keys()].map(i => `<i>${i}</i>`).join("")}</b></span>`;
        this.clock.innerHTML = `${roll(0)}${roll(1)}<span class="colon">:</span>${roll(3)}${roll(4)}`;
        this.rolls = Array.from(this.clock.querySelectorAll(".dg b"));

        this.element.addEventListener("click", this.clockClicked.bind(this));
        document.addEventListener("visibilitychange", () => { if (!document.hidden) { this.updateTime(); this.wake(); } });
        // Die App meldet neue oder weggewischte Benachrichtigungen sofort
        window.onNotificationsChanged = () => this.updateNotes();
        this.updateDate(new Date());
        this.player = this.element.querySelector(".ph-media");
        // Mit Player ist Platz für eine Benachrichtigung weniger
        new MediaPlayer(this.player, "ph", () => this.updateNotes());
        this.updateNotes();
        this.next(true); // erstes Foto schon vor dem Hochlaufen bereitlegen
    }

    /** Beim Öffnen: Ziffern laufen von 0 hoch, Datum und Benachrichtigungen blenden ein */
    roll() {
        this.started = true;
        this.element.classList.add("shown");
        this.updateTime();
        this.wake();
    }

    updateTime() {
        const now = new Date();
        this.updateDate(now);
        if (this.started) {
            const hm = String(now.getHours()).padStart(2, "0") + String(now.getMinutes()).padStart(2, "0");
            this.rolls.forEach((r, i) => { r.style.transform = `translateY(-${hm[i]}em)`; });
        }
        this.updateNotes();
    }

    updateDate(d) {
        const C = PhotoClock;
        this.date.textContent = `${C.#DAY_NAMES[d.getDay()]}, ${d.getDate()}. ${C.#MONTHS[d.getMonth()]}`;
    }

    // ---- Diashow ----

    /** Nur wechseln, solange die Foto-Ansicht zu sehen ist (spart Akku bei den anderen Uhren). */
    isVisible() {
        if (document.hidden) return false;
        if (font_slider.isDragging) return font_slider.fontIds.includes(PHOTOS_INDEX);
        return font_slider.fontIds[font_slider.currentIndex] === PHOTOS_INDEX;
    }

    wake() {
        if (this.timer || !this.isVisible()) return;
        this.timer = setTimeout(() => { this.timer = null; this.next(false); }, PhotoClock.#HOLD_MS);
    }

    #photos() {
        if (!nativeBridge || typeof nativeBridge.getPhotos !== "function") return [];
        try {
            const list = JSON.parse(nativeBridge.getPhotos() || "[]");
            return Array.isArray(list) ? list.filter(u => typeof u === "string" && u.startsWith("/photos/")) : [];
        } catch (e) { return []; }
    }

    /** Nächstes Foto: jede Runde in neuer zufälliger Reihenfolge, ohne direkte Wiederholung. */
    #pick(list) {
        this.queue = this.queue.filter(u => list.includes(u));
        if (this.queue.length === 0) {
            this.queue = list.slice();
            for (let i = this.queue.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]];
            }
            if (this.queue.length > 1 && this.queue[0] === this.current) this.queue.push(this.queue.shift());
        }
        return this.queue.shift();
    }

    next(first) {
        // Die Liste jedes Mal neu holen: neue Fotos aus der App erscheinen ohne Neuladen
        const list = this.#photos();
        this.empty.hidden = list.length > 0;
        if (list.length === 0) {
            this.imgs.forEach(img => { img.classList.remove("on"); img.removeAttribute("src"); });
            this.current = null;
            this.wake();
            return;
        }
        if (!this.isVisible() && !first) return; // weiter geht es beim nächsten wake()
        const url = this.#pick(list);
        if (url === this.current && this.imgs[this.front].classList.contains("on")) { this.wake(); return; }
        const back = this.imgs[1 - this.front];
        back.src = url;
        const show = () => {
            boostFrameRate(1900); // Überblenden dauert 1,6 s
            this.imgs[this.front].classList.remove("on");
            back.classList.add("on");
            this.front = 1 - this.front;
            this.current = url;
            this.wake();
        };
        // Erst fertig dekodieren, dann überblenden: kein Ruckeln während des Wechsels
        (back.decode ? back.decode() : Promise.resolve()).then(show).catch(() => {
            // Bild kaputt oder gelöscht: beim nächsten Mal ein anderes
            this.queue = this.queue.filter(u => u !== url);
            this.wake();
        });
    }

    // ---- Benachrichtigungen ----

    updateNotes() {
        let data = null;
        if (nativeBridge && typeof nativeBridge.getNotifications === "function") {
            try { data = JSON.parse(nativeBridge.getNotifications() || "null"); } catch (e) { data = null; }
        }
        this.notes.replaceChildren();
        if (!data || data.mode === 0) return; // Browser, alte App oder in der App ausgeschaltet
        if (!data.access) {
            this.notes.append(this.#quiet("Benachrichtigungszugriff in der App erlauben"));
            return;
        }
        const max = this.player && !this.player.hidden ? PhotoClock.#MAX_NOTES - 1 : PhotoClock.#MAX_NOTES;
        const items = Array.isArray(data.items) ? data.items.slice(0, max) : [];
        if (items.length === 0) {
            this.notes.append(this.#quiet("Keine neuen Benachrichtigungen"));
            return;
        }
        items.forEach(n => this.notes.append(this.#card(n)));
    }

    #quiet(text) {
        const p = document.createElement("div");
        p.className = "ph-quiet";
        p.textContent = text;
        return p;
    }

    /** Karte: App-Symbol, Titel, Zeit und (falls erlaubt) Text. Alles als Text, nie als HTML. */
    #card(n) {
        const card = document.createElement("div");
        card.className = "ph-note";
        if (typeof n.icon === "string" && n.icon.startsWith("data:image/")) {
            const img = document.createElement("img");
            img.src = n.icon;
            img.alt = "";
            card.append(img);
        } else {
            const i = document.createElement("i");
            i.className = "ph-icon";
            card.append(i);
        }
        const txt = document.createElement("div");
        txt.className = "ph-txt";
        const b = document.createElement("b");
        b.textContent = String(n.title || "");
        const em = document.createElement("em");
        em.textContent = PhotoClock.#ago(n.when);
        const span = document.createElement("span");
        span.textContent = String(n.text || "");
        txt.append(b, em, span);
        card.append(txt);
        return card;
    }

    static #ago(when) {
        if (!Number.isFinite(when)) return "";
        const min = Math.floor((Date.now() - when) / 60000);
        if (min < 1) return "jetzt";
        if (min < 60) return `vor ${min} Min.`;
        const d = new Date(when), now = new Date();
        if (min < 6 * 60 || d.toDateString() === now.toDateString()) {
            const h = Math.floor(min / 60);
            return min < 6 * 60 ? `vor ${h} Std.` : `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
        }
        return `${d.getDate()}.${d.getMonth() + 1}.`;
    }

    // ---- Farben: Ziffern je eine Palettenfarbe, Doppelpunkt und Datum in der Akzentfarbe ----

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
        menu_button.show();
    }
}

/**
 * Akkustand: in der App von Android, im Browser über die Battery-API (falls vorhanden).
 * Ruft cb mit {level, charging} oder null auf.
 */
function readBattery(cb) {
    if (nativeBridge && typeof nativeBridge.getBattery === "function") {
        let info = null;
        try { info = JSON.parse(nativeBridge.getBattery() || "null"); } catch (e) { /* ältere App */ }
        cb(info);
    } else if (navigator.getBattery) {
        navigator.getBattery()
            .then(b => cb({ level: Math.round(b.level * 100), charging: b.charging }))
            .catch(() => cb(null));
    } else {
        cb(null);
    }
}

/**
 * Gemeinsamer Wetterdienst für Kalender, Himmel und Orbit. Daten von Open-Meteo (ohne Konto) mit
 * dem ungefähren Standort aus der App, alle 30 Minuten neu, dazwischen aus dem Speicher.
 * Ohne Standort (Wetter in der App aus oder nicht erlaubt) bekommen die Uhren null.
 * Geladen wird nur, wenn Kalender, Himmel oder Orbit unter den gewählten Uhr-Stilen sind.
 */
class WeatherService {
    static #KEY = "standbyscreen-weather-v2";
    static #MAX_AGE = 30 * 60 * 1000;
    static #OFFLINE_AGE = 3 * 3600 * 1000; // offline: bis 3 Stunden altes Wetter
    static ICONS = {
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
        this.listeners = [];
        this.data = null;
        this.loading = false;
    }

    subscribe(fn) {
        this.listeners.push(fn);
        fn(this.data);
    }

    #emit(d) {
        this.data = d;
        this.listeners.forEach(fn => fn(d));
    }

    /** Standort aus der App als {lat, lon}; Kalender, Himmel und Orbit haben je einen eigenen Schalter. */
    static #read(fn) {
        if (!nativeBridge || typeof nativeBridge[fn] !== "function") return null;
        try {
            const [lat, lon] = String(nativeBridge[fn]() || "").split(",").map(Number);
            return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
        } catch (e) { return null; }
    }

    /** Wetter im Kalender eingeschaltet (und Standort bekannt)? */
    get forCalendar() { return font_slider.fontIds.includes(CALENDAR_INDEX) && !!WeatherService.#read("getLocation"); }

    /**
     * Standort für den Stil „Himmel“. Die Web-App kommt per Update oft früher an als die App selbst:
     * Kennt die installierte App den eigenen Schalter noch nicht, gilt der Wetter-Schalter des Kalenders.
     */
    static #styleLocation() {
        const own = nativeBridge && typeof nativeBridge.getWeatherLocation === "function";
        return WeatherService.#read(own ? "getWeatherLocation" : "getLocation");
    }

    /** Wetter im Stil „Himmel“ eingeschaltet (und Standort bekannt)? */
    get forStyle() { return !!this.styleLocation; }

    /** Standort für den Stil „Himmel“, null wenn er abgewählt oder der Standort aus ist */
    get styleLocation() { return font_slider.fontIds.includes(WEATHER_INDEX) ? WeatherService.#styleLocation() : null; }

    /** Standort für den Stil „Orbit“. Kennt die installierte App den Schalter noch nicht, gelten die der anderen Stile. */
    static #orbitLocation() {
        const own = nativeBridge && typeof nativeBridge.getOrbitLocation === "function";
        return own ? WeatherService.#read("getOrbitLocation") : WeatherService.#styleLocation() || WeatherService.#read("getLocation");
    }

    /** Wetter im Stil „Orbit“ eingeschaltet (und Standort bekannt)? */
    get forOrbit() { return font_slider.fontIds.includes(ORBIT_INDEX) && !!WeatherService.#orbitLocation(); }

    #location() {
        return (font_slider.fontIds.includes(CALENDAR_INDEX) ? WeatherService.#read("getLocation") : null)
            || (font_slider.fontIds.includes(WEATHER_INDEX) ? WeatherService.#styleLocation() : null)
            || (font_slider.fontIds.includes(ORBIT_INDEX) ? WeatherService.#orbitLocation() : null);
    }

    #readCache() {
        try { return JSON.parse(localStorage.getItem(WeatherService.#KEY) || "null"); } catch (e) { return null; }
    }

    /** Gespeichertes Wetter nur, solange es nicht zu alt ist und von heute stammt */
    #usable(c, maxAge) {
        return c && Date.now() - c.time < maxAge && c.date === WeatherService.today();
    }

    static today() {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }

    refresh() {
        if (this.loading) return;
        const loc = this.#location();
        if (!loc) { if (this.data) this.#emit(null); return; }
        const cache = this.#readCache();
        if (this.#usable(cache, WeatherService.#MAX_AGE)) {
            if (!this.data || this.data.time !== cache.time) this.#emit(cache);
            return;
        }

        this.loading = true;
        const url = "https://api.open-meteo.com/v1/forecast"
            + `?latitude=${loc.lat.toFixed(2)}&longitude=${loc.lon.toFixed(2)}`
            + "&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m"
            + "&hourly=temperature_2m,weather_code,is_day,precipitation_probability"
            + "&daily=temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max"
            + "&timezone=auto&forecast_days=1";
        fetch(url)
            .then(r => r.ok ? r.json() : Promise.reject(r.status))
            .then(j => {
                const round = v => Number.isFinite(v) ? Math.round(v) : null;
                const clock = t => typeof t === "string" ? t.slice(11, 16) : "";
                const h = j.hourly || {};
                const hours = (h.time || []).map((t, i) => ({
                    h: Number(String(t).slice(11, 13)),
                    temp: round(h.temperature_2m?.[i]),
                    code: h.weather_code?.[i],
                    day: h.is_day?.[i] === 1,
                    rain: round(h.precipitation_probability?.[i]),
                })).filter(x => Number.isFinite(x.h) && Number.isFinite(x.temp));
                const data = {
                    time: Date.now(),
                    date: String(j.daily?.time?.[0] || WeatherService.today()),
                    temp: round(j.current.temperature_2m),
                    feels: round(j.current.apparent_temperature),
                    code: j.current.weather_code,
                    day: j.current.is_day === 1,
                    wind: round(j.current.wind_speed_10m),
                    hi: round(j.daily.temperature_2m_max[0]),
                    lo: round(j.daily.temperature_2m_min[0]),
                    rain: round(j.daily.precipitation_probability_max?.[0]),
                    sunrise: clock(j.daily.sunrise?.[0]),
                    sunset: clock(j.daily.sunset?.[0]),
                    hours,
                };
                if (![data.temp, data.code, data.hi, data.lo].every(Number.isFinite)) throw new Error("Wetterdaten unvollständig");
                try { localStorage.setItem(WeatherService.#KEY, JSON.stringify(data)); } catch (e) { /* egal */ }
                this.#emit(data);
            })
            .catch(() => {
                const c = this.#readCache();
                this.#emit(this.#usable(c, WeatherService.#OFFLINE_AGE) ? c : null);
            })
            .finally(() => { this.loading = false; });
    }

    /** WMO-Wettercode -> Symbol und Beschreibung */
    static describe(code, day) {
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

    /** Echtes Minuszeichen statt Bindestrich */
    static minus(v) { return String(v).replace("-", "−"); }
}

/**
 * Laufende Musik aus der App (#63). Die App meldet jeden Wechsel (Titel, Play/Pause, Ende)
 * über window.onMediaChanged; die Uhren melden sich mit subscribe() an und bekommen dann die
 * Daten ({title, artist, app, art, playing, canPrev, canNext}) oder null, wenn nichts läuft.
 */
class MediaInfo {
    constructor() {
        this.listeners = [];
        this.data = null;
        window.onMediaChanged = () => this.refresh();
        this.refresh();
    }

    subscribe(fn) {
        this.listeners.push(fn);
        fn(this.data);
    }

    refresh() {
        let d = null;
        if (nativeBridge && typeof nativeBridge.getMedia === "function") {
            try { d = JSON.parse(nativeBridge.getMedia() || "null"); } catch (e) { d = null; }
        }
        this.data = d && d.active && d.title ? d : null;
        this.listeners.forEach(fn => fn(this.data));
    }

    action(what) {
        if (!nativeBridge || typeof nativeBridge.mediaAction !== "function") return;
        try { nativeBridge.mediaAction(what); } catch (e) { /* ältere App-Version */ }
    }

    /** Zeile „♪ Titel · Interpret“ für Kalender und Weltkarte: nur solange wirklich etwas spielt. */
    static showLine(el, d) {
        const on = !!(d && d.playing);
        el.hidden = !on;
        if (!on) return;
        el.querySelector(".np-title").textContent = String(d.title || "");
        el.querySelector(".np-artist").textContent = String(d.artist || "");
    }
}

/**
 * Musikplayer mit Cover, Titel, Interpret und Steuerung für Galerie und Orbit (#63), nur zu sehen,
 * wenn etwas läuft. prefix = Anfang der Klassennamen im HTML, onToggle kommt beim Ein- und Ausblenden.
 */
class MediaPlayer {
    constructor(element, prefix, onToggle = () => {}) {
        this.element = element;
        this.onToggle = onToggle;
        this.art = element.querySelector(`.${prefix}-art`);
        this.artEmpty = element.querySelector(`.${prefix}-art-empty`);
        this.title = element.querySelector(`.${prefix}-mtxt b`);
        this.artist = element.querySelector(`.${prefix}-mtxt span`);
        this.buttons = {};
        element.querySelectorAll("button").forEach(b => {
            this.buttons[b.dataset.action] = b;
            b.addEventListener("click", e => {
                // Kein Farbwechsel und kein Menü-Button, nur die Abdunklung zurücksetzen
                e.stopPropagation();
                timeout_overlay.reset();
                const what = b.dataset.action;
                // Play/Pause sofort umschalten, die App bestätigt kurz danach
                if (what === "toggle") element.classList.toggle("playing");
                media.action(what);
            });
        });
        media.subscribe(d => this.#show(d));
    }

    #show(d) {
        const was = !this.element.hidden;
        this.element.hidden = !d;
        if (d) {
            this.element.classList.toggle("playing", !!d.playing);
            this.title.textContent = String(d.title || "");
            this.artist.textContent = String(d.artist || d.app || "");
            const art = typeof d.art === "string" && d.art.startsWith("data:image/") ? d.art : "";
            if (art) { if (this.art.getAttribute("src") !== art) this.art.src = art; }
            else this.art.removeAttribute("src");
            this.art.hidden = !art;
            this.artEmpty.hidden = !!art;
            this.buttons.prev.disabled = d.canPrev === false;
            this.buttons.next.disabled = d.canNext === false;
        }
        if (was !== !!d) this.onToggle();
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

// Position der Uhren unter den Uhr-Stilen (Slide-Reihenfolge in index.html)
const NUNITO_INDEX = 0;
const ANALOG_INDEX = 1;
const CALENDAR_INDEX = 2;
const LOADBAR_INDEX = 4;
const PHOTOS_INDEX = 5;
const WEATHER_INDEX = 6;
const EARTH_INDEX = 7;
const ORBIT_INDEX = 8;

// font_slider instance
const font_slider = new FontSlider();

// font_snackbar instance
const font_snackbar = new FontSnackBar();

// laufende Musik (#63), vor den Uhren, die sich dafür anmelden
const media = new MediaInfo();

// gemeinsames Wetter für Kalender, Himmel und Orbit, vor den Uhren, die sich dafür anmelden
const weather = new WeatherService();
document.addEventListener("visibilitychange", () => { if (!document.hidden) weather.refresh(); });

// playful clock instance
const nunito_clock = new NunitoClock();
const analog_clock = new AnalogClock();
const calendar_clock = new CalendarClock();
const world_clock = new WorldMapClock();
const loadbar_clock = new LoadbarClock();
const photo_clock = new PhotoClock();
const sky_clock = new SkyClock();
const earth_clock = new EarthClock();
const orbit_clock = new OrbitClock();

// timeout overlay instance
const timeout_overlay = new TimeoutOverlay();
timeout_overlay.setDuration(settings.timeoutDuration);

// menu button instance
const menu_button = new MenuButton($id("open-menu"), $id("menu-hint"));
// Die App ruft das auf, wenn der schon geladene Standby erneut geöffnet wird
window.onStandbyShown = () => menu_button.showOnOpen();;

// Application instance
const app = new App();

// intervals
const timeInterval = new SyncedInterval(
    60000,
    () => { nunito_clock.updateTime(); calendar_clock.updateTime(); world_clock.updateTime(); photo_clock.updateTime(); sky_clock.updateTime(); earth_clock.updateTime(); orbit_clock.updateTime(); media.refresh(); weather.refresh(); },
    "Time"
);
const colorInterval = new SyncedInterval(
    settings.colorIntervalTime,
    app.applyRandomColorPalette,
    "Color"
);
const rotationInterval = new SyncedInterval(
    60000,
    () => nunito_clock.applyRandomRotation(),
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
