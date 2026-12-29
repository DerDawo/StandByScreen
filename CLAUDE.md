# Hinweise für Änderungen

- Jede Änderung, die Nutzer bemerken, bekommt einen Eintrag in `CHANGELOG.md` im
  Abschnitt `## Nächster Build` ganz oben, unter `### Neu`, `### Verbessert` oder
  `### Behoben`. Gibt es den Abschnitt nicht, oben über dem ersten `## Build …` anlegen
  (mit `---` darunter). Kurz, auf Deutsch, in Alltagssprache, aus Sicht der Nutzer
  (keine Dateinamen oder Klassen). Bestehende Build-Abschnitte nicht ändern.
- Jeden dieser Einträge auch in alle `changelog/<sprache>.md` übersetzen, dort unter `## Next build`
  mit den Gruppen `### New`, `### Improved` und `### Fixed` (gleich viele Einträge wie auf Deutsch).
- Texte nie fest in den Code schreiben, sondern in **allen** Sprachen anlegen: App-Texte in
  `android/app/src/main/res/values*/strings.xml` (Englisch in `values/`), Texte der Uhren in
  `src/i18n/<sprache>.js`. Datum, Uhrzeit und Zahlen über `Lang.kt` bzw. `src/i18n/index.js`
  formatieren. Kurz halten: viele Sprachen brauchen mehr Platz als Deutsch.
  `python3 tools/check-i18n.py` meldet, was fehlt (läuft auch in der CI).
- Die CI macht beim Build auf `main` aus `## Nächster Build` einen Abschnitt
  `## Build <Nummer>` (`tools/changelog.py`, alle Sprachen) und schreibt das nach `main` zurück.
- Beim Versions-Tag (z. B. `1.1.0`) vorher einen kurzen Abschnitt `## 1.1.0` über den
  Build-Abschnitten anlegen (was die Version seit der letzten bringt). Die CI übernimmt
  ihn als Text des GitHub-Releases. Denselben Abschnitt auch in
  `changelog/en.md` anlegen.
