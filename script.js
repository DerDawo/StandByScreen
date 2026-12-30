import { WORLD_DOTS } from "./src/worldmap.js";
import { drawSky, moonOverEarth, moonPhaseName, moonReady, NOISE } from "./src/sky/sky.js";
import { WeatherLayer } from "./src/sky/weather.js";
import { SolarScene, PLANETS, FOCUS, VIEWS, TAILS, SPEEDS, factsOf, toRgb } from "./src/solar/solar.js";
import { t, translatePage, FAHRENHEIT, FIRST_DAY, dateLong, dateShort, dayMonth, dayMonthShort, weekday, weekdays, month, zoneName, shownHour, digits, time, fullHour, percent, duration, speed, ago } from "./src/i18n/index.js";
import { BODY_ORDER, PortraitScene, PORTRAITS } from "./src/solar/portrait.js";
import { SwarmScene, SWARMS } from "./src/swarm/swarm.js";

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

/** Inhalte der Bento-Boxen in der Reihenfolge beim Wischen */
const BENTO_CONTENTS = ["clock", "calendar", "photos", "weather", "music", "notes", "battery"];

/**
 * Bento-Layouts auf 4 × 2 Feldern, je Box: Spalte, Zeile, Breite, Höhe, Inhalt zu Beginn.
 * Dieselben Layouts zeigt die App in den Einstellungen (BENTO_LAYOUTS in Prefs.kt).
 */
const BENTO_LAYOUTS = {
    duo: [[1, 1, 2, 2, "clock"], [3, 1, 2, 2, "calendar"]],
    trio: [[1, 1, 2, 2, "photos"], [3, 1, 2, 1, "clock"], [3, 2, 2, 1, "notes"]],
    panorama: [[1, 1, 3, 2, "photos"], [4, 1, 1, 1, "clock"], [4, 2, 1, 1, "calendar"]],
    klassik: [[1, 1, 2, 2, "clock"], [3, 1, 2, 1, "photos"], [3, 2, 1, 1, "calendar"], [4, 2, 1, 1, "weather"]],
    quartett: [[1, 1, 2, 1, "clock"], [3, 1, 2, 1, "photos"], [1, 2, 2, 1, "calendar"], [3, 2, 2, 1, "music"]],
    mitte: [[1, 1, 1, 1, "calendar"], [1, 2, 1, 1, "weather"], [2, 1, 2, 2, "clock"], [4, 1, 1, 1, "photos"], [4, 2, 1, 1, "battery"]],
};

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
                bento_clock.roll();
                world_clock.roll();
                loadbar_clock.roll();
                sky_clock.roll();
                earth_clock.roll();
                orbit_clock.roll();
                swarm_clock.roll();
                weather.refresh();
                setTimeout(() => font_slider.setOffstage(false), 1100);
            }));
        });
    }

    applyCurrentColorPalette() {
        const clocks = [nunito_clock, analog_clock, bento_clock, world_clock, loadbar_clock, sky_clock, earth_clock, orbit_clock, swarm_clock];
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
            bento_clock.applyNoPalette();
            world_clock.applyNoPalette();
            loadbar_clock.applyNoPalette();
            sky_clock.applyNoPalette();
            earth_clock.applyNoPalette();
            orbit_clock.applyNoPalette();
            swarm_clock.applyNoPalette();
            return
        }

        settings.setColorPaletteId(id);
        nunito_clock.applyColorPalette();
        analog_clock.applyColorPalette();
        bento_clock.applyColorPalette();
        world_clock.applyColorPalette();
        loadbar_clock.applyColorPalette();
        sky_clock.applyColorPalette();
        earth_clock.applyColorPalette();
        orbit_clock.applyColorPalette();
        swarm_clock.applyColorPalette();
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
    // Uhr-Stil „Orbit“; view, focus, tail und speed sind Schlüssel aus src/solar/solar.js,
    // focus auch "rotate": reihum, every = Minuten je Halt; colors "planets" oder "clock",
    // info: was beim Planeten unter dem Namen steht, beliebig viele aus "year" (Umlaufdauer), "day" (Tageslänge) und "speed" (Tempo), infoName: der Name selbst
    #orbit = { view: "tilted", focus: "system", every: 1, tail: "short", speed: "fast", colors: "planets", names: false, info: ["year"], infoName: true };
    // Uhr-Stil „Himmelskörper“; focus "earth" oder ein Schlüssel aus src/solar/portrait.js, auch "rotate": reihum, every = Minuten je Halt,
    // motion: wann sich die Szene bewegt, "charging", "always" oder "off" (die Erde steht immer)
    #planet = { focus: "earth", every: 1, motion: "charging" };
    // Uhr-Stil „Schwarm“; kind ist ein Schlüssel aus src/swarm/swarm.js, light "auto" (nach der Uhrzeit) oder ein festes Licht
    #swarm = { kind: "birds", light: "auto" };
    #storageKey = "standbyscreen-settings";
    #colorPaletteId = 0; // default palette id
    #noPalette = "#ffffffdd";
    #fonts = [0, 1, 2, 3, 4, null, 6, 7, 8, 9].map(i => i === null ? null : t(`style${i}`)); // Bento hat den Platz von „Kalender“; null = frühere „Galerie“, der Platz bleibt frei, damit gespeicherte Stände passen
    #bento = { layout: "duo", boxes: {} }; // boxes: je Layout die Inhalte, die per Wischen gewählt wurden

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
        this.customPalettes = []; // eigene Paletten aus der App, stehen in colorPalettes hinter den mitgelieferten
        this.colorPaletteId = this.#colorPaletteId; // default palette id
        this.noPalette = this.#noPalette;
        this.fonts = this.#fonts; // predefined fonts
        this.fontIndex = 0;
        this.activeFonts = this.fonts.map(f => f ? 1 : 0); // alle Uhr-Stile im Wischen
        this.bento = structuredClone(this.#bento);
        this.orbit = { ...this.#orbit };
        this.planet = { ...this.#planet };
        this.swarm = { ...this.#swarm };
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
            activeColorPalettes: this.activeColorPalettes.slice(0, this.#colorPalettes.length),
            customPalettes: this.customPalettes,
            // eigene Paletten mit ihrer festen Kennung statt des Platzes, der sich beim Löschen verschiebt
            colorPaletteId: this.customPalettes[this.colorPaletteId - this.#colorPalettes.length]?.id ?? this.colorPaletteId,
            fontIndex: this.fontIndex,
            activeFonts: this.activeFonts,
            bento: this.bento,
            orbit: this.orbit,
            planet: this.planet,
            swarm: this.swarm,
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

    /**
     * „Kalender“ (Platz 2) und „Galerie“ (Platz 5) sind zu Bento zusammengelegt: Ein Stand ohne
     * „bento“ stammt von davor. Wer zuletzt die Galerie genutzt hat (oder nur sie), startet mit
     * „Trio“, alle anderen mit „Duo“. Genauso in Prefs.kt (DisplaySettings).
     */
    static #migrateBento(data) {
        if (data.bento && typeof data.bento === "object") return data;
        const active = Array.isArray(data.activeFonts) ? data.activeFonts.slice() : null;
        const gallery = data.fontIndex === 5 || !!active && active[2] !== 1 && active[5] === 1;
        if (active && active.length > 5 && active[5] === 1) active[2] = 1;
        return {
            ...data,
            ...(active && { activeFonts: active }),
            fontIndex: data.fontIndex === 5 ? 2 : data.fontIndex,
            bento: { layout: gallery ? "trio" : "duo", boxes: {} },
        };
    }

    #applyBento(bento) {
        if (Object.hasOwn(BENTO_LAYOUTS, bento.layout)) this.bento.layout = bento.layout;
        this.bento.boxes = {};
        for (const [id, layout] of Object.entries(BENTO_LAYOUTS)) {
            const types = bento.boxes?.[id];
            if (Array.isArray(types) && types.length === layout.length && types.every(t => BENTO_CONTENTS.includes(t))) {
                this.bento.boxes[id] = types.slice();
            }
        }
    }

    /** Eigene Paletten (fünf Farben als #rrggbb, bearbeitet in der App) hinter die mitgelieferten hängen */
    #applyCustomPalettes(list) {
        const builtIn = this.#colorPalettes.length;
        this.customPalettes = (Array.isArray(list) ? list : []).filter(p => p && Number.isInteger(p.id) && p.id >= builtIn
            && Array.isArray(p.colors) && p.colors.length === 5 && p.colors.every(c => /^#[0-9a-f]{6}$/i.test(c)));
        this.colorPalettes = [...this.#colorPalettes, ...this.customPalettes.map(p => p.colors.map(c => c + "dd"))];
        this.activeColorPalettes = [...this.activeColorPalettes.slice(0, builtIn), ...this.customPalettes.map(p => p.active === 0 ? 0 : 1)];
    }

    setBentoBoxes(types) {
        this.bento.boxes[this.bento.layout] = types.slice();
        this.save();
    }

    #apply(data) {
        if (!data) return;
        data = Settings.#migrateBento(data);
        this.#applyBento(data.bento);
        const bool = (v, d) => typeof v === "boolean" ? v : d;
        const num = (v, d) => Number.isFinite(v) && v > 0 ? v : d;
        this.randomColorChangeEnabled = bool(data.randomColorChangeEnabled, this.randomColorChangeEnabled);
        this.randomRotationChangeEnabled = bool(data.randomRotationChangeEnabled, this.randomRotationChangeEnabled);
        this.timeoutDarkenEnabled = bool(data.timeoutDarkenEnabled, this.timeoutDarkenEnabled);
        this.colorIntervalTime = num(data.colorIntervalTime, this.colorIntervalTime);
        if (data.rotationMode === "once" || data.rotationMode === "gradual") this.rotationMode = data.rotationMode;
        this.timeoutDuration = num(data.timeoutDuration, this.timeoutDuration);
        if (Array.isArray(data.activeColorPalettes) && data.activeColorPalettes.length === this.#colorPalettes.length) {
            this.activeColorPalettes = data.activeColorPalettes.map(v => v === 1 ? 1 : 0);
        }
        this.#applyCustomPalettes(data.customPalettes);
        if (Number.isInteger(data.colorPaletteId) && data.colorPaletteId >= 0) {
            const builtIn = this.#colorPalettes.length;
            const custom = this.customPalettes.findIndex(p => p.id === data.colorPaletteId);
            if (custom >= 0) this.colorPaletteId = builtIn + custom;
            else this.colorPaletteId = data.colorPaletteId < builtIn ? data.colorPaletteId : 0;
        }
        if (Number.isInteger(data.fontIndex) && data.fontIndex >= 0 && this.fonts[data.fontIndex]) {
            this.fontIndex = data.fontIndex;
        }
        // Ältere Stände kennen neue Uhr-Stile noch nicht: die kommen eingeschaltet dazu
        if (Array.isArray(data.activeFonts) && data.activeFonts.length <= this.fonts.length
            && data.activeFonts.some((v, i) => v === 1 && this.fonts[i])) {
            this.activeFonts = this.fonts.map((f, i) => !f ? 0 : i < data.activeFonts.length ? (data.activeFonts[i] === 1 ? 1 : 0) : 1);
        }
        if (data.orbit && typeof data.orbit === "object") {
            const { view, focus, every, tail, speed, colors, names, info, infoName } = data.orbit;
            if (Object.hasOwn(VIEWS, view)) this.orbit.view = view;
            if (focus === "rotate" || FOCUS.includes(focus)) this.orbit.focus = focus;
            if ([1, 5, 15].includes(Number(every))) this.orbit.every = Number(every);
            if (Object.hasOwn(TAILS, tail)) this.orbit.tail = tail;
            if (Object.hasOwn(SPEEDS, speed)) this.orbit.speed = speed;
            if (colors === "planets" || colors === "clock") this.orbit.colors = colors;
            this.orbit.names = bool(names, this.orbit.names);
            // Build 307 kannte nur drei feste Stufen
            const chosen = { name: [], orbit: ["year"], all: ["year", "day", "speed"] }[info] || info;
            if (Array.isArray(chosen)) this.orbit.info = chosen;
            this.orbit.infoName = bool(infoName, this.orbit.infoName);
        }
        if (data.swarm && typeof data.swarm === "object") {
            const { kind, light } = data.swarm;
            if (Object.hasOwn(SWARMS, kind)) this.swarm.kind = kind;
            if (typeof light === "string") this.swarm.light = light; // was der Schwarm nicht kennt, zählt als "auto"
        }
        if (data.planet && typeof data.planet === "object") {
            const { focus, every, motion } = data.planet;
            if (focus === "earth" || focus === "rotate" || Object.hasOwn(PORTRAITS, focus)) this.planet.focus = focus;
            if ([1, 5, 15].includes(Number(every))) this.planet.every = Number(every);
            if (["charging", "always", "off"].includes(motion)) this.planet.motion = motion;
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
        // data-style = Platz des Stils in settings.fonts
        const allSlides = {};
        for (const slide of this.slidesContainer.children) allSlides[slide.dataset.style] = slide;
        const all = Object.keys(allSlides).map(Number);
        this.fontIds = all.filter(i => settings.activeFonts[i] === 1);
        if (this.fontIds.length === 0) this.fontIds = all;
        all.forEach(i => { if (!this.fontIds.includes(i)) allSlides[i].style.display = "none"; });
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
        bento_clock.wake();
        earth_clock.wake();
        orbit_clock.wake();
        swarm_clock.wake();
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
            this.#showName()
        }
        else if (movedBy > 50 && this.currentIndex > 0){
            this.currentIndex--;
            this.#showName()
        } 

        settings.fontIndex = this.fontIds[this.currentIndex];
        settings.save();
        this.setSlidePositionByIndex()
    }

    /** Blendet den Namen der Uhr ein, bei den Himmelskörpern auch, welcher gerade zu sehen ist. */
    #showName() {
        const id = this.fontIds[this.currentIndex], name = settings.fonts[id];
        font_snackbar.show(id === EARTH_INDEX ? `${name} · ${t(earth_clock.view.focus)}` : name);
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
        bento_clock.wake();
        earth_clock.wake();
        orbit_clock.wake();
        swarm_clock.wake();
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
        const hours = String(shownHour(now.getHours()));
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
 * Bento: ein Bildschirm aus mehreren Boxen (ersetzt die Stile „Kalender“ und „Galerie“).
 * Anzahl und Anordnung kommen aus einem festen Layout (in der App wählbar), den Inhalt jeder
 * Box wechselt ein Wisch nach oben oder unten. Links/rechts wechselt weiter den Uhr-Stil.
 * Jedes Layout merkt sich seine Boxen (settings.bento.boxes).
 *
 * Eine Box enthält einen „Pane“ (Element mit Inhalt), beim Wischen kurz drei: darüber der vorige,
 * darunter der nächste Inhalt. Bewegt wird nur per transform (GPU, ohne Neuzeichnen).
 */
class BentoClock {
    static #NAMES = { clock: t("boxClock"), calendar: t("boxCalendar"), photos: t("boxPhotos"), weather: t("boxWeather"), music: t("boxMusic"), notes: t("boxNotes"), battery: t("boxBattery") };
    static #SLIDE_MS = 260;
    static #HINT_KEY = "standbyscreen-bento-hint";
    static #HINT_MAX = 3; // so oft kommt der Wisch-Hinweis, solange noch nie gewischt wurde

    constructor() {
        this.element = $id("bento");
        this.grid = this.element.querySelector(".be-grid");
        this.hint = this.element.querySelector(".be-hint");
        this.started = false; // bis zum Hochlaufen stehen die Ziffern auf 0
        this.dayKey = new Date().toDateString();
        this.battery = null;
        this.calm = window.matchMedia("(prefers-reduced-motion: reduce)");
        this.hintDone = false; // höchstens einmal je Öffnen
        this.hintTimer = null;

        const layout = BENTO_LAYOUTS[settings.bento.layout];
        this.types = settings.bento.boxes[settings.bento.layout] || layout.map(b => b[4]);
        this.boxes = layout.map(([col, row, w, h], i) => {
            const el = document.createElement("div");
            // s = klein, w = breit, l = groß, x = extrabreit
            const size = w === 3 ? "x" : h === 2 ? "l" : w === 2 ? "w" : "s";
            el.className = `be-box ${size}`;
            el.style.gridArea = `${row} / ${col} / span ${h} / span ${w}`;
            const name = document.createElement("div");
            name.className = "be-name";
            name.innerHTML = `<b></b><span>${BENTO_CONTENTS.map(() => "<i></i>").join("")}</span>`;
            el.append(name);
            this.grid.append(el);
            return { el, name, size, i, pane: null, finish: null, nameTimer: null };
        });
        this.boxes.forEach(box => {
            box.pane = this.#pane(this.types[box.i], box);
            box.el.prepend(box.pane.el);
            this.#label(box);
        });

        this.element.addEventListener("click", this.clockClicked.bind(this));
        this.#bindSwipe();
        document.addEventListener("visibilitychange", () => { if (!document.hidden) { this.updateTime(); this.wake(); } });
        // Die App meldet neue oder weggewischte Benachrichtigungen sofort
        window.onNotificationsChanged = () => this.#update("notes");
        weather.subscribe(() => { this.#update("weather"); this.#update("clock"); });
        this.updateBattery();
    }

    /** Beim Öffnen: Ziffern laufen von 0 hoch */
    roll() {
        this.started = true;
        this.updateTime();
        this.wake();
    }

    updateTime() {
        const day = new Date().toDateString();
        if (day !== this.dayKey) {
            this.dayKey = day;
            this.#update("calendar");
        }
        this.#update("clock");
        this.#update("notes"); // „vor 5 Min.“
        this.#update("weather"); // Stundenvorschau
        this.updateBattery();
    }

    updateBattery() {
        readBattery(info => {
            this.battery = info && Number.isFinite(info.level)
                ? { level: Math.max(0, Math.min(100, Math.round(info.level))), charging: !!info.charging } : null;
            this.#update("battery");
            this.#update("clock");
        });
    }

    isVisible() {
        if (document.hidden) return false;
        if (font_slider.isDragging) return font_slider.fontIds.includes(BENTO_INDEX);
        return font_slider.fontIds[font_slider.currentIndex] === BENTO_INDEX;
    }

    /** Bento ist (wieder) zu sehen: Diashow weiterlaufen lassen, beim ersten Mal das Wischen zeigen. */
    wake() {
        if (!this.isVisible()) { this.#stopHint(); return; }
        this.boxes.forEach(b => b.pane.wake?.());
        this.#planHint();
    }

    // ---- Inhalte ----

    #update(type) {
        this.boxes?.forEach(b => { if (b.pane?.type === type) b.pane.update?.(); });
    }

    /** Baut einen Inhalt passend zur Boxgröße: {type, el, update, wake, destroy} */
    #pane(type, box) {
        const el = document.createElement("div");
        el.className = `be-pane be-${type}`;
        const pane = { type, el };
        ({
            clock: () => this.#clock(pane, box.size),
            calendar: () => this.#calendar(pane, box.size),
            photos: () => this.#photos(pane),
            weather: () => this.#weather(pane, box.size),
            music: () => this.#music(pane),
            notes: () => this.#notes(pane, box.size),
            battery: () => this.#battery(pane, box.size),
        })[type]();
        return pane;
    }

    /** Eine ruhige Zeile, wenn es nichts zu zeigen gibt */
    static #empty(icon, title, text = "") {
        const el = document.createElement("div");
        el.className = "be-empty";
        el.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg><p></p><small></small>`;
        el.querySelector("p").textContent = title;
        el.querySelector("small").textContent = text;
        return el;
    }

    #clock(pane, size) {
        const roll = k => `<span class="dg" style="color:var(--c${k})"><b>${[...Array(10).keys()].map(i => `<i>${i}</i>`).join("")}</b></span>`;
        const colon = `<span class="colon">:</span>`;
        const big = size === "l" || size === "x";
        // Klein: Stunden über Minuten. Groß: dazu Wetter, Akku und Datum
        pane.el.innerHTML = (big ? `<div class="be-status"><span class="be-now"></span><span class="be-bat"></span></div>` : "")
            + (size === "s" ? `<div class="be-digits">${roll(0)}${roll(1)}</div><div class="be-digits">${roll(3)}${roll(4)}</div>`
                : `<div class="be-digits">${roll(0)}${roll(1)}${colon}${roll(3)}${roll(4)}</div>`)
            + (big ? `<div class="be-date"></div>` : "");
        const rolls = Array.from(pane.el.querySelectorAll(".dg b"));
        const now = pane.el.querySelector(".be-now"), bat = pane.el.querySelector(".be-bat"), date = pane.el.querySelector(".be-date");
        pane.update = () => {
            const d = new Date();
            if (this.started) {
                const hm = digits(d);
                rolls.forEach((r, i) => { r.style.transform = `translateY(-${hm[i]}em)`; });
            }
            if (!big) return;
            date.textContent = dateLong(d);
            const w = weather.forBento ? weather.data : null;
            now.hidden = !w;
            if (w) {
                const [icon, text] = WeatherService.describe(w.code, w.day !== false);
                now.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${WeatherService.ICONS[icon]}</svg><span></span><small></small>`;
                now.querySelector("span").textContent = `${WeatherService.minus(w.temp)}°`;
                now.querySelector("small").textContent = text;
            }
            this.#showTube(bat);
        };
        pane.update();
    }

    /** Akku als Kapsel mit dem Verlauf der Palette, Blitz beim Laden */
    #showTube(el) {
        const b = this.battery;
        el.hidden = !b;
        if (!b) return;
        el.innerHTML = `${b.charging ? BentoClock.#BOLT : ""}<i class="be-tube"><i></i></i><span>${percent(b.level)}</span>`;
        el.classList.toggle("low", b.level < 20 && !b.charging);
        el.style.setProperty("--level", b.level / 100);
    }

    static #BOLT = `<svg class="bolt" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M13.5 2 4 14h6.5L9 22l11-13h-6.8z"/></svg>`;

    /** Klein: Tagesblatt, breit: diese Woche, groß: der Monat, extrabreit: beides */
    #calendar(pane, size) {
        pane.update = () => {
            const d = new Date(), y = d.getFullYear(), m = d.getMonth(), today = d.toDateString();
            const day = `<div class="be-day"><span>${weekday(d)}</span><b>${d.getDate()}</b><small>${month(d)}</small></div>`;
            if (size === "s") { pane.el.innerHTML = day; return; }
            const week = size === "w";
            const offset = (new Date(y, m, 1).getDay() - FIRST_DAY + 7) % 7; // Wochenbeginn je nach Region
            const first = week ? d.getDate() - (d.getDay() - FIRST_DAY + 7) % 7 : 1 - offset;
            const count = week ? 7 : Math.ceil((offset + new Date(y, m + 1, 0).getDate()) / 7) * 7;
            let html = weekdays().map(w => `<div class="wd">${w}</div>`).join("");
            for (let i = 0; i < count; i++) {
                const x = new Date(y, m, first + i);
                const cls = x.toDateString() === today ? "today" : x.getMonth() !== m ? "out" : x.getDay() % 6 === 0 ? "we" : "";
                html += `<div class="day ${cls}"><span>${x.getDate()}</span></div>`;
            }
            pane.el.innerHTML = (size === "x" ? day : "")
                + `<div class="be-month"><div class="be-top"><span>${month(d)}</span><em>${y}</em></div><div class="be-days">${html}</div></div>`;
        };
        pane.update();
    }

    #photos(pane) {
        const show = new BentoPhotos(pane.el, () => this.isVisible(),
            BentoClock.#empty('<path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" d="M4 5.5h16a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 17V7A1.5 1.5 0 0 1 4 5.5zM3 16l5-5 4 4 3-3 6 5"/>',
                t("noPhotos"), t("addInApp")));
        pane.wake = () => show.wake();
        pane.destroy = () => show.destroy();
    }

    #weather(pane, size) {
        pane.update = () => {
            const w = weather.forBento ? weather.data : null;
            if (!w) {
                pane.el.replaceChildren(weather.forBento
                    ? BentoClock.#empty(WeatherService.ICONS.cloud, t("noWeather"), t("notAvailable"))
                    : BentoClock.#empty(WeatherService.ICONS.cloud, t("weatherOff"), t("turnOnInApp")));
                return;
            }
            const minus = WeatherService.minus;
            const svg = (code, day) => `<svg viewBox="0 0 24 24" aria-hidden="true">${WeatherService.ICONS[WeatherService.describe(code, day)[0]]}</svg>`;
            const text = WeatherService.describe(w.code, w.day !== false)[1];
            const range = `↑ ${minus(w.hi)}° ↓ ${minus(w.lo)}°`;
            pane.el.innerHTML = `<div class="be-temp">${svg(w.code, w.day !== false)}<b>${minus(w.temp)}°</b></div>`
                + `<small>${size !== "s" && text ? `<span>${text}</span>` : ""}<span>${range}</span></small>`;
            if (size !== "l" && size !== "x") return;
            // Die nächsten Stunden von heute, spät am Abend entsprechend weniger
            const hour = new Date().getHours();
            const next = (w.hours || []).filter(x => x.h > hour).slice(0, 5);
            if (next.length === 0) return;
            const hours = document.createElement("div");
            hours.className = "be-hours";
            hours.innerHTML = next.map(x => `<div><span>${fullHour(x.h)}</span>${svg(x.code, x.day)}<b>${minus(x.temp)}°</b></div>`).join("");
            pane.el.append(hours);
        };
        pane.update();
    }

    #music(pane) {
        pane.el.innerHTML = $id("be-player").innerHTML;
        const player = pane.el.querySelector(".be-media");
        const empty = BentoClock.#empty('<path fill="currentColor" d="M9 17.5V6.2a1 1 0 0 1 .78-.98l9-2A1 1 0 0 1 20 4.2v10.3a3 3 0 1 1-2-2.83V8.4l-7 1.56v7.54a3 3 0 1 1-2-2.83z"/>', t("noMusic"));
        pane.el.append(empty);
        const toggle = () => { empty.hidden = !player.hidden; };
        const control = new MediaPlayer(player, "be", toggle);
        toggle();
        pane.destroy = () => control.destroy();
    }

    #notes(pane, size) {
        const BELL = '<path fill="currentColor" d="M12 2.5a6 6 0 0 0-6 6v4.2L4.3 16a1 1 0 0 0 .9 1.5h13.6a1 1 0 0 0 .9-1.5L18 12.7V8.5a6 6 0 0 0-6-6zM9.5 19a2.5 2.5 0 0 0 5 0z"/>';
        pane.update = () => {
            let data = null;
            if (nativeBridge && typeof nativeBridge.getNotifications === "function") {
                try { data = JSON.parse(nativeBridge.getNotifications() || "null"); } catch (e) { data = null; }
            }
            const items = data && Array.isArray(data.items) ? data.items : [];
            if (!data || data.mode === 0) {
                pane.el.replaceChildren(BentoClock.#empty(BELL, t("notesOff"), t("turnOnInApp")));
            } else if (!data.access) {
                pane.el.replaceChildren(BentoClock.#empty(BELL, t("noAccess"), t("allowInApp")));
            } else if (items.length === 0) {
                pane.el.replaceChildren(BentoClock.#empty(BELL, size === "s" ? t("nothingNew") : t("noNotes")));
            } else {
                // Klein ist nur Platz für die neueste
                const max = size === "s" ? 1 : size === "w" ? 2 : 4;
                pane.el.replaceChildren(...items.slice(0, max).map(n => BentoClock.#note(n)));
            }
        };
        pane.update();
    }

    /** Karte: App-Symbol, Titel, Zeit und (falls erlaubt) Text. Alles als Text, nie als HTML. */
    static #note(n) {
        const card = document.createElement("div");
        card.className = "be-note";
        const icon = document.createElement(typeof n.icon === "string" && n.icon.startsWith("data:image/") ? "img" : "i");
        icon.className = "be-icon";
        if (icon.tagName === "IMG") { icon.src = n.icon; icon.alt = ""; }
        const txt = document.createElement("div");
        txt.className = "be-txt";
        for (const [tag, text] of [["b", n.title], ["em", BentoClock.#ago(n.when)], ["span", n.text]]) {
            const e = document.createElement(tag);
            e.textContent = String(text || "");
            txt.append(e);
        }
        card.append(icon, txt);
        return card;
    }

    static #ago(when) {
        if (!Number.isFinite(when)) return "";
        const min = Math.floor((Date.now() - when) / 60000);
        if (min < 1) return t("now");
        if (min < 60) return ago(min, "minute");
        const d = new Date(when), now = new Date();
        if (min < 6 * 60) return ago(Math.floor(min / 60), "hour");
        if (d.toDateString() === now.toDateString()) return time(d.getHours(), d.getMinutes());
        return dayMonthShort(d);
    }

    /** Breit: große Kapsel, sonst ein Ring */
    #battery(pane, size) {
        pane.update = () => {
            const b = this.battery;
            if (!b) {
                pane.el.replaceChildren(BentoClock.#empty('<path fill="currentColor" d="M5 7h12a2 2 0 0 1 2 2v1h1.5v4H19v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z"/>', t("batteryUnknown")));
                return;
            }
            const state = b.charging ? (b.level === 100 ? t("full") : t("charging")) : "";
            pane.el.classList.toggle("low", b.level < 20 && !b.charging);
            pane.el.style.setProperty("--level", b.level / 100);
            pane.el.innerHTML = size === "w"
                ? `<i class="be-tube"><i></i></i><p><b>${percent(b.level)}</b> <small>${state}</small></p>`
                : `<div class="be-ring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="44"/><circle class="level" cx="50" cy="50" r="44" pathLength="100" stroke-dasharray="${b.level} 100"/></svg><p><b>${percent(b.level)}</b><small>${state}</small></p></div>`;
        };
        pane.update();
    }

    // ---- Wischen: hoch/runter wechselt den Inhalt der Box, links/rechts bleibt beim FontSlider ----

    #step(type, n) {
        const list = BENTO_CONTENTS;
        return list[(list.indexOf(type) + n + list.length) % list.length];
    }

    #label(box) {
        const type = this.types[box.i];
        box.name.querySelector("b").textContent = BentoClock.#NAMES[type];
        box.name.querySelectorAll("i").forEach((dot, k) => dot.classList.toggle("on", BENTO_CONTENTS[k] === type));
    }

    /** Legt den nächsten Inhalt unter und den vorigen über die Box */
    #open(box) {
        box.finish?.();
        const type = this.types[box.i];
        const next = this.#pane(this.#step(type, 1), box), prev = this.#pane(this.#step(type, -1), box);
        const drag = { box, cur: box.pane, next, prev };
        this.#place(drag, 0);
        box.pane.el.after(next.el, prev.el);
        clearTimeout(box.nameTimer);
        return drag;
    }

    /** y = Verschiebung in Prozent der Boxhöhe */
    #place({ cur, next, prev }, y, ms = 0) {
        for (const [pane, base] of [[cur, 0], [next, 100], [prev, -100]]) {
            pane.el.style.transition = ms ? `transform ${ms}ms cubic-bezier(.2, .8, .2, 1)` : "none";
            pane.el.style.transform = `translateY(${base + y}%)`;
        }
    }

    /** dir: 1 = nächster Inhalt, -1 = voriger, 0 = zurückfedern */
    #close(drag, dir, ms = BentoClock.#SLIDE_MS) {
        const { box, cur, next, prev } = drag;
        if (this.calm.matches) ms = 0;
        boostFrameRate(ms + 200);
        void box.el.offsetHeight; // Ausgangslage übernehmen, sonst springt der Wechsel
        this.#place(drag, -100 * dir, ms);
        const keep = dir > 0 ? next : dir < 0 ? prev : cur;
        box.pane = keep;
        if (dir) {
            this.types[box.i] = keep.type;
            settings.setBentoBoxes(this.types);
            this.#label(box);
            this.#hintLearned();
            timeout_overlay.reset();
        }
        const timer = setTimeout(() => box.finish?.(), ms + 30);
        box.finish = () => {
            clearTimeout(timer);
            box.finish = null;
            for (const pane of [cur, next, prev]) {
                if (pane === keep) continue;
                pane.destroy?.();
                pane.el.remove();
            }
            keep.el.style.transition = keep.el.style.transform = "";
            keep.update?.(); // was sich während des Wischens geändert hat
            keep.wake?.();
        };
        box.nameTimer = setTimeout(() => box.el.classList.remove("named"), 1300);
    }

    #bindSwipe() {
        const START = 9; // ab so vielen Pixeln steht die Richtung fest
        let swipe = null, moved = false, lastTouch = -Infinity;
        const point = e => e.touches ? e.touches[0] : e;

        const start = e => {
            // Nach einer Berührung schickt der Browser noch Maus-Ereignisse hinterher: nicht als neues Wischen zählen
            if (e.type === "touchstart") lastTouch = e.timeStamp;
            else if (e.timeStamp - lastTouch < 1000) return;
            if (swipe?.drag) this.#close(swipe.drag, 0);
            swipe = null;
            moved = false;
            this.#stopHint();
            const el = e.target.closest(".be-box");
            if (!el || (e.touches && e.touches.length > 1)) return;
            const p = point(e);
            swipe = { box: this.boxes.find(b => b.el === el), x: p.clientX, y: p.clientY, time: e.timeStamp, dy: 0, height: el.offsetHeight, drag: null };
        };
        const move = e => {
            if (!swipe) return;
            const p = point(e), dx = p.clientX - swipe.x, dy = p.clientY - swipe.y;
            if (!swipe.drag) {
                if (Math.hypot(dx, dy) < START) { e.stopPropagation(); return; }
                if (Math.abs(dx) > Math.abs(dy)) { swipe = null; return; } // Uhr-Stil wechseln: macht der FontSlider
                font_slider.cancelDrag();
                swipe.drag = this.#open(swipe.box);
                swipe.box.el.classList.add("named");
                moved = true;
            }
            e.stopPropagation();
            swipe.dy = dy;
            const now = performance.now();
            if (!(now - this.lastBoost < 300)) { this.lastBoost = now; boostFrameRate(1000); }
            this.#place(swipe.drag, Math.max(-100, Math.min(100, dy / swipe.height * 100)));
        };
        const end = e => {
            const s = swipe;
            swipe = null;
            if (e.type.startsWith("touch")) lastTouch = e.timeStamp;
            if (!s?.drag) return;
            e.stopPropagation();
            const far = Math.abs(s.dy) > s.height * .25;
            const fast = Math.abs(s.dy) > 24 && Math.abs(s.dy) / Math.max(1, e.timeStamp - s.time) > .35;
            this.#close(s.drag, e.type !== "touchcancel" && (far || fast) ? (s.dy < 0 ? 1 : -1) : 0);
        };

        const el = this.element;
        el.addEventListener("touchstart", start, { passive: true });
        el.addEventListener("touchmove", move, { passive: true });
        el.addEventListener("touchend", end);
        el.addEventListener("touchcancel", end);
        el.addEventListener("mousedown", start);
        el.addEventListener("mousemove", move);
        el.addEventListener("mouseup", end);
        el.addEventListener("mouseleave", end);
        // Nach dem Wischen ist das Loslassen kein Antippen (würde die Farbe wechseln oder die Musik anhalten)
        el.addEventListener("click", e => { if (moved) { moved = false; e.stopImmediatePropagation(); } }, true);
    }

    // ---- Hinweis beim ersten Öffnen: ein Finger schiebt eine Box an, darunter schaut der nächste Inhalt hervor ----

    /** Wie oft der Hinweis schon kam; ab #HINT_MAX nie mehr */
    #hintCount() {
        try { return Number(localStorage.getItem(BentoClock.#HINT_KEY)) || 0; } catch (e) { return BentoClock.#HINT_MAX; }
    }

    #saveHint(count) {
        try { localStorage.setItem(BentoClock.#HINT_KEY, String(count)); } catch (e) { /* Speicher nicht verfügbar */ }
    }

    #hintLearned() {
        this.hintDone = true;
        this.#saveHint(BentoClock.#HINT_MAX);
    }

    #planHint() {
        if (this.hintDone || this.hintTimer || !this.started || font_slider.isDragging) return;
        // Nachts beim Laden von selbst gestartet: da schaut niemand zu
        try { if (nativeBridge?.startedAutomatically?.()) return; } catch (e) { /* ältere App-Version */ }
        if (this.#hintCount() >= BentoClock.#HINT_MAX) { this.hintDone = true; return; }
        this.hintTimer = setTimeout(() => this.#playHint(), 1600); // erst nach dem Hochlaufen der Ziffern
    }

    async #playHint() {
        if (!this.isVisible() || timeout_overlay.isVisible) { this.hintTimer = null; return; }
        this.hintDone = true;
        this.#saveHint(this.#hintCount() + 1);
        // Größte Box, die nicht die Uhr zeigt: dort fällt die Bewegung am meisten auf
        const area = b => b.el.offsetWidth * b.el.offsetHeight;
        const box = this.boxes.filter(b => this.types[b.i] !== "clock").sort((a, b) => area(b) - area(a))[0] || this.boxes[0];
        const frame = this.element.getBoundingClientRect(), r = box.el.getBoundingClientRect();
        this.hint.style.left = `${r.left - frame.left + r.width / 2}px`;
        this.hint.style.top = `${r.top - frame.top + r.height / 2}px`;
        this.hint.style.setProperty("--way", `${r.height * .32}px`);
        const run = this.hintRun = { box, drag: null };
        const wait = ms => new Promise(done => setTimeout(done, ms));
        const calm = this.calm.matches;
        this.element.classList.add("hinting");
        this.hint.className = "be-hint show";
        await wait(calm ? 4500 : 700);
        if (!calm) {
            // Einmal nach oben (nächster Inhalt), einmal nach unten (voriger), jedes Mal zurück
            for (const dir of ["up", "down"]) {
                if (this.hintRun !== run) return;
                run.drag = this.#open(box);
                void box.el.offsetHeight;
                boostFrameRate(1900);
                this.hint.className = `be-hint show ${dir}`;
                this.#place(run.drag, dir === "up" ? -42 : 42, 800);
                await wait(1150);
                if (this.hintRun !== run) return;
                this.hint.className = "be-hint show";
                this.#close(run.drag, 0, 600);
                run.drag = null;
                await wait(850);
            }
        }
        if (this.hintRun !== run) return;
        await wait(calm ? 0 : 900);
        if (this.hintRun === run) this.#stopHint();
    }

    /** Hinweis beenden, auch mittendrin, sobald jemand den Bildschirm berührt oder weiterwischt */
    #stopHint() {
        clearTimeout(this.hintTimer);
        this.hintTimer = null;
        const run = this.hintRun;
        if (!run) return;
        this.hintRun = null;
        if (run.drag) this.#close(run.drag, 0);
        this.element.classList.remove("hinting");
        this.hint.className = "be-hint";
    }

    // ---- Farben: Ziffern je eine Palettenfarbe, Akzente in der mittleren ----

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
 * Diashow in einer Bento-Box: überblendet alle 10 Sekunden zum nächsten Foto (#49).
 * Mehrere Foto-Boxen zeigen möglichst verschiedene Bilder.
 */
class BentoPhotos {
    static #HOLD_MS = 10000; // so lange bleibt ein Bild stehen
    static #shown = new Map(); // welche Box gerade welches Foto zeigt

    constructor(element, isVisible, empty) {
        this.isVisible = isVisible;
        this.empty = empty;
        this.imgs = [0, 1].map(() => {
            const img = document.createElement("img");
            img.alt = "";
            img.decoding = "async";
            return img;
        });
        element.append(...this.imgs, empty);
        this.front = 0;  // welches der beiden <img> gerade zu sehen ist
        this.queue = []; // noch nicht gezeigte Fotos dieser Runde (zufällige Reihenfolge)
        this.current = null;
        this.timer = null;
        this.loading = false;
        this.destroyed = false;
        this.#next(true);
    }

    destroy() {
        this.destroyed = true;
        clearTimeout(this.timer);
        BentoPhotos.#shown.delete(this);
    }

    /** Nur wechseln, solange Bento zu sehen ist (spart Akku bei den anderen Uhren). */
    wake() {
        if (this.timer || this.loading || this.destroyed || !this.isVisible()) return;
        this.timer = setTimeout(() => { this.timer = null; this.#next(false); }, BentoPhotos.#HOLD_MS);
    }

    static #list() {
        if (!nativeBridge || typeof nativeBridge.getPhotos !== "function") return [];
        try {
            const list = JSON.parse(nativeBridge.getPhotos() || "[]");
            return Array.isArray(list) ? list.filter(u => typeof u === "string" && u.startsWith("/photos/")) : [];
        } catch (e) { return []; }
    }

    /** Nächstes Foto: jede Runde in neuer zufälliger Reihenfolge, möglichst keins, das schon zu sehen ist. */
    #pick(list) {
        this.queue = this.queue.filter(u => list.includes(u));
        if (this.queue.length === 0) {
            this.queue = list.slice();
            for (let i = this.queue.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]];
            }
        }
        const visible = [...BentoPhotos.#shown.values()];
        const free = this.queue.findIndex(u => !visible.includes(u));
        return this.queue.splice(Math.max(0, free), 1)[0];
    }

    #next(first) {
        // Die Liste jedes Mal neu holen: neue Fotos aus der App erscheinen ohne Neuladen
        const list = BentoPhotos.#list();
        this.empty.hidden = list.length > 0;
        if (list.length === 0) {
            this.imgs.forEach(img => { img.classList.remove("on"); img.removeAttribute("src"); });
            this.current = null;
            BentoPhotos.#shown.delete(this);
            this.wake();
            return;
        }
        if (!first && !this.isVisible()) return; // weiter geht es beim nächsten wake()
        const url = this.#pick(list);
        if (url === this.current) { this.wake(); return; }
        BentoPhotos.#shown.set(this, url);
        const back = this.imgs[1 - this.front];
        back.src = url;
        this.loading = true;
        // Erst fertig dekodieren, dann überblenden: kein Ruckeln während des Wechsels
        back.decode().then(() => {
            this.loading = false;
            if (this.destroyed) return;
            // Das erste Bild steht sofort da, damit es beim Wischen schon zu sehen ist
            back.style.transition = this.current ? "" : "none";
            if (this.current) boostFrameRate(1900); // Überblenden dauert 1,6 s
            this.imgs[this.front].classList.remove("on");
            back.classList.add("on");
            this.front = 1 - this.front;
            this.current = url;
            this.wake();
        }).catch(() => {
            // Bild kaputt oder gelöscht: beim nächsten Mal ein anderes
            this.loading = false;
            this.wake();
        });
    }
}

/**
 * Himmel (früher „Wetter“): der Himmel über dem eigenen Standort mit Sonne, Mond in seiner echten
 * Phase, Sternen und Wolken, am unteren Rand der Horizont als runder Ausschnitt. Darauf die Uhr
 * (Ziffern rollen wie bei Bento), Datum, Musik, Wetter und Akku. Gezeichnet wird in
 * src/sky/sky.js, einmal pro Minute; Wolken, Regen, Schnee und Blitze bewegen sich darüber
 * (src/sky/weather.js), solange der Stil zu sehen ist. Wetter vom WeatherService; ohne Standort steht der Himmel
 * ungefähr nach der Zeitzone und unten ein Hinweis.
 */
class SkyClock {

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
            this.date.textContent = dateLong(now);
        }
        if (this.started) {
            const hm = digits(now);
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
            this.battery.querySelector(".level").textContent = percent(level);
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
        this.range.textContent = `↑ ${minus(w.hi)}° ↓ ${minus(w.lo)}°`;
    }

    /** Ohne Standort: Längengrad aus der Zeitzone, Breitengrad grob aus der Sommerzeit */
    static #zonePlace() {
        const y = new Date().getFullYear();
        const jan = new Date(y, 0, 1).getTimezoneOffset(), jul = new Date(y, 6, 1).getTimezoneOffset();
        return { lat: jan === jul ? 20 : jan > jul ? 50 : -34, lon: -Math.max(jan, jul) / 4 };
    }

    /** "08:05" vom Wetterdienst im eingestellten Uhrformat */
    static #clockText(hhmm) { return time(...hhmm.split(":").map(Number)); }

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
        const times = !constellation && !moon && w && w.sunrise && w.sunset ? `↑ ${SkyClock.#clockText(w.sunrise)}   ↓ ${SkyClock.#clockText(w.sunset)}` : "";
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
 * Akzentfarbe, sonst wird die Zeitzone als Streifen markiert. Uhr unten links wie bei Bento.
 */
class WorldMapClock {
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
            const hm = digits(now);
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
            short = zoneName(d);
        } catch (e) { /* egal */ }
        const date = dateShort(d);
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
 * Himmelskörper: einer davon groß im Bild, auf Wunsch reihum. Alle außer der Erde zeichnet src/solar/portrait.js, sie bewegen
 * sich je nach Einstellung immer oder nur beim Laden. Voreingestellt ist die Erde, die diese Klasse selbst zeichnet:
 * der Blick aus dem All auf die Erdkugel, die groß vom unteren Rand in den Bildschirm ragt,
 * mit Atmosphäre, dahinter Sterne, Sonne und Mond (echte Stellung und Phase). Tag und Nacht folgen dem echten Sonnenstand (wie bei der
 * Weltkarte), auf der Nachtseite leuchten die Städte. Mit Standort (nur ungefähr und nur, wenn in
 * der App erlaubt) dreht sich die Kugel dorthin und zeigt ihn als Punkt in der Akzentfarbe, sonst
 * steht die eigene Zeitzone in der Mitte. Gezeichnet wird mit WebGL: beim Öffnen dreht sich die
 * Kugel kurz herein, danach nur noch ein Bild pro Minute (außer man dreht oder zoomt sie mit den Fingern). Texturen: tools/earth-textures.py.
 */
class EarthClock {
    static #SPIN_MS = 2400;
    static #HOME_MS = 1800;
    static #IDLE_MS = 7000; // so lange bleibt die Kugel nach dem Drehen oder Zoomen stehen
    static #TURN_AREA = [0.2, 0.8]; // Teil der Breite, in dem ein Finger einen Planeten dreht (nicht bei der Erde)
    static #ZOOM = [0.6, 2.2]; // ganz draußen ist die ganze Kugel zu sehen, ganz drinnen etwa ein Kontinent
    // Lichter und Wolken sind reine Helligkeit: ein Kanal reicht und spart Speicher
    static #TEXTURES = [
        { name: "day", file: "day", color: true }, { name: "lights", file: "lights" }, { name: "clouds", file: "clouds" },
        { name: "moon", file: "moon", color: true },
    ];
    // Sternebenen von hinten nach vorn: wie stark sie Drehen und Zoomen mitmachen
    static #STARS = [
        { name: "skyFar", turn: 0.2, zoom: 0.06 },
        { name: "skyMid", turn: 0.38, zoom: 0.16 },
        { name: "skyNear", turn: 0.62, zoom: 0.3 },
    ];
    static #R = Math.PI / 180;
    // Wie bei Orbit: ~33 Bilder pro Sekunde reichen, abgedunkelt noch weniger
    static #FRAME_MS = 30;
    static #DIMMED_FRAME_MS = 66;
    static #SCALES = [2, 1.5, 1.15]; // höchstens so viele Bildpunkte je CSS-Pixel, schafft das Gerät es nicht, eine Stufe weniger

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
        uniform sampler2D day, lights, clouds, moon;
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
            return starLayer(p, skyFar, skyFov.x, 34., .80, vec2(.015, .021), vec2(.28, .65))
                + starLayer(p, skyMid, skyFov.y, 21., .87, vec2(.018, .030), vec2(.55, 1.2))
                + starLayer(p, skyNear, skyFov.z, 13., .89, vec2(.028, .046), vec2(1.0, 1.6));
        }

        // Mond als Kugel mit rundum aufgelegtem Foto der Oberfläche, beleuchtet aus der Richtung der Sonne
        vec3 addMoon(vec3 sky, vec2 p) {
            vec2 m = (p - moonAt) / disc;
            float r = length(m);
            if (r > 6.) return sky;
            float full = .5 + .5 * dot(moonView[2], moonSun);
            sky += vec3(.30, .36, .48) * full * .22 * exp(-max(r - 1., 0.) * 1.8);
            if (r > 1.) return sky;
            vec3 n = moonView * vec3(m, sqrt(1. - r * r));
            vec2 uv = vec2(atan(n.y, n.x) / (2. * PI) + .5, .5 - asin(clamp(n.z, -1., 1.)) / PI);
            float lod = max(log2(2048. / (2. * PI * disc * radius)), 0.);
            vec3 photo = pow(textureLod(moon, uv, lod).rgb, vec3(1.7)) * 1.75;
            float light = smoothstep(-.04, .30, dot(n, moonSun));
            return mix(sky, photo * (.035 + light), smoothstep(1., 1. - 1.5 / (disc * radius), r));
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
        this.clock = this.element.querySelector(".ea-clock");
        this.date = this.element.querySelector(".ea-date");
        this.marker = this.element.querySelector(".ea-marker");
        this.started = false; // bis zum Hochlaufen stehen die Ziffern auf 0
        this.location = null;
        this.gl = null;
        this.turn = { lon: 0, lat: 0 }; // Grad, um die die Kugel aus der Ausgangslage gedreht ist
        this.zoom = 1;
        this.#show(this.#newView(this.element.querySelector(".ea-globe"), EarthClock.#body(new Date())));
        this.time = 40; // Sekunden, die sich die Szene schon bewegt hat
        this.drawnAt = 0;
        this.running = false;
        this.charging = false;
        this.slow = 0; // Bilder in Folge, die zu lange gebraucht haben
        this.scaleStep = 0;
        this.calm = window.matchMedia("(prefers-reduced-motion: reduce)");

        const roll = k => `<span class="dg" style="color:var(--c${k})"><b>${[...Array(10).keys()].map(i => `<i>${i}</i>`).join("")}</b></span>`;
        this.clock.innerHTML = `${roll(0)}${roll(1)}<span class="colon">:</span>${roll(3)}${roll(4)}`;
        this.rolls = Array.from(this.clock.querySelectorAll(".dg b"));

        this.#enableDragging(); // vor clockClicked, damit Drehen nicht als Antippen zählt
        this.element.addEventListener("click", this.clockClicked.bind(this));
        window.addEventListener("resize", () => this.draw());
        document.addEventListener("visibilitychange", () => { if (!document.hidden) this.updateTime(); });
        this.calm.addEventListener("change", () => this.wake());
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
            this.wake();
            const visible = font_slider.fontIds[font_slider.currentIndex] === EARTH_INDEX;
            if (visible) this.#spinIn(); else { this.draw(); this.element.classList.add("landed"); }
        });
    }

    updateTime() {
        const now = new Date();
        if (this.started) {
            const hm = digits(now);
            this.rolls.forEach((r, i) => { r.style.transform = `translateY(-${hm[i]}em)`; });
        }
        this.#updateLocation();
        this.#updateDate(now);
        this.draw(now);
        this.#rotate(now);
        if (this.portrait || settings.planet.focus === "rotate") readBattery(info => { this.charging = !info || !!info.charging; this.wake(); });
    }

    // ---- Himmelskörper ----

    /** Welcher Himmelskörper jetzt zu sehen ist. Rotierend geht es nach der Uhrzeit reihum, von der Sonne nach außen. */
    static #body(now) {
        const { focus, every } = settings.planet;
        return focus === "rotate" ? BODY_ORDER[Math.floor(now.getTime() / 60000 / every) % BODY_ORDER.length] : focus;
    }

    /** Eine Leinwand mit ihrem Himmelskörper; gl und uniforms kommen beim Laden dazu */
    #newView(canvas, focus) {
        const view = { canvas, focus, portrait: focus === "earth" ? null : new PortraitScene(canvas, focus), gl: null, uniforms: null };
        // Android kann den Grafikspeicher zurückfordern: danach neu aufbauen
        canvas.addEventListener("webglcontextlost", e => {
            e.preventDefault();
            view.gl = null;
            if (this.canvas === canvas) this.gl = null;
        });
        canvas.addEventListener("webglcontextrestored", () => { if (this.canvas === canvas) this.#load(); });
        return view;
    }

    #show(view) {
        this.view = view;
        this.canvas = view.canvas;
        this.portrait = view.portrait;
        this.gl = view.gl;
        this.uniforms = view.uniforms;
        this.element.classList.toggle("portrait", !!view.portrait);
        this.element.classList.toggle("sun", view.focus === "sun");
    }

    /** Rotierend: lädt den nächsten Himmelskörper auf einer zweiten Leinwand und blendet weich um. */
    async #rotate(now) {
        const focus = EarthClock.#body(now);
        if (focus === this.view.focus || this.switching || !this.started || !this.isVisible()) return;
        // Nicht unter dem Finger wegnehmen, dann klappt es eine Minute später
        if (this.turn.lon % 360 || this.turn.lat || this.zoom !== 1) return;
        this.switching = true;
        const old = this.canvas, next = this.#newView(old.cloneNode(false), focus);
        await this.#build(next);
        const touched = this.turn.lon % 360 || this.turn.lat || this.zoom !== 1;
        if (!next.gl || touched) {
            next.gl?.getExtension("WEBGL_lose_context")?.loseContext();
            this.switching = false;
            return;
        }
        next.canvas.style.opacity = 0;
        old.after(next.canvas);
        this.#show(next);
        this.draw();
        void next.canvas.offsetWidth;
        next.canvas.style.opacity = "";
        this.wake();
        setTimeout(() => {
            old.remove();
            // Grafikspeicher sofort frei, nicht erst beim Aufräumen des Browsers
            old.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
            this.switching = false;
        }, 1000);
    }

    // ---- Bewegung (nicht bei der Erde) ----

    isVisible() {
        if (document.hidden || !this.gl) return false;
        if (font_slider.isDragging) return font_slider.fontIds.includes(EARTH_INDEX);
        return font_slider.fontIds[font_slider.currentIndex] === EARTH_INDEX;
    }

    get moving() {
        const { motion } = settings.planet;
        return !!this.portrait && !this.calm.matches && (motion === "always" || (motion === "charging" && this.charging));
    }

    /** Läuft nur, solange der Stil zu sehen ist und sich bewegen darf, sonst bleibt es bei einem Bild pro Minute. */
    wake() {
        if (this.running || !this.moving || !this.isVisible()) return;
        this.running = true;
        this.slow = 0;
        this.drawnAt = performance.now(); // die Pause zählt nicht als Bewegung
        let last = 0;
        const frame = now => {
            if (!this.moving || !this.isVisible()) { this.running = false; this.draw(); return; }
            const pause = Math.max(this.portrait.portrait.pause || 0, timeout_overlay.isVisible ? EarthClock.#DIMMED_FRAME_MS : EarthClock.#FRAME_MS);
            // Beim Drehen zeichnet schon der Finger
            if (performance.now() - this.drawnAt > pause / 2) this.draw();
            if (last) this.#watchSpeed(now - last, pause);
            last = now;
            setTimeout(() => requestAnimationFrame(frame), pause - 8);
        };
        requestAnimationFrame(frame);
    }

    /** Kommt das Gerät dauerhaft nicht mit, wird das Bild gröber statt ruckelig. */
    #watchSpeed(ms, pause) {
        this.slow = ms > pause * 1.8 ? this.slow + 1 : Math.max(0, this.slow - 1);
        if (this.slow < 25 || this.scaleStep === EarthClock.#SCALES.length - 1) return;
        this.scaleStep++;
        this.slow = 0;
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
        const day = weekday(d), date = dayMonth(d);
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
                // Jupiter füllt fast das ganze Bild: am Rand bleibt Platz zum Wischen
                const [min, max] = EarthClock.#TURN_AREA, share = (p.x - left) / el.clientWidth;
                if (this.portrait && (share < min || share > max)) return;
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
        // Gekippte Planeten drehen sich um ihre eigene Achse, der Finger bewegt sich im Bild
        const roll = (this.portrait?.roll || 0) * EarthClock.#R, x = dx, y = dy;
        dx = x * Math.cos(roll) - y * Math.sin(roll);
        dy = y * Math.cos(roll) + x * Math.sin(roll);
        this.turn = {
            lon: this.turn.lon - dx * deg,
            lat: Math.max(-85, Math.min(85, home + this.turn.lat + dy * deg)) - home,
        };
    }

    // ---- WebGL ----

    async #load() {
        const { view } = this;
        await this.#build(view);
        if (this.view !== view || !view.gl) return;
        this.#show(view);
        this.draw();
        this.wake();
    }

    /** Lädt die Texturen und baut das Programm. Ohne WebGL 2 bleibt die schlichte Kugel aus dem CSS. */
    async #build(view) {
        const C = EarthClock;
        if (view.portrait) {
            try {
                if (await view.portrait.load()) view.gl = view.portrait.gl;
            } catch (e) {
                console.warn("Himmelskörper: WebGL nicht verfügbar", e);
            }
            return;
        }
        try {
            const images = await Promise.all(C.#TEXTURES.map(async ({ file }) => {
                const img = new Image();
                img.src = `./src/earth/${file}.webp`;
                await img.decode();
                return img;
            }));
            const gl = view.canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false });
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
            view.uniforms = Object.fromEntries(["centre", "radius", "view", "sun", "drift", "star", "sunAt", "moonAt", "moonView", "moonSun", "disc", "skyFov", ...C.#STARS.map(l => l.name)]
                .map(n => [n, gl.getUniformLocation(program, n)]));
            view.gl = gl;
        } catch (e) {
            console.warn("Erde: WebGL nicht verfügbar", e);
        }
    }

    draw(now = new Date()) {
        const w = this.element.clientWidth, h = this.element.clientHeight;
        if (!w || !h) return; // Uhr-Stil abgewählt
        if (this.portrait) { this.#drawPortrait(w, h); return; }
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
        // Mond: Stellung und Phase sind echt, seine Vorderseite zeigt immer zur Erde. Die Kugel steht fest
        // im Raum: Dreht man sich um die Erde, sieht man den Mond von unten, von oben oder von der Seite.
        const over = moonOverEarth(now.getTime()), moonDir = toScreen(over.dec, over.lon), m = inSky(moonDir);
        const toEarth = moonDir.map(v => -v), pole = [0, north[2], front[2]];
        const moonNorth = unit(pole.map((v, i) => v - toEarth[i] * dot(pole, toEarth)));
        const moonAxes = [toEarth, cross(moonNorth, toEarth), moonNorth]; // auf den Bildschirm bezogen
        const light = localAxes(moonDir).map(a => dot(a, sunDir)); // Sonne, vom Bildschirm am Mond aus gesehen
        gl.uniform2f(u.moonAt, m.x * m.angle / fov, m.y * m.angle / fov);
        gl.uniformMatrix3fv(u.moonView, false, [0, 1, 2].flatMap(i => moonAxes.map(a => a[i])));
        gl.uniform3fv(u.moonSun, moonAxes.map(a => dot(a, light)));
        gl.uniform1f(u.disc, h * 0.05 * depth / radius);

        for (const layer of C.#STARS) gl.uniformMatrix3fv(u[layer.name], false, axes(layer.turn).flat());
        gl.uniform3fv(u.skyFov, C.#STARS.map(layer => 0.8 * Math.pow(this.zoom, 1 - layer.zoom)));
        gl.uniform1f(u.star, h * dpr / 22);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    #drawPortrait(w, h) {
        this.globe = this.portrait.globe(w, h, this.zoom);
        this.marker.hidden = true;
        if (!this.gl) return;
        const now = performance.now(), { running, turn, zoom } = this;
        // Nach einem Tag von vorn, sonst wird die Zeit für die Grafik zu ungenau
        if (running) this.time = (this.time + Math.min(100, now - this.drawnAt) / 1000) % 86400;
        this.drawnAt = now;
        const scale = Math.min(window.devicePixelRatio || 1, EarthClock.#SCALES[this.scaleStep]);
        this.portrait.draw({ w, h, scale, turn, zoom, time: this.time, moving: running });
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
 * (src/solar/solar.js). Oben rechts die Uhr, oben links Wetter, unten Datum und laufende Musik. In der Mitte dreht
 * ein Finger die Ansicht, zwei Finger zoomen überall, Antippen fliegt zu einem Planeten. Nach ein paar
 * Sekunden Ruhe geht es von selbst zurück, zum ganzen System oder zum gewählten Planeten. Rotierend
 * wechselt dieses Ziel von selbst, reihum durchs ganze System. Am linken und rechten Rand wechselt Wischen den Uhr-Stil.
 */
class OrbitClock {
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
        const { view, focus, tail, speed, names } = settings.orbit;
        this.scene = new SolarScene(this.element.querySelector(".or-space"), { view, focus, tail, speed });
        this.since = OrbitClock.#minute(new Date()); // ab hier zählt die Rotation
        this.names = names ? PLANETS.map(p => {
            const label = document.createElement("span");
            label.textContent = t(p.id);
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
        const line = this.element.querySelector(".or-media");
        media.subscribe(d => MediaInfo.showLine(line, d));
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
        this.scene.onLoad = () => { if (!this.running) this.scene.draw(); };
        this.scene.draw(); // liegt schon bereit, wenn man herüberwischt
        this.wake();
    }

    updateTime() {
        const now = new Date();
        if (this.started) {
            const hm = digits(now);
            this.rolls.forEach((r, i) => { r.style.transform = `translateY(-${hm[i]}em)`; });
        }
        this.#updateDate(now);
        this.#showWeather();
        if (settings.orbit.focus === "rotate") this.#rotate(now);
    }

    static #minute(d) { return Math.floor(d.getTime() / 60000); }

    /**
     * Reihum: ganzes System, Merkur bis Pluto, dann von vorn. Losfliegen macht die Szene selbst, sobald
     * eine Weile kein Finger im Spiel war.
     */
    #rotate(now) {
        const n = FOCUS.length, stops = Math.floor((OrbitClock.#minute(now) - this.since) / settings.orbit.every);
        this.scene.focus = ((stops % n) + n) % n - 1; // -1 = ganzes System
    }

    #updateDate(d) {
        const day = weekday(d), date = dayMonth(d);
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
            this.#showPlanet(scene.target);
            // Beim dauerhaft gewählten Planeten steht der Name nur da, wenn Planetennamen oder weitere Infos eingeschaltet sind
            this.planet.classList.toggle("on", scene.target >= 0 && (scene.target !== scene.focus || this.names.length > 0 || settings.orbit.info.some(key => key !== "year")));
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
        boostFrameRate(this.scene.duration * 1000 + 300);
        this.wake();
    }

    #showPlanet(index) {
        if (index < 0 || this.shownPlanet === index) return;
        this.shownPlanet = index;
        const b = document.createElement("b");
        b.textContent = t(PLANETS[index].id);
        const { info, infoName } = settings.orbit, lines = [];
        if (info.includes("year")) lines.push(t("orbitTakes", duration(...PLANETS[index].year)));
        const { day, speed: kmh } = factsOf(PLANETS[index]);
        if (info.includes("day")) {
            const length = day < 3 ? duration(Math.round(day * 240) / 10, "hour") : duration(day < 20 ? Math.round(day * 10) / 10 : Math.round(day), "day");
            lines.push(t("dayTakes", length));
        }
        if (info.includes("speed")) lines.push(t("orbitSpeed", speed(kmh)));
        this.planet.replaceChildren(...(infoName ? [b] : []), ...lines.map(text => {
            const line = document.createElement("div");
            line.textContent = text;
            return line;
        }));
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
 * Schwarm: Vögel, Fische oder Leuchtkäfer über den ganzen Bildschirm (src/swarm/), welcher davon, steht in den
 * Einstellungen. Unten links Uhr und Datum (oben links liegt der Menü-Button), unten rechts laufende Musik.
 * Antippen scheucht Vögel und Fische auf, bei den Leuchtkäfern läuft eine Lichtwelle los.
 */
class SwarmClock {
    // Schnelle Bewegung braucht viele und gleichmäßige Bilder: jedes Bild des Displays, ab 120 Hz jedes zweite.
    // Kürzere Abstände als diesen auslassen, so bleibt der Takt ein festes Vielfaches der Bildrate.
    static #MIN_FRAME_MS = 10.5;
    static #SLOW_FRAME_MS = 20; // dauern die Bilder im Schnitt länger, rechnet die Szene mit weniger Pixeln
    static #BOOST_MS = 3000;

    constructor() {
        this.element = $id("swarm");
        this.clock = this.element.querySelector(".sw-clock");
        this.date = this.element.querySelector(".sw-date");
        this.started = false; // bis zum Hochlaufen stehen die Ziffern auf 0
        this.running = false;
        this.ready = false;
        this.calm = window.matchMedia("(prefers-reduced-motion: reduce)");
        this.scene = new SwarmScene(this.element.querySelector(".sw-scene"), settings.swarm);

        const roll = k => `<span class="dg" style="color:var(--c${k})"><b>${[...Array(10).keys()].map(i => `<i>${i}</i>`).join("")}</b></span>`;
        this.clock.innerHTML = `${roll(0)}${roll(1)}<span class="colon">:</span>${roll(3)}${roll(4)}`;
        this.rolls = Array.from(this.clock.querySelectorAll(".dg b"));

        this.element.addEventListener("click", this.clockClicked.bind(this));
        window.addEventListener("resize", () => { this.#still(); this.wake(); });
        document.addEventListener("visibilitychange", () => { if (!document.hidden) { this.updateTime(); this.wake(); } });
        this.calm.addEventListener("change", () => this.wake());
        const line = this.element.querySelector(".sw-media");
        media.subscribe(d => MediaInfo.showLine(line, d));
        this.#updateDate(new Date());
    }

    roll() {
        this.started = true;
        this.updateTime();
        this.element.classList.add("shown");
        // Die Szene nur vorbereiten, wenn der Stil gewählt ist, und ohne das Hochlaufen einer anderen Uhr zu stören
        if (!font_slider.fontIds.includes(SWARM_INDEX)) return;
        if (font_slider.fontIds[font_slider.currentIndex] === SWARM_INDEX) this.#setup();
        else setTimeout(() => this.#setup(), 1300);
    }

    async #setup() {
        try {
            await this.scene.setup();
        } catch (e) {
            console.warn("Schwarm: Grafik nicht verfügbar", e);
            return;
        }
        this.ready = true;
        this.element.classList.add("ready"); // blendet die Szene ein
        this.wake();
    }

    updateTime() {
        const now = new Date();
        if (this.started) {
            const hm = digits(now);
            this.rolls.forEach((r, i) => { r.style.transform = `translateY(-${hm[i]}em)`; });
        }
        this.#updateDate(now);
        this.scene.updateLight(now, !this.isVisible() || this.calm.matches);
        this.#still();
    }

    #updateDate(d) {
        const day = weekday(d), date = dayMonth(d);
        if (this.date.dataset.text === day + date) return;
        this.date.dataset.text = day + date;
        const b = document.createElement("b");
        b.textContent = day;
        this.date.replaceChildren(b, ` ${date}`);
    }

    /** Steht die Szene gerade, trotzdem einmal zeichnen: neues Licht, neue Größe, bereit fürs Herüberwischen. */
    #still() { if (this.ready && !this.running) this.scene.draw(); }

    /** Läuft nur, solange der Stil zu sehen ist (spart Akku bei den anderen Uhren). */
    isVisible() {
        if (document.hidden || !this.ready || !this.scene.swarm) return false;
        if (font_slider.isDragging) return font_slider.fontIds.includes(SWARM_INDEX);
        return font_slider.fontIds[font_slider.currentIndex] === SWARM_INDEX;
    }

    wake() {
        if (this.running || this.calm.matches || !this.isVisible()) return;
        this.running = true;
        let last = performance.now(), boosted = -Infinity, since = 0, frames = 0;
        const frame = now => {
            if (!this.isVisible() || this.calm.matches) { this.running = false; return; }
            requestAnimationFrame(frame);
            if (now - last < SwarmClock.#MIN_FRAME_MS) return;
            this.scene.step(Math.min(0.12, (now - last) / 1000));
            last = now;
            this.scene.draw();
            // Sonst regelt das System das Display herunter und es ruckelt; abgedunkelt darf es selbst entscheiden
            if (!timeout_overlay.isVisible && now - boosted > SwarmClock.#BOOST_MS / 2) {
                boosted = now;
                boostFrameRate(SwarmClock.#BOOST_MS);
            }
            if (font_slider.isDragging || !since) { since = now; frames = 0; }
            else if (++frames === 60) {
                this.#adapt((now - since) / frames);
                since = now;
                frames = 0;
            }
        };
        requestAnimationFrame(frame);
    }

    /**
     * Kommt das Gerät nicht hinterher, stufenweise weniger Pixel. Hilft auch die kleinste Stufe nicht, liegt es
     * nicht an der Grafik (etwa im Energiesparmodus): dann zurück zur vollen Schärfe und dabei bleiben.
     */
    #adapt(ms) {
        if (this.settled || ms < SwarmClock.#SLOW_FRAME_MS) { this.slow = 0; return; }
        this.slow = (this.slow || 0) + 1;
        if (this.slow < 2) return; // ein einzelner Hänger zählt nicht
        this.slow = 0;
        this.slowest ??= ms;
        if (this.scene.slower()) return;
        this.settled = true;
        if (ms > this.slowest * .9) this.scene.quality = 1;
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
    }

    clockClicked(e) {
        const { left, top } = this.element.getBoundingClientRect();
        this.scene.tap(e.clientX - left, e.clientY - top);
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
            this.element.querySelector("span").textContent = t("close");
            this.element.setAttribute("aria-label", t("closeStandby"));
            this.hint.textContent = t("closeHint");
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
 * Beide bestehen aus 60 Segmenten mit spitzen Enden wie bei den Ziffern: außen kommt jede Minute
 * eins dazu (Verlauf über die ersten drei Palettenfarben), innen jede Sekunde. Neue Segmente faden
 * ein, sonst bewegt sich nichts.
 * In der Mitte 7-Segment-Ziffern, jede in ihrer Palettenfarbe wie bei Nunito, Sekunden oben rechts.
 *
 * Alles ist SVG, das sich nur ändert, wenn die Sekunde wechselt; das Einfaden macht CSS.
 */
class LoadbarClock {
    static #SEGMENTS = { 0: "abcdef", 1: "bc", 2: "abged", 3: "abgcd", 4: "fgbc", 5: "afgcd", 6: "afgedc", 7: "abc", 8: "abcdefg", 9: "abcdfg" };

    constructor() {
        this.element = $id("loadbar");
        this.face = this.element.querySelector(".lb-face");
        this.digitsSvg = this.element.querySelector(".lb-digits");
        this.timer = null;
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
     * at(f) liefert Punkt und Normale nach innen, L ist der Umfang.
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
        return { at, L };
    }

    /** 60 Segmente mit spitzen Enden entlang des Rahmens, je einmal als Spur und einmal leuchtend */
    #ring(frame, width, gap, cls) {
        const half = width / 2, tip = half / frame.L, g = gap / 2 / frame.L, STEPS = 14;
        const point = (f, off) => {
            const [x, y, nx, ny] = frame.at(f);
            return `${(x + nx * off).toFixed(1)},${(y + ny * off).toFixed(1)}`;
        };
        let track = "", lit = "";
        for (let i = 0; i < 60; i++) {
            const from = i / 60 + g, to = (i + 1) / 60 - g;
            const outer = [], inner = [];
            for (let k = 0; k <= STEPS; k++) { // Zwischenpunkte für die runden Ecken
                const f = from + tip + (to - from - 2 * tip) * k / STEPS;
                outer.push(point(f, -half));
                inner.unshift(point(f, half));
            }
            const p = `points="${[point(from, 0), ...outer, point(to, 0), ...inner].join(" ")}"`;
            track += `<polygon ${p}/>`;
            lit += `<polygon ${p}/>`;
        }
        return `<g class="lb-track ${cls}">${track}</g><g class="lb-lit ${cls}">${lit}</g>`;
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
        const inner = this.#frame(w, h, 62 * u, R);

        // Balken und die zwölf Fünf-Minuten-Striche; die Minuten zählen die Segmente selbst
        let s = this.#ring(this.#frame(w, h, 30 * u, R), 18 * u, 5 * u, "outer") + this.#ring(inner, 7 * u, 7 * u, "inner");
        for (let i = 0; i < 12; i++) {
            const [x, y, nx, ny] = inner.at(i / 12), a = 18 * u, b = 52 * u;
            s += `<line x1="${(x + nx * a).toFixed(1)}" y1="${(y + ny * a).toFixed(1)}" x2="${(x + nx * b).toFixed(1)}" y2="${(y + ny * b).toFixed(1)}" stroke-width="${(7 * u).toFixed(2)}"/>`;
        }
        this.face.setAttribute("viewBox", `0 0 ${w} ${h}`);
        this.face.innerHTML = s;
        this.rings = ["outer", "inner"].map(c => ({ segs: Array.from(this.face.querySelectorAll(`.lb-lit.${c} polygon`)), n: 0 }));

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

        this.#paintRing();
        this.draw();
    }

    /** Farbe je Segment: außen Verlauf über die ersten drei Palettenfarben (innen per CSS) */
    #paintRing() {
        if (!this.size) return;
        const p = (this.palette || Array(5).fill(settings.noPalette)).slice(0, 3)
            .map(c => [1, 3, 5, 7].map(i => parseInt(c.slice(i, i + 2) || "ff", 16)));
        this.rings[0].segs.forEach((seg, i) => {
            const f = i / 59 * 2, [a, b] = f < 1 ? [p[0], p[1]] : [p[1], p[2]], t = f < 1 ? f : f - 1;
            const [r, g, bl, al] = a.map((v, k) => v + (b[k] - v) * t);
            seg.style.fill = `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(bl)}, ${(al / 255).toFixed(3)})`;
        });
    }

    /**
     * Die ersten n Segmente leuchten. Ändert sich nur, wenn n wechselt.
     */
    #fill(ring, n) {
        if (ring.n === n) return;
        ring.n = n;
        ring.segs.forEach((seg, i) => seg.classList.toggle("on", i < n));
    }

    draw() {
        if (!this.size) return;
        const d = new Date();
        const m = d.getMinutes(), s = d.getSeconds();
        // Zur vollen Minute und Stunde fadet noch das 60. Segment ein und schließt den Ring,
        // eine Sekunde später fadet er aus und beginnt neu
        this.#fill(this.rings[0], m === 0 && s === 0 ? 60 : m);
        this.#fill(this.rings[1], s === 0 ? 60 : s);

        // Ziffern nur anfassen, wenn sich eine ändert
        const pad = v => String(v).padStart(2, "0");
        const str = pad(shownHour(d.getHours())) + pad(d.getMinutes()) + pad(d.getSeconds());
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

    /** Zeichnet sofort und dann genau einmal pro Sekunde, solange die Uhr zu sehen ist */
    wake() {
        clearTimeout(this.timer);
        if (!this.isVisible()) return;
        this.draw();
        this.timer = setTimeout(() => this.wake(), 1005 - Date.now() % 1000);
    }

    /** Beim Öffnen: Balken und Ziffern faden zusammen ein, nichts läuft hoch */
    roll() {
        this.draw();
        this.element.classList.add("ready");
        this.wake();
    }

    updateTime() { /* läuft selbst per Timer */ }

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
        this.#paintRing();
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
 * Gemeinsamer Wetterdienst für Bento, Himmel und Orbit. Daten von Open-Meteo (ohne Konto) mit
 * dem ungefähren Standort aus der App, alle 30 Minuten neu, dazwischen aus dem Speicher.
 * Ohne Standort (Wetter in der App aus oder nicht erlaubt) bekommen die Uhren null.
 * Geladen wird nur, wenn Bento, Himmel oder Orbit unter den gewählten Uhr-Stilen sind.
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

    /** Standort aus der App als {lat, lon}; Bento, Himmel und Orbit haben je einen eigenen Schalter. */
    static #read(fn) {
        if (!nativeBridge || typeof nativeBridge[fn] !== "function") return null;
        try {
            const [lat, lon] = String(nativeBridge[fn]() || "").split(",").map(Number);
            return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
        } catch (e) { return null; }
    }

    /** Wetter in Bento eingeschaltet (und Standort bekannt)? */
    get forBento() { return font_slider.fontIds.includes(BENTO_INDEX) && !!WeatherService.#read("getLocation"); }

    /**
     * Standort für den Stil „Himmel“. Die Web-App kommt per Update oft früher an als die App selbst:
     * Kennt die installierte App den eigenen Schalter noch nicht, gilt der Wetter-Schalter von Bento.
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
        return (font_slider.fontIds.includes(BENTO_INDEX) ? WeatherService.#read("getLocation") : null)
            || (font_slider.fontIds.includes(WEATHER_INDEX) ? WeatherService.#styleLocation() : null)
            || (font_slider.fontIds.includes(ORBIT_INDEX) ? WeatherService.#orbitLocation() : null);
    }

    #readCache() {
        try { return JSON.parse(localStorage.getItem(WeatherService.#KEY) || "null"); } catch (e) { return null; }
    }

    /** Gespeichertes Wetter nur, solange es nicht zu alt ist und von heute stammt */
    #usable(c, maxAge) {
        return c && !!c.fahrenheit === FAHRENHEIT && Date.now() - c.time < maxAge && c.date === WeatherService.today();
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
            + "&timezone=auto&forecast_days=1"
            + (FAHRENHEIT ? "&temperature_unit=fahrenheit" : "");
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
                    fahrenheit: FAHRENHEIT,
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
        if (code === 0) return [day ? "sun" : "moon", day ? t("sunny") : t("clear")];
        if (code === 1) return [day ? "sun" : "moon", t("mostlyClear")];
        if (code === 2) return ["partly", t("partlyCloudy")];
        if (code === 3) return ["cloud", t("cloudy")];
        if (code === 45 || code === 48) return ["fog", t("fog")];
        if (code >= 51 && code <= 57) return ["rain", t("drizzle")];
        if (code === 66 || code === 67) return ["rain", t("freezingRain")];
        if (code >= 61 && code <= 65) return ["rain", t("rain")];
        if (code >= 71 && code <= 77) return ["snow", t("snow")];
        if (code >= 80 && code <= 82) return ["rain", t("showers")];
        if (code === 85 || code === 86) return ["snow", t("snowShowers")];
        if (code >= 95) return ["storm", t("thunderstorm")];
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

    /** Gibt eine Funktion zum Abmelden zurück */
    subscribe(fn) {
        this.listeners.push(fn);
        fn(this.data);
        return () => { this.listeners = this.listeners.filter(f => f !== fn); };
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

    /** Zeile „♪ Titel · Interpret“ für Weltkarte, Himmel und Erde: nur solange wirklich etwas spielt. */
    static showLine(el, d) {
        const on = !!(d && d.playing);
        el.hidden = !on;
        if (!on) return;
        el.querySelector(".np-title").textContent = String(d.title || "");
        el.querySelector(".np-artist").textContent = String(d.artist || "");
    }
}

/**
 * Musikplayer mit Cover, Titel, Interpret und Steuerung für Bento (#63), nur zu sehen,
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
        this.destroy = media.subscribe(d => this.#show(d));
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
translatePage();
if (nativeBridge) document.documentElement.classList.add("has-native");

// settings instance
const settings = new Settings();

// Position der Uhren unter den Uhr-Stilen (Slide-Reihenfolge in index.html)
const NUNITO_INDEX = 0;
const ANALOG_INDEX = 1;
const BENTO_INDEX = 2; // Platz 5 (früher „Galerie“) bleibt leer, siehe Settings
const LOADBAR_INDEX = 4;
const WEATHER_INDEX = 6;
const EARTH_INDEX = 7;
const ORBIT_INDEX = 8;
const SWARM_INDEX = 9;

// font_slider instance
const font_slider = new FontSlider();

// font_snackbar instance
const font_snackbar = new FontSnackBar();

// laufende Musik (#63), vor den Uhren, die sich dafür anmelden
const media = new MediaInfo();

// gemeinsames Wetter für Bento, Himmel und Orbit, vor den Uhren, die sich dafür anmelden
const weather = new WeatherService();
document.addEventListener("visibilitychange", () => { if (!document.hidden) weather.refresh(); });

// playful clock instance
const nunito_clock = new NunitoClock();
const analog_clock = new AnalogClock();
const bento_clock = new BentoClock();
const world_clock = new WorldMapClock();
const loadbar_clock = new LoadbarClock();
const sky_clock = new SkyClock();
const earth_clock = new EarthClock();
const orbit_clock = new OrbitClock();
const swarm_clock = new SwarmClock();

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
    () => { nunito_clock.updateTime(); bento_clock.updateTime(); world_clock.updateTime(); sky_clock.updateTime(); earth_clock.updateTime(); orbit_clock.updateTime(); swarm_clock.updateTime(); media.refresh(); weather.refresh(); },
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
