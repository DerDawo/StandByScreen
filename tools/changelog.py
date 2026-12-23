#!/usr/bin/env python3
"""Release Notes je Build.

Neue Einträge stehen in CHANGELOG.md im Abschnitt "## Nächster Build". Die CI macht
daraus beim Build auf main einen Abschnitt "## Build <Nummer>":

  changelog.py stamp CHANGELOG.md --build 190 --version 1.0.0-dev.190
      Benennt den Abschnitt in der Datei um (für APK und web.zip dieses Builds).

  changelog.py stamp CHANGELOG.md --build 190 --version 1.0.0-dev.190 --only-from ALT.md
      Wie oben, übernimmt aber nur die Einträge, die auch in ALT.md (Stand des
      gebauten Commits) unter "Nächster Build" stehen. Einträge, die erst später
      dazukamen, bleiben für den nächsten Build stehen.

Ohne Einträge unter "Nächster Build" ändert sich nichts.
"""
import argparse
import datetime
import re
import sys

PENDING = "## Nächster Build"
MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli",
          "August", "September", "Oktober", "November", "Dezember"]


def today():
    try:
        from zoneinfo import ZoneInfo
        d = datetime.datetime.now(ZoneInfo("Europe/Berlin")).date()
    except Exception:
        d = datetime.date.today()
    return f"{d.day}. {MONTHS[d.month - 1]} {d.year}"


def split(text):
    """(vorher, Abschnitt "Nächster Build" ohne Kopf, nachher) oder None."""
    lines = text.split("\n")
    try:
        start = lines.index(PENDING)
    except ValueError:
        return None
    end = start + 1
    while end < len(lines) and not lines[end].startswith("## ") and lines[end].strip() != "---":
        end += 1
    return lines[:start], lines[start + 1:end], lines[end:]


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
    section = [f"## Build {build}", "", f"*{today()} · Version {version}*", ""] + render(take) + ["", "---", ""]
    pending = ([PENDING, ""] + render(rest) + ["", "---", ""]) if rest else []
    # Leerzeilen und Trennstrich direkt nach dem alten Abschnitt nicht doppeln
    while after and after[0].strip() in ("", "---"):
        after = after[1:]
    return "\n".join(before + pending + section + after)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("cmd", choices=["stamp"])
    p.add_argument("file")
    p.add_argument("--build", required=True)
    p.add_argument("--version", required=True)
    p.add_argument("--only-from")
    a = p.parse_args()
    text = open(a.file, encoding="utf-8").read()
    old = open(a.only_from, encoding="utf-8").read() if a.only_from else None
    new = stamp(text, a.build, a.version, old)
    if new == text:
        print("Keine Einträge unter 'Nächster Build'", file=sys.stderr)
        return 0
    open(a.file, "w", encoding="utf-8").write(new)
    print(f"Release Notes als Build {a.build} eingetragen", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
