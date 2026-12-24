"""Checks on the nature places file (DECISIONS D82-D86). The file is committed, so these always run."""
import csv
import json
from collections import Counter

import pytest

import build_nature as N
import config as C


@pytest.fixture(scope="module")
def nature():
    doc = json.loads((N.OUT / f"v{C.DATA_VERSION}.json").read_text("utf-8"))
    fields = ["id", "name", "kind", "lat", "lon", "sites", "ele", "regions"]
    out = {}
    for p in doc["places"]:
        row = dict(zip(fields, p, strict=True))
        row["kind"] = doc["kinds"][row["kind"]]
        out[f"Q{row['id']}"] = row
    assert len(out) == len(doc["places"])       # no place twice
    return out


@pytest.mark.parametrize("qid, kind, regions", [
    ("Q351", "park", {"US-WY"}),                       # Yellowstone
    ("Q513", "mountain", {"NP-P1", "CN-XZ"}),          # Everest
    ("Q583", "mountain", {"FR-X58E765", "IT-23"}),     # Mont Blanc
    ("Q1374", "mountain", {"CH-VS", "IT-23"}),         # Matterhorn
    ("Q34221", "waterfall", {"CA-ON", "US-NY"}),       # Niagara Falls
])
def test_famous_places(nature, qid, kind, regions):
    p = nature[qid]
    assert (p["kind"], set(p["regions"])) == (kind, regions)


def test_every_place_is_usable(nature):
    for q, p in nature.items():
        assert p["name"].strip() and p["regions"], q
        assert -90 <= p["lat"] <= 90 and -180 <= p["lon"] <= 180, q
        assert len(p["regions"]) == len(set(p["regions"])), q
        assert 0 <= p["ele"] <= 8849, q


def test_one_side_per_country(nature):
    """A border place offers each country once. A summit or waterfall in disputed land offers nothing else (D8)."""
    for q, p in nature.items():
        countries = [r.split("-")[0] for r in p["regions"]]
        assert len(countries) == len(set(countries)), q
        if len(countries) > 1 and p["kind"] not in N.REACH_KM:
            assert not any(N.disputed(cc) for cc in countries), q


def test_list_is_broad(nature):
    """Dmitry asked for a broad list (2026-12-24): about 10,000, with nature-heavy countries well covered."""
    assert 8_000 < len(nature) < 16_000
    count = Counter(r.split("-")[0] for p in nature.values() for r in p["regions"])
    for cc, least in {"NO": 200, "IS": 120, "US": 500, "NP": 50, "TZ": 30, "NZ": 60, "CR": 30, "NA": 10}.items():
        assert count[cc] >= least, cc


def test_most_famous_first(nature):
    sites = [p["sites"] for p in nature.values()]
    assert sites == sorted(sites, reverse=True)


def test_names_match_places(nature):
    names = json.loads((N.OUT / f"v{C.DATA_VERSION}.names.json").read_text("utf-8"))["names"]
    assert len(names) == len(nature)
    everest = names[list(nature).index("Q513")].split("|")
    assert "Эверест" in " ".join(everest) or "Джомолунгма" in " ".join(everest)


def test_overrides_have_reasons():
    N.read_overrides()


def test_snapshot_is_sorted_and_unique():
    with open(C.NATURE_SNAPSHOT, encoding="utf-8", newline="") as f:
        ids = [int(r["id"][1:]) for r in csv.DictReader(f)]
    assert ids == sorted(set(ids))
