"""Build the map's label fonts: Inter Regular / Medium / SemiBold as MapLibre glyph files (D74).

Sources (all pinned, all allow commercial use):
  * Inter from @fontsource/inter@5.3.1 (SIL Open Font License 1.1), the Utmark text font
  * fontTools (MIT) converts the web fonts (woff2) to TTF
  * @kartore/glyphore@0.2.0 (MIT OR Apache-2.0, dev dependency) renders TTF -> glyph PBF ranges
Fontsource splits each weight by alphabet (latin, latin-ext, cyrillic(-ext), greek(-ext), vietnamese); for
every 256-character range we keep the subset file that covers it best (the largest output).
Output: app/public/fonts/Inter <Weight>/<start>-<end>.pbf  (committed; run this only to update).

Usage (from the project root):  .venv/bin/python pipeline/tools/build_fonts.py
"""
import io
import shutil
import subprocess
import tarfile
import tempfile
import urllib.request
from pathlib import Path

from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "app" / "public" / "fonts"
FAMILY = "Inter"
TARBALL = "https://registry.npmjs.org/@fontsource/inter/-/inter-5.3.1.tgz"
WEIGHTS = {"Regular": 400, "Medium": 500, "SemiBold": 600}
SUBSETS = ["latin", "latin-ext", "cyrillic", "cyrillic-ext", "greek", "greek-ext", "vietnamese"]
GLYPHORE = ROOT / "node_modules" / "@kartore" / "glyphore" / "dist" / "cli.js"


def main():
    with urllib.request.urlopen(TARBALL, timeout=120) as r:
        tar = tarfile.open(fileobj=io.BytesIO(r.read()), mode="r:gz")
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        for style, weight in WEIGHTS.items():
            best = {}   # range file name -> bytes
            for subset in SUBSETS:
                member = tar.getmember(f"package/files/inter-{subset}-{weight}-normal.woff2")
                font = TTFont(io.BytesIO(tar.extractfile(member).read()))
                font.flavor = None
                src = tmp / f"{subset}-{weight}" / "font.ttf"
                src.parent.mkdir(parents=True)
                font.save(src)
                out = tmp / f"out-{subset}-{weight}"
                subprocess.run(["node", str(GLYPHORE), "build", str(src.parent), "-o", str(out)], check=True,
                               stdout=subprocess.DEVNULL)
                for pbf in out.rglob("*.pbf"):
                    data = pbf.read_bytes()
                    if len(data) > len(best.get(pbf.name, b"")):
                        best[pbf.name] = data
            dest = OUT / f"{FAMILY} {style}"
            shutil.rmtree(dest, ignore_errors=True)
            dest.mkdir(parents=True)
            for name, data in best.items():
                (dest / name).write_bytes(data)
            print(f"{FAMILY} {style}: {len(best)} ranges, {sum(map(len, best.values())) // 1024} KB")


if __name__ == "__main__":
    main()
