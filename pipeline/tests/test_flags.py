"""Flags (D64): every place has a flag or a documented placeholder; every file is clean and credited."""
import json
import re

import pytest

import config as C


@pytest.fixture(scope="module")
def flags():
    path = C.DIST / f"flags.v{C.DATA_VERSION}.json"
    if not path.exists():
        pytest.skip("flags not built - run pipeline/run_all.sh")
    return json.loads(path.read_text("utf-8"))


def test_every_place_has_a_flag_or_is_a_disputed_area(flags, countries_meta):
    # Only disputed areas without their own flag (D8) may fall back to the neutral placeholder.
    missing = sorted(cc for cc in countries_meta if cc not in flags["flags"])
    assert all(cc.startswith("X") for cc in missing), missing
    assert all(countries_meta[cc]["un"] is False for cc in missing)


def test_every_un_member_has_its_flag(flags, countries_meta):
    un = [cc for cc, m in countries_meta.items() if m["un"]]
    assert all(cc in flags["flags"] for cc in un)


def test_every_region_shows_its_flag_or_its_countrys(flags, regions_meta, countries_meta):
    # The task-list gate for phase 2: a region card always has a flag, except in disputed areas (D8).
    no_flag = [k for k, m in regions_meta.items() if k not in flags["flags"] and m["cc"] not in flags["flags"]]
    assert all(regions_meta[k]["cc"].startswith("X") for k in no_flag), no_flag[:10]


def test_every_flag_file_exists_and_is_credited(flags):
    files = {p.stem for p in (C.DIST / "flags").glob("*.svg")}
    assert files == set(flags["flags"]), files ^ set(flags["flags"])
    for code, meta in flags["flags"].items():
        if meta["set"] == "commons":   # region flags: credited per file
            assert meta["author"] and meta["page"].startswith("https://commons.wikimedia.org/"), code
            assert re.match(r"(?i)^(public domain|pd\b|cc0|cc[ -]by)", meta["licence"]), (code, meta["licence"])
            assert not re.search(r"(?i)\bnc\b|\bnd\b|non-?commercial|no-?deriv", meta["licence"]), (code, meta["licence"])
        else:
            src = flags["sources"][meta["set"]]
            assert src["licence"] and src["author"] and src["url"], code


def test_flag_files_are_clean_and_small():
    for path in (C.DIST / "flags").glob("*.svg"):
        svg = path.read_text("utf-8")
        assert svg.startswith("<svg") and len(svg.encode()) <= C.FLAG_MAX_BYTES, path.name
        assert not re.search(r"<script|<foreignObject|<image|\son\w+=|href=\"(?!#)|url\((?!#)", svg), path.name
        assert not re.search(r"https?://(?!www\.w3\.org/)", svg), path.name


def test_chosen_region_flags_are_reusable_and_credited():
    # data/region-flags.json is edited by a script but reviewed in git: check it never lets in a file
    # we may not use (Dmitry, 2026-12-06: public domain, CC0, CC BY, CC BY-SA; SVG only).
    path = C.ROOT / "data" / "region-flags.json"
    if not path.exists():
        pytest.skip("no region flags chosen yet")
    spec = json.loads(path.read_text("utf-8"))
    ok = re.compile(r"^(public domain|pd\b.*|cc0.*|cc[ -]by(-sa)?[ -]\d(\.\d)?.*)$", re.I)
    for key, f in spec["flags"].items():
        assert ok.match(f["licence"]) and not re.search(r"\b(nc|nd)\b", f["licence"], re.I), (key, f["licence"])
        assert f["title"].lower().endswith(".svg") and f["author"] and f["page"].startswith("https://commons.wikimedia.org/"), key
        assert f["url"].startswith("https://upload.wikimedia.org/"), key
        assert re.fullmatch(r"[0-9a-f]{16}\.svg", f["file"]), key
    if spec["archive"]:
        assert re.fullmatch(r"region-flags-[0-9a-f]{10}\.tar\.gz", spec["archive"]["file"])
        assert spec["archive"]["file"][13:23] == spec["archive"]["sha256"][:10]
