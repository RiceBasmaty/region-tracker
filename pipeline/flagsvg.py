"""Clean an SVG flag so it is safe to show and small (DECISIONS D64).

Only drawing elements and presentation attributes survive. Removed: scripts, event handlers,
embedded HTML, images, text, links and every reference to anything outside the file. A file that
still needs something we removed to draw correctly fails loudly instead of being shipped half-broken.
"""
import re
import xml.etree.ElementTree as ET

SVG = "http://www.w3.org/2000/svg"
XLINK = "http://www.w3.org/1999/xlink"
ALLOWED_ELEMENTS = {
    "svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "defs", "use",
    "symbol", "clipPath", "mask", "linearGradient", "radialGradient", "stop", "pattern", "marker",
}
ALLOWED_ATTRS = {
    "id", "viewBox", "width", "height", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "fx", "fy",
    "d", "points", "transform", "fill", "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-opacity",
    "stroke-linecap", "stroke-linejoin", "stroke-miterlimit", "stroke-dasharray", "stroke-dashoffset", "opacity",
    "clip-path", "clip-rule", "mask", "offset", "stop-color", "stop-opacity", "gradientUnits", "gradientTransform",
    "spreadMethod", "patternUnits", "patternContentUnits", "patternTransform", "clipPathUnits", "maskUnits",
    "maskContentUnits", "preserveAspectRatio", "markerWidth", "markerHeight", "refX", "refY", "orient",
    "markerUnits", "display", "visibility", "color", "overflow", "vector-effect", "paint-order", "style", "href",
}
SAFE_STYLE = re.compile(r"^[\w\s:;#.,%()-]*$")


class UnsafeSvg(ValueError):
    pass


def _local(tag):
    return tag.split("}", 1)[-1]


def _internal_refs_only(value):
    # url(#id) is fine; url(http…), url(data:…) are not.
    return all(u.startswith("#") for u in re.findall(r"url\(\s*['\"]?([^)'\"]*)", value))


def clean_svg(data: bytes) -> bytes:
    for bad in (b"<!DOCTYPE", b"<!ENTITY"):
        if bad in data:
            raise UnsafeSvg("DOCTYPE/ENTITY declarations are not allowed")
    ET.register_namespace("", SVG)
    ET.register_namespace("xlink", XLINK)
    root = ET.fromstring(data)
    if _local(root.tag) != "svg":
        raise UnsafeSvg("not an SVG")
    removed, dangerous = set(), set()

    def walk(el):
        for child in list(el):
            if _local(child.tag) not in ALLOWED_ELEMENTS or not child.tag.startswith("{" + SVG):
                removed.add(_local(child.tag))
                el.remove(child)
                continue
            walk(child)
        for name in list(el.attrib):
            local = _local(name)
            value = el.attrib[name]
            ok = local in ALLOWED_ATTRS and not local.lower().startswith("on")
            if ok and local == "href":
                ok = value.startswith("#")
            if ok and local == "style":
                ok = SAFE_STYLE.match(value) is not None and "@" not in value
            if local.lower().startswith("on") or (local == "href" and not value.startswith("#")) or not _internal_refs_only(value):
                dangerous.add(f"@{local}")   # event handler or a reference outside the file
            if not ok:
                removed.add(f"@{local}")
                del el.attrib[name]

    walk(root)
    # Editor metadata (title, Inkscape attributes…) is dropped quietly. Active or external content is
    # refused: a flag that has it is suspicious, and might draw wrongly without it.
    dangerous |= removed & {"script", "foreignObject", "image", "a", "style", "text", "tspan", "iframe", "video", "audio", "animate", "set"}
    if dangerous:
        raise UnsafeSvg(f"active or external content: {sorted(dangerous)}")
    out = ET.tostring(root, encoding="unicode", short_empty_elements=True)
    out = re.sub(r">\s+<", "><", out).strip()
    return out.encode("utf-8")
