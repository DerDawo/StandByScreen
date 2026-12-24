# Hinweise für Änderungen

- Jede Änderung, die Nutzer bemerken, bekommt einen Eintrag in `CHANGELOG.md` im
  Abschnitt `## Nächster Build` ganz oben, unter `### Neu`, `### Verbessert` oder
  `### Behoben`. Gibt es den Abschnitt nicht, oben über dem ersten `## Build …` anlegen
  (mit `---` darunter). Kurz, auf Deutsch, in Alltagssprache, aus Sicht der Nutzer
  (keine Dateinamen oder Klassen). Bestehende Build-Abschnitte nicht ändern.
- Die CI macht beim Build auf `main` aus `## Nächster Build` einen Abschnitt
  `## Build <Nummer>` (`tools/changelog.py`) und schreibt das nach `main` zurück.
- Beim Versions-Tag (z. B. `1.1.0`) vorher einen kurzen Abschnitt `## 1.1.0` über den
  Build-Abschnitten anlegen (was die Version seit der letzten bringt). Die CI übernimmt
  ihn als Text des GitHub-Releases.
