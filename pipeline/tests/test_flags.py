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


def test_every_flag_file_exists_and_is_credited(flags):
    files = {p.stem for p in (C.DIST / "flags").glob("*.svg")}
    assert files == set(flags["flags"]), files ^ set(flags["flags"])
    for code, meta in flags["flags"].items():
        src = flags["sources"][meta["set"]]
        assert src["licence"] and src["author"] and src["url"], code


def test_flag_files_are_clean_and_small():
    for path in (C.DIST / "flags").glob("*.svg"):
        svg = path.read_text("utf-8")
        assert svg.startswith("<svg") and len(svg.encode()) <= C.FLAG_MAX_BYTES, path.name
        assert not re.search(r"<script|<foreignObject|<image|\son\w+=|href=\"(?!#)|url\((?!#)", svg), path.name
        assert not re.search(r"https?://(?!www\.w3\.org/)", svg), path.name
