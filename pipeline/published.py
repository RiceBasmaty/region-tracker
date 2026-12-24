"""Reading the published map data, for steps that don't need a full Overture build."""
import urllib.request

import config as C

CDN = f"https://data.regions.cc/v{C.DATA_VERSION}"


def source(name):
    """A published data file: from the local build if there is one, else from the CDN (cached)."""
    local = C.ROOT / "dist" / "data" / f"v{C.DATA_VERSION}" / name
    if local.exists():
        return local
    cached = C.PIPELINE / "cache" / "published" / name
    if not cached.exists():
        cached.parent.mkdir(parents=True, exist_ok=True)
        partial = cached.with_suffix(".part")
        request = urllib.request.Request(f"{CDN}/{name}", headers={"User-Agent": "Mozilla/5.0 (map data pipeline)"})
        with urllib.request.urlopen(request) as res:
            partial.write_bytes(res.read())
        partial.rename(cached)
    return cached
