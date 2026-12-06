"""The flag cleaner keeps drawings and removes everything that could run or load something."""
import pytest

from flagsvg import UnsafeSvg, clean_svg

SVG = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 4 3">{}</svg>'


def test_keeps_drawing():
    out = clean_svg(SVG.format('<rect width="4" height="3" fill="#fff"/><use href="#a"/>').encode()).decode()
    assert '<rect width="4" height="3" fill="#fff" />' in out and 'href="#a"' in out


@pytest.mark.parametrize("bad", [
    '<script>alert(1)</script>', '<foreignObject><div/></foreignObject>', '<image href="https://x/y.png"/>',
    '<a href="https://evil"><rect/></a>', '<text>hi</text>',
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
    assert "title" not in out and "class" not in out and 'style="fill:red"' in out


def test_refuses_entities():
    with pytest.raises(UnsafeSvg):
        clean_svg(b'<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x "y">]><svg xmlns="http://www.w3.org/2000/svg"/>')
