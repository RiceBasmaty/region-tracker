"""The flag cleaner keeps drawings and removes everything that could run or load something."""
import pytest

from flagsvg import UnsafeSvg, clean_svg

SVG = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 4 3">{}</svg>'


def test_keeps_drawing():
    out = clean_svg(SVG.format('<rect width="4" height="3" fill="#fff"/><use href="#a"/>').encode()).decode()
    assert '<rect width="4" height="3" fill="#fff" />' in out and 'href="#a"' in out


@pytest.mark.parametrize("bad", [
    '<script>alert(1)</script>', '<foreignObject><div/></foreignObject>', '<image href="https://x/y.png"/>',
    '<animate attributeName="fill" to="red"/>', '<style>@import url(https://evil/x.css);</style>',
    '<style>rect{fill:url(https://evil/#p)}</style>', '<style>rect{background:\\75 rl(x)}</style>',
])
def test_refuses_active_or_external_content(bad):
    with pytest.raises(UnsafeSvg):
        clean_svg(SVG.format(bad).encode())


@pytest.mark.parametrize("attr", ['onclick="x()"', 'fill="url(https://evil/#p)"', 'xlink:href="https://evil"', 'style="fill:url(data:x)"'])
def test_refuses_handlers_and_external_references(attr):
    with pytest.raises(UnsafeSvg):
        clean_svg(SVG.format(f'<rect {attr}/>').encode())


def test_drops_editor_metadata_quietly():
    out = clean_svg(SVG.format('<title>Flag</title><rect class="x" data-name="y" style="fill:red"/>').encode()).decode()
    assert "title" not in out and "data-name" not in out and 'style="fill:red"' in out


def test_drops_editor_attributes_that_share_a_real_name():
    # sodipodi:cx looks like cx; only the plain attribute may stay, and no editor namespace may be left behind.
    doc = SVG.replace('viewBox', 'xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd" viewBox')
    out = clean_svg(doc.format('<path sodipodi:cx="5" sodipodi:type="arc" d="M0 0h1"/>').encode()).decode()
    assert "sodipodi" not in out and "cx" not in out and 'd="M0 0h1"' in out


def test_keeps_plain_css_text_and_link_drawings():
    out = clean_svg(SVG.format('<style>.st0{fill:#fff}</style><text class="st0" font-size="2">Motto</text>'
                               '<a href="https://evil"><rect class="st0"/></a>').encode()).decode()
    assert ".st0{fill:#fff}" in out and ">Motto</text>" in out and "<rect" in out and "evil" not in out


def test_adds_a_viewbox_from_the_pixel_size():
    out = clean_svg(b'<svg xmlns="http://www.w3.org/2000/svg" width="900px" height="600"><rect/></svg>').decode()
    assert 'viewBox="0 0 900 600"' in out


def test_expands_illustrator_namespace_entities():
    doc = (b'<?xml version="1.0"?><!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" ['
           b'<!ENTITY ns_svg "http://www.w3.org/2000/svg"><!ENTITY ns_xlink "http://www.w3.org/1999/xlink">]>'
           b'<svg xmlns="&ns_svg;" xmlns:xlink="&ns_xlink;" viewBox="0 0 4 3"><rect/></svg>')
    assert b"<rect" in clean_svg(doc)


@pytest.mark.parametrize("doctype", [
    b'<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]>',   # external entity
    b'<!DOCTYPE svg [<!ENTITY a "x"><!ENTITY b "&a;&a;">]>',       # nested: the start of an entity bomb
    b'<!DOCTYPE svg [<!ENTITY % p "x">]>',                          # parameter entity
    b'<!DOCTYPE html>',
])
def test_refuses_other_doctypes_and_entities(doctype):
    with pytest.raises(UnsafeSvg):
        clean_svg(b'<?xml version="1.0"?>' + doctype + b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 3"/>')


def test_rounds_to_five_significant_figures_at_any_scale():
    out = clean_svg(SVG.format('<g transform="matrix(0.0123456789 0 0 0.0123456789 12.3456789 0)">'
                               '<path d="M123.456789 0.000123456789L-0.5 1"/></g>').encode()).decode()
    assert 'transform="matrix(.012346 0 0 .012346 12.346 0)"' in out
    assert 'd="M123.46 .00012346L-.5 1"' in out
