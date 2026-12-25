"""
Erzeugt die Planetenbilder für den Uhr-Stil „Orbit“ (src/solar/*.webp). Die Erde nutzt die Bilder aus src/earth/.

  mercury, mars, jupiter, saturn, uranus, neptune, sun
             Solar System Scope (solarsystemscope.com/textures), CC BY 4.0
  venus      Radarkarte der Sonde Magellan, NASA/USGS, gemeinfrei (die Wolken darüber zeichnet solar.js)
  pluto      New Horizons, NASA/JHUAPL/SwRI, gemeinfrei. Den Süden und Teile der Rückseite hat noch keine
             Sonde scharf fotografiert, dort ist die Karte von den Autoren des Pakets ergänzt.
  ring       Farbe und Dichte der Saturnringe von innen nach außen, aus einem Cassini-Foto, NASA/JPL, gemeinfrei

Aufruf: python3 tools/planet-textures.py <Ordner von astraeus> <Ordner von wakusei-planets>
Beides sind entpackte npm-Pakete: astraeus 0.15.2 und @johnmorrisdotca/wakusei-planets 1.5.2.
Braucht Pillow.
"""
import sys
from pathlib import Path

from PIL import Image

OUT = Path(__file__).resolve().parent.parent / "src" / "solar"
astraeus = Path(sys.argv[1]) / "src/assets/textures"
wakusei = Path(sys.argv[2]) / "dist/textures"

# Wo eine Oberfläche kaum Einzelheiten hat, reicht ein kleineres Bild (spart Grafikspeicher)
MAPS = {
    "mercury": (astraeus / "mercury-2k.jpg", 2048),
    "venus": (astraeus / "venus-2k-balanced.jpg", 1024),
    "mars": (astraeus / "mars-2k.jpg", 2048),
    "jupiter": (astraeus / "jupiter-2k.jpg", 2048),
    "saturn": (astraeus / "saturn-2k.jpg", 1024),
    "uranus": (astraeus / "uranus-2k.jpg", 256),
    "neptune": (astraeus / "neptune-2k.jpg", 1024),
    "pluto": (wakusei / "pluto-1024.webp", 1024),
    "sun": (astraeus / "sun-2k.jpg", 1024),
}
for name, (source, width) in MAPS.items():
    image = Image.open(source).convert("RGB")
    if image.width != width:
        image = image.resize((width, width // 2), Image.LANCZOS)
    image.save(OUT / f"{name}.webp", quality=86, method=6)

ring = Image.open(wakusei / "saturn-ring-2048.webp").convert("RGBA")
ring.save(OUT / "ring.webp", lossless=True, exact=True)
