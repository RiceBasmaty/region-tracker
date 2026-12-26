"""Build the interface fonts' extra Latin letters (D104): ė ł č ş ő ā ạ … for names in every Latin script.

The first font files hold Western European letters only, so other letters fell back to a different font in the
middle of a name. This writes two more files, which a browser loads only when a page shows one of their letters:

  Inter-latin-ext.woff2          cut from Inter, unchanged
  UtmarkDisplay-latin-ext.woff2  Utmark Display is Inter Display (weight 760, single-storey a) with softened
                                 corners. The same recipe is applied here: draw the letter large, blur it a
                                 little, trace the edge. Letters that exist in both files differ by under 3 %.

    pip install fonttools brotli skia-pathops numpy scipy contourpy pillow
    npm pack inter-ui@4.1.1 && tar xzf inter-ui-4.1.1.tgz
    python pipeline/tools/build_web_fonts.py package/variable/InterVariable.woff2 [--check]

--check redraws letters the first file already has and prints how far they are from it.
"""
import argparse
from pathlib import Path

import numpy as np
import pathops
from contourpy import contour_generator
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter

WEB = Path(__file__).resolve().parents[2] / "app" / "public" / "fonts" / "web"
WEIGHT, OPTICAL_SIZE = 760, 32
SOFT = 32           # font units: the blur that rounds the corners
SCALE = 0.5         # pixels per font unit while drawing
FIT = 0.7           # font units: how far a traced curve may be from the edge

# Everything Latin that place names use: Central and Eastern Europe, the Baltics, Turkey, Azerbaijan, Vietnam, and
# the dotted letters of romanised Arabic, Hindi and Marshallese. U+0430 looks like "a" and sits in one region's name.
RANGES = [(0x100, 0x17F), (0x18F, 0x18F), (0x1A0, 0x1A1), (0x1AF, 0x1B0), (0x1CD, 0x1DC), (0x1E6, 0x1EB), (0x1F4, 0x1F5),
          (0x1F8, 0x1FF), (0x218, 0x21B), (0x22A, 0x233), (0x259, 0x259), (0x430, 0x430), (0x1E00, 0x1EFF)]


def wanted(cmap, have):
    return [c for a, b in RANGES for c in range(a, b + 1) if c in cmap and c not in have]


def polygons(glyphs, name, steps=16):
    """The glyph's outline without overlaps, as polygons."""
    path = pathops.Path()
    glyphs[name].draw(path.getPen(glyphSet=glyphs))
    path.simplify()
    pen = DecomposingRecordingPen(None)
    path.draw(pen)
    out, line = [], []
    for op, pts in pen.value:
        if op == "moveTo":
            line = [pts[0]]
        elif op == "lineTo":
            line.append(pts[0])
        elif op == "qCurveTo":
            offs, end = list(pts[:-1]), pts[-1]
            for i, c in enumerate(offs):
                e = end if i == len(offs) - 1 else ((c[0] + offs[i + 1][0]) / 2, (c[1] + offs[i + 1][1]) / 2)
                s = line[-1]
                line += [tuple((1 - t) ** 2 * s[k] + 2 * t * (1 - t) * c[k] + t * t * e[k] for k in (0, 1)) for t in np.linspace(0, 1, steps + 1)[1:]]
        elif op in ("closePath", "endPath"):
            out.append(line)
    return out


def soften(polys):
    """Draw, blur, trace. Returns closed lines of points in font units."""
    pts = np.concatenate([np.array(p) for p in polys])
    pad = SOFT * 4
    x0, y0 = pts.min(0) - pad
    w, h = np.ceil((pts.max(0) + pad - (x0, y0)) * SCALE).astype(int)
    ink = np.zeros((h * 2, w * 2), bool)
    for p in polys:                                 # inside an odd number of outlines = ink
        im = Image.new("1", (w * 2, h * 2))
        ImageDraw.Draw(im).polygon([((x - x0) * SCALE * 2 - 0.5, (y - y0) * SCALE * 2 - 0.5) for x, y in p], fill=1)
        ink ^= np.asarray(im)
    grey = ink.reshape(h, 2, w, 2).mean((1, 3))
    grey = gaussian_filter(grey, SOFT * SCALE)
    return [(line[:-1] + 0.5) / SCALE + (x0, y0) for line in contour_generator(z=grey).lines(0.5) if len(line) > 8]


def curves(line):
    """Fit as few quadratic curves as stay within FIT of a closed traced line: [(control, end), …]."""
    n = len(line)
    ahead, behind = np.roll(line, -4, 0), np.roll(line, 4, 0)
    tangent = ahead - behind
    tangent /= np.linalg.norm(tangent, axis=1)[:, None]
    # Start at the sharpest bend, so that no curve has to pass over it.
    line_from = int(np.argmin((np.roll(tangent, -6, 0) * np.roll(tangent, 6, 0)).sum(1)))
    line, tangent = np.roll(line, -line_from, 0), np.roll(tangent, -line_from, 0)
    line, tangent = np.vstack([line, line[:1]]), np.vstack([tangent, tangent[:1]])

    def fit(i, j):
        p, q, s, t = line[i], line[j], tangent[i], tangent[j]
        cross = s[0] * t[1] - s[1] * t[0]
        if abs(cross) < 0.02:
            c = (p + q) / 2
        else:
            d = q - p
            a, b = (d[0] * t[1] - d[1] * t[0]) / cross, (d[0] * s[1] - d[1] * s[0]) / cross
            if a <= 0 or b >= 0:
                return None
            c = p + s * a
        u = np.linspace(0, 1, 24)[:, None]
        curve = (1 - u) ** 2 * p + 2 * u * (1 - u) * c + u * u * q
        part = line[i:j + 1]
        gap = np.sqrt(((part[:, None] - curve[None]) ** 2).sum(2))
        # distance from the traced points to the curve's chords
        k = np.clip(gap.argmin(1), 1, 22)
        best = np.full(len(part), np.inf)
        for a_, b_ in ((k - 1, k), (k, k + 1)):
            A, B = curve[a_], curve[b_]
            ab = B - A
            along = np.clip(((part - A) * ab).sum(1) / np.maximum((ab ** 2).sum(1), 1e-9), 0, 1)
            best = np.minimum(best, np.linalg.norm(part - (A + ab * along[:, None]), axis=1))
        return c if best.max() <= FIT else None

    out, i = [], 0
    while i < n:
        j, c, step = min(i + 2, n), None, 64
        c = fit(i, j)
        if c is None:
            c = (line[i] + line[j]) / 2
        while step:
            k = min(j + step, n)
            better = fit(i, k) if k > j else None
            if better is not None:
                j, c = k, better
            else:
                step //= 2
        out.append((c, line[j]))
        i = j
    return out


def draw(glyphs, name):
    lines = soften(polygons(glyphs, name)) if glyphs[name].width else []
    pen = TTGlyphPen(None)
    area = [np.sum(np.roll(p[:, 0], 1) * p[:, 1] - p[:, 0] * np.roll(p[:, 1], 1)) for p in lines]
    outer = max(area, key=abs) if area else 1
    for line in lines:
        fitted = curves(line[::-1] if outer > 0 else line)      # TrueType: outer outlines clockwise
        r = lambda p: (int(round(p[0])), int(round(p[1])))
        pen.moveTo(r(fitted[-1][1]))
        for c, e in fitted:
            pen.qCurveTo(r(c), r(e))
        pen.closePath()
    return pen.glyph(), lines


def single_storey(font):
    """Inter's own alternates with a single-storey a (feature cv11)."""
    gsub = font["GSUB"].table
    out = {}
    for f in gsub.FeatureList.FeatureRecord:
        if f.FeatureTag == "cv11":
            for i in f.Feature.LookupListIndex:
                for st in gsub.LookupList.Lookup[i].SubTable:
                    out.update(getattr(getattr(st, "ExtSubTable", st), "mapping", {}))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("inter")
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()

    inter = TTFont(args.inter)
    cmap, alt = inter.getBestCmap(), single_storey(inter)
    glyphs = inter.getGlyphSet(location={"wght": WEIGHT, "opsz": OPTICAL_SIZE})
    first = TTFont(WEB / "UtmarkDisplay-latin.woff2")
    name_of = lambda c: alt.get(cmap[c], cmap[c])

    if args.check:
        old, old_map = first.getGlyphSet(), first.getBestCmap()
        for ch in "HneagRSWÅéñçöß":
            a = pathops.Path(); old[old_map[ord(ch)]].draw(a.getPen(glyphSet=old)); a.simplify()
            g, _ = draw(glyphs, name_of(ord(ch)))
            b = pathops.Path(); g.draw(b.getPen(glyphSet=None), None); b.simplify()
            x = pathops.op(a, b, pathops.PathOp.XOR)
            print(f"{ch}  differs {abs(x.area) / abs(a.area):.1%}  points {len(g.coordinates)}  width {glyphs[name_of(ord(ch))].width:.0f} / {old[old_map[ord(ch)]].width}")
        return

    codes = wanted(cmap, first.getBestCmap())
    order, glyf, metrics, chars = [".notdef"], {".notdef": TTGlyphPen(None).glyph()}, {".notdef": (1024, 0)}, {}
    for c in codes:
        name = f"uni{c:04X}"
        glyf[name], lines = draw(glyphs, name_of(c))
        order.append(name)
        metrics[name] = (round(glyphs[name_of(c)].width), round(min(l[:, 0].min() for l in lines)))
        chars[c] = name
    fb = FontBuilder(first["head"].unitsPerEm, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(chars)
    fb.setupGlyf(glyf)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader()
    fb.setupOS2()
    fb.setupPost()
    for tag in ("hhea", "OS/2"):                    # the same line height as the first file
        for key in ("ascent", "descent", "lineGap", "sTypoAscender", "sTypoDescender", "sTypoLineGap", "usWinAscent", "usWinDescent", "fsSelection", "usWeightClass", "sxHeight", "sCapHeight"):
            if hasattr(first[tag], key):
                setattr(fb.font[tag], key, getattr(first[tag], key))
    fb.font["name"] = first["name"]
    fb.font["head"].created = fb.font["head"].modified = first["head"].modified
    fb.font.recalcTimestamp = False
    fb.font.flavor = "woff2"
    fb.save(WEB / "UtmarkDisplay-latin-ext.woff2")

    text = instantiateVariableFont(TTFont(args.inter), {"opsz": 14})
    options = Options()
    options.flavor, options.layout_features, options.recalc_timestamp = "woff2", ["kern", "ccmp", "locl", "tnum", "pnum"], False
    sub = Subsetter(options)
    sub.populate(unicodes=wanted(text.getBestCmap(), TTFont(WEB / "Inter-latin.woff2").getBestCmap()))
    sub.subset(text)
    text.flavor = "woff2"
    text.save(WEB / "Inter-latin-ext.woff2")
    for f in ("UtmarkDisplay-latin-ext.woff2", "Inter-latin-ext.woff2"):
        print(f, f"{(WEB / f).stat().st_size / 1024:.0f} KB", len(TTFont(WEB / f).getBestCmap()), "letters")
    print("unicode-range:", ", ".join(f"U+{a:04X}" + (f"-{b:04X}" if b > a else "") for a, b in RANGES))


if __name__ == "__main__":
    main()
