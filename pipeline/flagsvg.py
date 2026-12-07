"""Clean an SVG flag so it is safe to show and small (DECISIONS D64).

Only drawing elements, text and presentation attributes in the SVG namespace survive; editor data
(Inkscape, Illustrator) is dropped. Refused outright: scripts, event handlers, embedded HTML or images,
animation, and any reference to something outside the file. Allowed with checks: a <style> block of plain
CSS (no @-rules, no external url(), no escapes), Illustrator's DOCTYPE with simple namespace entities,
and links (unwrapped: the drawing stays, the link goes). A file that would draw wrongly without what we
removed fails loudly instead of shipping half-broken.
"""
import re
import xml.etree.ElementTree as ET

SVG = "http://www.w3.org/2000/svg"
XLINK = "http://www.w3.org/1999/xlink"
ALLOWED_ELEMENTS = {
    "svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "defs", "use",
    "symbol", "clipPath", "mask", "linearGradient", "radialGradient", "stop", "pattern", "marker",
    "style", "text", "tspan",
}
FONT_ATTRS = {"font-family", "font-size", "font-weight", "font-style", "font-variant", "font-stretch", "text-anchor",
              "letter-spacing", "word-spacing", "dominant-baseline", "alignment-baseline", "baseline-shift",
              "textLength", "lengthAdjust", "dx", "dy", "rotate", "writing-mode", "class", "xml:space"}
ALLOWED_ATTRS = {
    "id", "viewBox", "width", "height", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "fx", "fy",
    "d", "points", "transform", "fill", "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-opacity",
    "stroke-linecap", "stroke-linejoin", "stroke-miterlimit", "stroke-dasharray", "stroke-dashoffset", "opacity",
    "clip-path", "clip-rule", "mask", "offset", "stop-color", "stop-opacity", "gradientUnits", "gradientTransform",
    "spreadMethod", "patternUnits", "patternContentUnits", "patternTransform", "clipPathUnits", "maskUnits",
    "maskContentUnits", "preserveAspectRatio", "markerWidth", "markerHeight", "refX", "refY", "orient",
    "markerUnits", "display", "visibility", "color", "overflow", "vector-effect", "paint-order", "style", "href",
} | FONT_ATTRS
XML_NS = "http://www.w3.org/XML/1998/namespace"
# Illustrator writes `<!DOCTYPE svg PUBLIC "…" "…" [ <!ENTITY ns_svg "http://www.w3.org/2000/svg"> … ]>`.
DOCTYPE = re.compile(rb'<!DOCTYPE\s+svg\b[^\[>]*(\[(?P<subset>[^\]]*)\])?\s*>', re.S)
ENTITY = re.compile(rb'<!ENTITY\s+(?P<name>[A-Za-z_][\w.-]*)\s+"(?P<value>[^"&<%]*)"\s*>')
CSS_SAFE = re.compile(r"^[\w\s:;#.,%(){}*>+~-]*$")
SAFE_STYLE = re.compile(r"^[\w\s:;#.,%()-]*$")


class UnsafeSvg(ValueError):
    pass


def _local(tag):
    return tag.split("}", 1)[-1]


def _internal_refs_only(value):
    # url(#id) is fine; url(http…), url(data:…) are not.
    return all(u.startswith("#") for u in re.findall(r"url\(\s*['\"]?([^)'\"]*)", value))


def _expand_doctype(data: bytes) -> bytes:
    """Remove a DOCTYPE; expand its simple text entities by hand (no nesting, so no entity bombs)."""
    if b"<!DOCTYPE" not in data and b"<!ENTITY" not in data:
        return data
    m = DOCTYPE.search(data)
    if not m or data.count(b"<!DOCTYPE") != 1:
        raise UnsafeSvg("DOCTYPE/ENTITY declarations are not allowed")
    subset = m.group("subset") or b""
    entities = {e.group("name"): e.group("value") for e in ENTITY.finditer(subset)}
    if ENTITY.sub(b"", subset).strip() or len(entities) > 32:
        raise UnsafeSvg("DOCTYPE/ENTITY declarations are not allowed")
    data = data[:m.start()] + data[m.end():]
    for name, value in entities.items():
        data = data.replace(b"&" + name + b";", value)
    return data


def _safe_css(text):
    return CSS_SAFE.match(text) is not None and "@" not in text and "expression" not in text.lower() and _internal_refs_only(text)


def _number(value):
    m = re.fullmatch(r"\s*([0-9.]+)\s*(px)?\s*", value or "")
    return float(m.group(1)) if m else None


NUMBER = re.compile(r"-?(?:\d+\.\d*|\.\d+|\d+)(?:[eE][-+]?\d+)?")
GEOMETRY_ATTRS = ("d", "points", "transform", "gradientTransform", "patternTransform", "x", "y", "width", "height",
                  "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "stroke-width")


def _round_coordinates(root):
    """Editors write 6-8 decimals, which can make a coat of arms many times bigger than it needs to be. Five
    significant figures per number is finer than a pixel at any size we show, and safe for tiny scale
    factors and for coordinates inside scaled groups alike."""
    def fmt(m):
        text = m.group()
        if "." not in text and "e" not in text.lower():
            return text
        out = f"{float(text):.5g}"
        if "e" not in out and "." in out:
            out = out.rstrip("0").rstrip(".")
        return out.replace("0.", ".", 1) if out.startswith("0.") else out.replace("-0.", "-.", 1)
    for el in root.iter():
        for name in GEOMETRY_ATTRS:
            if name in el.attrib:
                el.attrib[name] = NUMBER.sub(fmt, el.attrib[name])


def clean_svg(data: bytes) -> bytes:
    data = _expand_doctype(data)
    ET.register_namespace("", SVG)
    ET.register_namespace("xlink", XLINK)
    root = ET.fromstring(data)
    if _local(root.tag) != "svg":
        raise UnsafeSvg("not an SVG")
    removed, dangerous = set(), set()

    def walk(el):
        i = 0
        while i < len(el):
            child = el[i]
            if child.tag in (f"{{{SVG}}}a", f"{{{SVG}}}switch"):
                # A link: keep what it draws, drop the link. Illustrator's <switch>: drop its private
                # editing data (a foreignObject with requiredExtensions), keep the drawing. Then clean
                # what was inside like everything else (the loop continues at the same position).
                el.remove(child)
                inner = [c for c in child if not (child.tag.endswith("switch") and "requiredExtensions" in c.attrib)]
                for j, grandchild in enumerate(inner):
                    el.insert(i + j, grandchild)
                if child.text and child.text.strip():
                    removed.add("a")
                continue
            if _local(child.tag) not in ALLOWED_ELEMENTS or not child.tag.startswith("{" + SVG):
                removed.add(_local(child.tag))
                el.remove(child)
                continue
            if child.tag == f"{{{SVG}}}style":
                if list(child) or not _safe_css(child.text or "") or child.get("type", "text/css") != "text/css":
                    dangerous.add("style")
                child.attrib.clear()
            walk(child)
            i += 1
        for name in list(el.attrib):
            local = _local(name)
            value = el.attrib[name]
            ns = name[1:].split("}", 1)[0] if name.startswith("{") else ""
            # Plain attributes only, plus xlink:href and xml:space. Editor attributes such as sodipodi:cx share
            # local names with real ones, so the namespace has to match too.
            ok = (ns == "" and local in ALLOWED_ATTRS) or (ns == XLINK and local == "href") or (ns == XML_NS and local == "space")
            if ok and local == "href":
                ok = value.startswith("#")
            if ok and local == "style":
                ok = _safe_css(value)
            if local.lower().startswith("on") or (local == "href" and not value.startswith("#")) or not _internal_refs_only(value):
                dangerous.add(f"@{local}")   # event handler or a reference outside the file
            if not ok:
                removed.add(f"@{local}")
                del el.attrib[name]

    walk(root)
    # Editor metadata (title, Inkscape attributes…) is dropped quietly. Active or external content is
    # refused: a flag that has it is suspicious, and might draw wrongly without it.
    dangerous |= removed & {"script", "foreignObject", "image", "a", "iframe", "video", "audio", "animate", "set",
                            "animateTransform", "animateMotion"}
    if dangerous:
        raise UnsafeSvg(f"active or external content: {sorted(dangerous)}")
    # Without a viewBox a drawing can't scale to the flag box; derive it from a plain pixel size.
    if "viewBox" not in root.attrib:
        w, h = _number(root.get("width")), _number(root.get("height"))
        if not (w and h):
            raise UnsafeSvg("no viewBox and no pixel size: can't be scaled")
        root.set("viewBox", f"0 0 {w:g} {h:g}")
    _round_coordinates(root)
    out = ET.tostring(root, encoding="unicode", short_empty_elements=True)
    out = re.sub(r">\s+<", "><", out).strip()
    return out.encode("utf-8")
