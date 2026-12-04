"""
Refresh public/data/chiangdao-places.json from OpenStreetMap.

    python scripts/build-nearby-places.py

Fetches named cafés, restaurants, temples, sights, nature spots and
essentials (markets, fuel, ATMs, pharmacies, hospital, shops) in the Chiang Dao
area from a public Overpass server, then writes a compact list the stay page
uses to show what's nearby. Public Overpass servers are often busy, so it tries
a few in turn. Data: © OpenStreetMap contributors, ODbL.
"""
import json
import re
import sys
import urllib.parse
import urllib.request
from collections import Counter
from pathlib import Path

BBOX = "19.25,98.65,19.70,99.05"  # south, west, north, east around Chiang Dao
QUERY = f"""[out:json][timeout:60][bbox:{BBOX}];
(
  nwr[name][amenity~"^(cafe|restaurant|place_of_worship|marketplace|fuel|atm|pharmacy|hospital)$"];
  nwr[name][tourism~"^(viewpoint|attraction)$"];
  nwr[name][natural~"^(peak|cave_entrance|hot_spring)$"];
  nwr[name][waterway=waterfall];
  nwr[name][shop~"^(convenience|supermarket)$"];
);
out center tags;"""

SERVERS = [
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]

OUT = Path(__file__).resolve().parent.parent / "public" / "data" / "chiangdao-places.json"


def fetch() -> dict:
    body = urllib.parse.urlencode({"data": QUERY}).encode()
    for url in SERVERS:
        try:
            req = urllib.request.Request(url, data=body, headers={"User-Agent": "PakJaiTravel/1.0"})
            with urllib.request.urlopen(req, timeout=90) as res:
                text = res.read().decode("utf-8")
            if text.lstrip().startswith("{"):
                print(f"fetched from {url}")
                return json.loads(text)
            print(f"{url}: not JSON, trying next")
        except Exception as err:  # busy server, timeout, etc.
            print(f"{url}: {err}, trying next")
    sys.exit("no Overpass server answered; try again later")


def kind_of(tags: dict) -> str | None:
    return tags.get("amenity") or tags.get("tourism") or tags.get("natural") or tags.get("waterway") or tags.get("shop")


def category(kind: str, tags: dict, name: str) -> str | None:
    if kind in ("cafe", "restaurant"):
        return "food"
    if kind == "place_of_worship":
        return "temple" if tags.get("religion") in ("buddhist", None) else None
    if kind == "peak":
        try:
            ele = float(str(tags.get("ele", "0")).split()[0])
        except ValueError:
            ele = 0
        return "nature" if ele >= 1500 else None  # only the big mountains
    if kind == "attraction" and re.match(r"^(วัด|Wat )", name):
        return "temple"
    if kind in ("viewpoint", "waterfall", "hot_spring", "cave_entrance", "attraction"):
        return "nature"
    if kind in ("marketplace", "fuel", "atm", "pharmacy", "hospital", "convenience", "supermarket"):
        return "essentials"
    return None


def main() -> None:
    raw = fetch()
    places, seen = [], set()
    for el in raw["elements"]:
        tags = el.get("tags", {})
        name = (tags.get("name") or "").strip()
        if not name or re.fullmatch(r"[\d\s.,m]+", name):
            continue
        lat = el.get("lat") or el.get("center", {}).get("lat")
        lng = el.get("lon") or el.get("center", {}).get("lon")
        kind = kind_of(tags)
        cat = category(kind, tags, name) if kind and lat is not None else None
        if not cat:
            continue
        key = (name, round(lat, 3), round(lng, 3))
        if key in seen:
            continue
        seen.add(key)
        places.append([
            f"{el['type'][0]}{el['id']}", cat, kind,
            (tags.get("name:th") or name).strip(), (tags.get("name:en") or name).strip(),
            round(lat, 5), round(lng, 5),
        ])

    data = {
        "source": "© OpenStreetMap contributors, ODbL",
        "fetched": raw.get("osm3s", {}).get("timestamp_osm_base", "")[:10],
        "fields": ["id", "category", "kind", "nameTh", "nameEn", "lat", "lng"],
        "places": places,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(places)} places -> {OUT}", dict(Counter(p[1] for p in places)))


if __name__ == "__main__":
    main()
