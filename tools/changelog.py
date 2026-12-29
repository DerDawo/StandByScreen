#!/usr/bin/env python3
"""Release Notes je Build.

Neue Einträge stehen in CHANGELOG.md im Abschnitt "## Nächster Build" und übersetzt in
changelog/<sprache>.md im Abschnitt "## Next build". Die CI macht daraus beim Build auf
main in allen Dateien einen Abschnitt "## Build <Nummer>":

  changelog.py stamp --build 190 --version 1.0.0-dev.190
      Benennt den Abschnitt in den Dateien um (für APK und web.zip dieses Builds).

  changelog.py stamp --build 190 --version 1.0.0-dev.190 --only-from ORDNER
      Wie oben, übernimmt aber nur die Einträge, die auch in ORDNER (Stand des
      gebauten Commits, gleiche Dateinamen) noch offen sind. Einträge, die erst später
      dazukamen, bleiben für den nächsten Build stehen.

Arbeitet im aktuellen Ordner. Ohne offene Einträge ändert sich nichts.
"""
import argparse
import datetime
import glob
import os
import sys

PENDING = ("## Nächster Build", "## Next build")
MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli",
          "August", "September", "Oktober", "November", "Dezember"]


def today():
    try:
        from zoneinfo import ZoneInfo
        d = datetime.datetime.now(ZoneInfo("Europe/Berlin")).date()
    except Exception:
        d = datetime.date.today()
    return d


def meta(version, german):
    """Zeile unter der Überschrift. In den Übersetzungen neutral, die App formatiert sie."""
    d = today()
    return f"*{d.day}. {MONTHS[d.month - 1]} {d.year} · Version {version}*" if german else f"*{d} · {version}*"


def split(text):
    """(vorher samt Überschrift, offener Abschnitt ohne Kopf, nachher) oder None."""
    lines = text.split("\n")
    start = next((i for i, line in enumerate(lines) if line in PENDING), None)
    if start is None:
        return None
    end = start + 1
    while end < len(lines) and not lines[end].startswith("## ") and lines[end].strip() != "---":
        end += 1
    return lines[:start + 1], lines[start + 1:end], lines[end:]


def items(body):
    """Liste von (Gruppe, Eintrag). Ein Eintrag ist ein "- "-Punkt samt eingerückter Folgezeilen."""
    out, group = [], ""
    for line in body:
        if line.startswith("### "):
            group = line[4:].strip()
        elif line.startswith("- "):
            out.append([group, line])
        elif line.startswith(" ") and line.strip() and out:
            out[-1][1] += "\n" + line
    return [tuple(i) for i in out]


def render(entries):
    lines, group = [], None
    for g, item in entries:
        if g != group:
            if lines:
                lines.append("")
            if g:
                lines += [f"### {g}"]
            group = g
        lines += item.split("\n")
    return lines


def stamp(text, build, version, only_from=None):
    parts = split(text)
    if not parts:
        return text
    before, body, after = parts
    heading = before.pop()
    current = items(body)
    if only_from is not None:
        old = split(only_from)
        wanted = set(items(old[1])) if old else set()
        take = [e for e in current if e in wanted]
    else:
        take = current
    if not take:
        return text
    rest = [e for e in current if e not in take]
    section = [f"## Build {build}", "", meta(version, heading == PENDING[0]), ""] + render(take) + ["", "---", ""]
    pending = ([heading, ""] + render(rest) + ["", "---", ""]) if rest else []
    # Leerzeilen und Trennstrich direkt nach dem alten Abschnitt nicht doppeln
    while after and after[0].strip() in ("", "---"):
        after = after[1:]
    return "\n".join(before + pending + section + after)


def files():
    return ["CHANGELOG.md"] + sorted(glob.glob("changelog/*.md"))


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def main():
    p = argparse.ArgumentParser()
    p.add_argument("cmd", choices=["stamp"])
    p.add_argument("--build", required=True)
    p.add_argument("--version", required=True)
    p.add_argument("--only-from")
    a = p.parse_args()
    for path in files():
        text, old = read(path), None
        if a.only_from:
            built = os.path.join(a.only_from, path)
            old = read(built) if os.path.exists(built) else ""
        new = stamp(text, a.build, a.version, old)
        if new == text:
            print(f"{path}: keine offenen Einträge", file=sys.stderr)
            continue
        with open(path, "w", encoding="utf-8") as f:
            f.write(new)
        print(f"{path}: als Build {a.build} eingetragen", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
