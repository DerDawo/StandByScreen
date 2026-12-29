#!/usr/bin/env python3
"""Prüft, ob alle Sprachen vollständig sind (läuft in der CI, siehe android.yml).

  - App-Texte:    android/app/src/main/res/values*/strings.xml
  - Uhren:        src/i18n/<sprache>.js
  - Release Notes: offene Einträge in CHANGELOG.md und changelog/<sprache>.md

Jede Sprache braucht dieselben Texte mit denselben Platzhaltern, die passenden
Mehrzahlformen und gleich viele offene Einträge. Ohne Abhängigkeiten.
"""
import glob
import os
import re
import sys
import xml.etree.ElementTree as ET

sys.path.insert(0, os.path.dirname(__file__))
import changelog  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..")
RES = "android/app/src/main/res"
# Mehrzahlformen, die ganze Zahlen brauchen (CLDR). Fehlt eine, zeigt Android die falsche Form.
PLURALS = {
    "ru": {"one", "few", "many", "other"}, "uk": {"one", "few", "many", "other"},
    "pl": {"one", "few", "many", "other"}, "cs": {"one", "few", "other"},
    "ar": {"zero", "one", "two", "few", "many", "other"},
    "ja": {"other"}, "ko": {"other"}, "zh": {"other"},
}
errors = []


def placeholders(text):
    return sorted(set(re.findall(r"%\d\$[sd]|\{\w+\}", text or "")))


def compare(name, base, other):
    for key in base.keys() - other.keys():
        errors.append(f"{name}: '{key}' fehlt")
    for key in other.keys() - base.keys():
        errors.append(f"{name}: '{key}' gibt es im Englischen nicht")
    for key in base.keys() & other.keys():
        if not other[key].strip():
            errors.append(f"{name}: '{key}' ist leer")
        if placeholders(base[key]) != placeholders(other[key]):
            errors.append(f"{name}: '{key}' hat andere Platzhalter als das Englische")


def android(path):
    """(einfache Texte, Mehrzahl {name: {form: text}})"""
    texts, plurals = {}, {}
    for e in ET.parse(path).getroot():
        if e.get("translatable") == "false":
            continue
        if e.tag == "plurals":
            plurals[e.get("name")] = {i.get("quantity"): i.text or "" for i in e}
        else:
            texts[e.get("name")] = e.text or ""
    return texts, plurals


def check_android():
    base, base_plurals = android(f"{RES}/values/strings.xml")
    languages = {"en"}
    for path in sorted(glob.glob(f"{RES}/values*/strings.xml")):
        texts, plurals = android(path)
        language = texts["language_code"].split("-")[0]
        languages.add(language)
        compare(path, base, texts)
        compare(path, {k: v["other"] for k, v in base_plurals.items()},
                {k: v.get("other", "") for k, v in plurals.items()})
        for name, forms in plurals.items():
            if set(forms) != PLURALS.get(language, {"one", "other"}):
                errors.append(f"{path}: '{name}' hat die Mehrzahlformen {sorted(forms)}")
    return languages


def web(path):
    with open(path, encoding="utf-8") as f:
        text = f.read()
    return {m[1]: m[2] for m in re.finditer(r'^\s*"?([\w.-]+)"?:\s*"((?:[^"\\]|\\.)*)"', text, re.M)}


def check_web():
    base = web("src/i18n/en.js")
    languages = set()
    for path in sorted(glob.glob("src/i18n/*.js")):
        language = os.path.basename(path)[:-3]
        if language != "index":
            languages.add(language)
            compare(path, base, web(path))
    return languages


def check_changelog():
    def count(path):
        parts = changelog.split(changelog.read(path))
        return len(changelog.items(parts[1])) if parts else 0

    german = count("CHANGELOG.md")
    languages = {"de"}
    for path in changelog.files()[1:]:
        languages.add(os.path.basename(path)[:-3])
        if count(path) != german:
            errors.append(f"{path}: {count(path)} offene Einträge, in CHANGELOG.md sind es {german}")
    return languages


def main():
    os.chdir(ROOT)
    found = {"App": check_android(), "Uhren": check_web(), "Release Notes": check_changelog()}
    for name, languages in found.items():
        for language in sorted(set.union(*found.values()) - languages):
            errors.append(f"{name}: Sprache '{language}' fehlt")
    for e in errors:
        print(f"::error::{e}" if os.environ.get("CI") else e)
    if not errors:
        print(f"{len(found['App'])} Sprachen vollständig: {', '.join(sorted(found['App']))}")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
