"""
Erzeugt die Texturen für den Uhr-Stil „Erde“ (src/earth/*.webp).

  day.webp     Blue Marble (NASA, gemeinfrei)
  lights.webp  Lichter der Städte aus NASA Earth at Night (gemeinfrei), nur Helligkeit
  clouds.webp  Wolken, selbst berechnet (Rauschen auf der Kugel mit Klimazonen)
  moon.webp    Mondkarte und
  moon-height.webp  Höhen der Mondoberfläche, beide von der NASA-Sonde LRO (gemeinfrei)

Aufruf: python3 tools/earth-textures.py <earth-blue-marble.jpg> <earth-night.jpg> <lunar_surface.jpg> <lunar_bumpmap.jpg>
Die beiden NASA-Bilder (4096×2048) liegen z. B. im npm-Paket three-globe unter example/img/,
die beiden Mondkarten im npm-Paket globe.gl unter example/moon-landing-sites/.
Braucht Pillow und numpy.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None  # die Mondkarte ist sehr groß
OUT = Path(__file__).resolve().parent.parent / "src" / "earth"
rng = np.random.default_rng(7)
PERM = rng.permutation(256)
PERM = np.concatenate([PERM, PERM, PERM])
VALUES = rng.random(256).astype(np.float32)


def noise(p):
    """Weiches Rauschen (0..1) an den Punkten p (3 × H × W)."""
    i = np.floor(p).astype(np.int32)
    f = p - i
    f = f * f * f * (f * (f * 6 - 15) + 10)
    i &= 255
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[0] if dx else 1 - f[0]) * (f[1] if dy else 1 - f[1]) * (f[2] if dz else 1 - f[2])
                h = PERM[PERM[PERM[(i[0] + dx) & 255] + ((i[1] + dy) & 255)] + ((i[2] + dz) & 255)]
                out = out + w * VALUES[h]
    return out


def fbm(p, octaves):
    total, amp, norm = 0, 0.5, 0
    for _ in range(octaves):
        total = total + amp * noise(p)
        norm += amp
        amp *= 0.55
        p = p * 2.03 + 11.7
    return total / norm


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def clouds(w=2048, h=1024):
    lat = np.linspace(np.pi / 2, -np.pi / 2, h, dtype=np.float32)[:, None]
    lon = np.linspace(-np.pi, np.pi, w, endpoint=False, dtype=np.float32)[None, :]
    p = np.stack([np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.broadcast_to(np.sin(lat), (h, w))])
    # Verwirbeln: erst grob, dann fein; in Ost-West-Richtung gestreckt wie echte Wolkenbänder
    q = p * np.array([1, 1, 1.7], np.float32)[:, None, None]
    warp = np.stack([fbm(q * 2.2 + o, 4) for o in (3.1, 17.4, 29.8)]) - 0.5
    warp2 = np.stack([fbm(q * 5 + warp * 3 + o, 4) for o in (41.2, 53.9, 67.3)]) - 0.5
    d = fbm(q * 3.2 + warp * 2.6 + warp2 * 0.9 + 80, 8)
    deg = np.degrees(lat)
    # Viel am Äquator und in den mittleren Breiten, wenig über den Wüsten
    zone = (0.07 * np.exp(-((deg - 5) / 9) ** 2) + 0.08 * np.exp(-((np.abs(deg) - 56) / 15) ** 2)
            - 0.05 * np.exp(-((np.abs(deg) - 24) / 11) ** 2))
    c = smooth(0.5, 0.78, d + zone)
    fine = fbm(q * 26 + warp2 * 5, 5)
    return np.clip(c * (0.55 + 0.9 * fine), 0, 1)


def main(day, night, moon, moon_height):
    OUT.mkdir(parents=True, exist_ok=True)
    Image.open(day).convert("RGB").save(OUT / "day.webp", quality=76, method=6)
    n = np.asarray(Image.open(night).convert("RGB")).astype(np.int16)
    # Die Lichter sind warm, der Boden darunter ist blau: nur das Warme behalten
    lights = np.clip((n[..., 0] - 0.7 * n[..., 2]) * 4, 0, 255).astype(np.uint8)
    Image.fromarray(lights).save(OUT / "lights.webp", quality=82, method=6)
    Image.fromarray((clouds() * 255).astype(np.uint8)).save(OUT / "clouds.webp", quality=70, method=6)
    Image.open(moon).convert("RGB").resize((1024, 512), Image.LANCZOS).save(OUT / "moon.webp", quality=80, method=6)
    Image.open(moon_height).convert("L").resize((1024, 512)).save(OUT / "moon-height.webp", quality=90, method=6)


main(*sys.argv[1:5])
