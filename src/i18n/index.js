/**
 * Texte und Formate der Uhren in der Sprache des Handys.
 *
 * Welche Sprache gilt, sagt die App (StandbyNative.getLocale, siehe Lang.kt), damit Uhren und
 * App-Menüs immer gleich sind. Im Browser und in älteren App-Versionen gilt die erste passende
 * Sprache des Browsers. Fehlt sie, ist es Englisch.
 *
 * Neue Texte: Schlüssel in allen Dateien dieses Ordners anlegen, tools/check-i18n.py prüft das.
 */
import ar from "./ar.js";
import cs from "./cs.js";
import de from "./de.js";
import en from "./en.js";
import es from "./es.js";
import fr from "./fr.js";
import hi from "./hi.js";
import it from "./it.js";
import ja from "./ja.js";
import ko from "./ko.js";
import nl from "./nl.js";
import pl from "./pl.js";
import pt from "./pt.js";
import ru from "./ru.js";
import tr from "./tr.js";
import uk from "./uk.js";
import zh from "./zh.js";

const TEXTS = { ar, cs, de, en, es, fr, hi, it, ja, ko, nl, pl, pt, ru, tr, uk, zh };

/** {locale, hour24, firstDay (0 = Sonntag), fahrenheit} */
function fromApp() {
    const b = window.StandbyNative;
    if (!b || typeof b.getLocale !== "function") return null;
    try { return JSON.parse(b.getLocale() || "null"); } catch (e) { return null; }
}

const language = tag => String(tag).toLowerCase().split("-")[0];

function fromBrowser() {
    const locale = (navigator.languages || [navigator.language]).find(l => TEXTS[language(l)]) || "en";
    let region = "", hour24 = true, firstDay = 1;
    try {
        const system = new Intl.Locale(navigator.language).maximize();
        region = system.region || "";
        const week = typeof system.getWeekInfo === "function" ? system.getWeekInfo() : system.weekInfo;
        if (week) firstDay = week.firstDay % 7;
        hour24 = !new Intl.DateTimeFormat(navigator.language, { hour: "numeric" }).resolvedOptions().hour12;
    } catch (e) { /* älterer Browser: 24 Stunden, Montag, °C */ }
    return { locale, hour24, firstDay, fahrenheit: ["US", "BS", "BZ", "KY", "LR", "PW"].includes(region) };
}

const info = fromApp() || fromBrowser();
export const LANG = TEXTS[language(info.locale)] ? language(info.locale) : "en";
// Ziffern immer 0–9, passend zur Uhr
const LOCALE = `${LANG === language(info.locale) ? String(info.locale).split("-u-")[0] : "en"}-u-nu-latn`;
export const FAHRENHEIT = !!info.fahrenheit;
export const FIRST_DAY = Number.isInteger(info.firstDay) ? info.firstDay : 1;
const HOUR24 = info.hour24 !== false;

/** Text zum Schlüssel; {0}, {1} … werden durch die weiteren Angaben ersetzt. */
export function t(key, ...values) {
    const text = TEXTS[LANG][key] ?? en[key] ?? key;
    return text.replace(/\{(\d)\}/g, (_, i) => values[i] ?? "");
}

/** Feste Texte in index.html: data-t = Inhalt, data-t-label = Vorlesetext. */
export function translatePage(root = document) {
    root.querySelectorAll("[data-t]").forEach(el => { el.textContent = t(el.dataset.t); });
    root.querySelectorAll("[data-t-label]").forEach(el => el.setAttribute("aria-label", t(el.dataset.tLabel)));
    root.querySelectorAll("template").forEach(el => translatePage(el.content));
}
document.documentElement.lang = LANG;

const formats = new Map();
/** Datum nach Intl-Angaben, am Anfang groß („Lunes“ statt „lunes“). */
function date(d, options) {
    const key = JSON.stringify(options);
    if (!formats.has(key)) formats.set(key, new Intl.DateTimeFormat(LOCALE, options));
    const s = formats.get(key).format(d);
    return s.charAt(0).toLocaleUpperCase(LOCALE) + s.slice(1);
}

/** „Dienstag, 29. Dezember“ */
export const dateLong = d => date(d, { weekday: "long", day: "numeric", month: "long" });
/** „Di., 29. Dez.“ */
export const dateShort = d => date(d, { weekday: "short", day: "numeric", month: "short" });
/** „29. Dezember“ */
export const dayMonth = d => date(d, { day: "numeric", month: "long" });
/** „29.12.“ */
export const dayMonthShort = d => date(d, { day: "numeric", month: "numeric" });
export const weekday = d => date(d, { weekday: "long" });
export const month = d => date(d, { month: "long" });

/** Kopf der Kalenderspalten, ab dem ersten Wochentag der Region: „Mo“, „Di“ … */
export function weekdays() {
    const names = style => [...Array(7).keys()].map(i =>
        date(new Date(2023, 0, 1 + FIRST_DAY + i), { weekday: style }).replace(/\.$/, ""));
    const short = names("short");
    // Manche Sprachen kürzen kaum ab („Niedz.“), dann passt nur der Anfangsbuchstabe
    return short.some(n => n.length > 4) ? names("narrow") : short;
}

/** Name der Zeitzone, z. B. „MEZ“ */
export function zoneName(d) {
    const part = new Intl.DateTimeFormat(LOCALE, { timeZoneName: "short" }).formatToParts(d).find(p => p.type === "timeZoneName");
    return part ? part.value : "";
}

/** Stunde, wie sie die Uhren zeigen (0–23 oder 1–12) */
export const shownHour = h => HOUR24 ? h : h % 12 || 12;
/** Vier Ziffern HHMM für die Uhren */
export const digits = d => String(shownHour(d.getHours())).padStart(2, "0") + String(d.getMinutes()).padStart(2, "0");
/** Uhrzeit in Texten: „8:05“ */
export const time = (h, m) => `${shownHour(h)}:${String(m).padStart(2, "0")}`;
/** Volle Stunde der Wettervorschau: „08:00“ */
export const fullHour = h => `${String(shownHour(h)).padStart(HOUR24 ? 2 : 1, "0")}:00`;

/** „82 %“ */
export const percent = n => new Intl.NumberFormat(LOCALE, { style: "percent" }).format(n / 100);
/** „88 Tage“, „1,9 Jahre“ */
export const duration = (n, unit) => new Intl.NumberFormat(LOCALE, { style: "unit", unit, unitDisplay: "long" }).format(n);
/** „107.200 km/h“, auf Hunderter gerundet */
export const speed = kmh => new Intl.NumberFormat(LOCALE, { style: "unit", unit: "kilometer-per-hour" }).format(Math.round(kmh / 100) * 100);
/** „vor 5 Min.“ */
export const ago = (n, unit) => new Intl.RelativeTimeFormat(LOCALE, { style: "short" }).format(-n, unit);
