"""Build the deck of famous people from Wikidata and Wikimedia Commons.

    python3 scripts/build_deck.py                    # look up new people and photos
    python3 scripts/build_deck.py --refresh "Adele"  # look these people up again
    python3 scripts/build_deck.py --refresh          # look everyone up again

Reads scripts/people.csv, saves a square photo of each person in
frontend/public/faces and writes backend/app/people.json. Only freely licensed
photos are kept, each with the credit its licence asks for. Standard library
only, so there is nothing to install: photos are cropped with `sips`, which is
part of macOS.
"""

import argparse
import csv
import html
import http.client
import json
import re
import shutil
import ssl
import subprocess
import sys
import tempfile
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Iterator
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PEOPLE_CSV = ROOT / "scripts" / "people.csv"
FACES_DIR = ROOT / "frontend" / "public" / "faces"
PEOPLE_JSON = ROOT / "backend" / "app" / "people.json"

CATEGORIES = {"sport", "music", "screen", "science", "arts", "history"}
CONTINENTS = {"Africa", "Asia", "Europe", "North America", "South America", "Oceania"}

WIKIDATA_QUERY = "https://query.wikidata.org/sparql"
COMMONS_API = "https://commons.wikimedia.org/w/api.php"
# Wikimedia asks every client to say who it is and where to find its owner.
USER_AGENT = "BetaMatchDeckBuilder/1.0 (https://github.com/doniyor-py/BetaMatch)"

THUMB_WIDTHS = (330, 500, 960, 1280, 1920, 3840)  # Wikimedia's standard sizes
FACE_SIZE = 256  # width and height of a saved photo, in pixels
JPEG_QUALITY = 60
BATCH_SIZE = 20  # how many people or photos to look up with one request
PAUSE = 0.5  # seconds before every request
MAX_ATTEMPTS = 5

# Asks for exactly the facts a card needs; a whole Wikidata page about one person
# can be 300 kB. "wdt:" means the best value Wikidata has for a property.
FACTS_QUERY = """
SELECT ?article ?about ?gender ?born ?died ?fame ?photo WHERE {
  VALUES ?article { %s }
  ?article schema:about ?person .
  ?person wikibase:sitelinks ?fame .
  OPTIONAL { ?person schema:description ?about . FILTER(LANG(?about) = "en") }
  OPTIONAL { ?person wdt:P21 ?gender }
  OPTIONAL { ?person wdt:P569 ?born }
  OPTIONAL { ?person wdt:P570 ?died }
  OPTIONAL { ?person wdt:P18 ?photo }
}
"""

# Wikidata's ids for the values. Anyone else simply gets no gender in the deck.
GENDERS = {
    "Q6581072": "woman",
    "Q1052281": "woman",
    "Q6581097": "man",
    "Q2449503": "man",
}

# Letters that don't split into a plain letter plus an accent.
PLAIN_LETTERS = str.maketrans(
    {"ø": "o", "ł": "l", "đ": "d", "ı": "i", "ß": "ss", "æ": "ae", "œ": "oe"}
)

# The whole name has to match, so anything unexpected is rejected. NC and ND
# licences fail because only "SA" may follow "CC BY".
FREE_LICENSE = re.compile(
    r"cc0( 1\.0)?"
    r"|public domain"
    r"|cc by( sa)?( \d\.\d( [a-z]+)?)?"  # the last part is a country: "3.0 de"
    r"|ogl 3(\.0)?",  # UK Open Government Licence: reuse with credit, like CC BY
)

# Where to cut the square out of a photo: left, top and size.
Crop = tuple[float, float, float]


class SkipPerson(Exception):
    """This person can't be in the deck; the message says why."""


class FetchError(Exception):
    """A request failed for good."""


# --- Pure helpers: no network, no files ---------------------------------------


def slugify(name: str) -> str:
    """Turn a name into an id that is safe in URLs: "Beyoncé" -> "beyonce"."""
    # NFKD splits "é" into "e" + an accent; the accent isn't ASCII, so it goes.
    decomposed = unicodedata.normalize("NFKD", name.lower().translate(PLAIN_LETTERS))
    plain = decomposed.encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", plain).strip("-")


def is_free_license(name: str | None) -> bool:
    """Allow only CC0, public domain, CC BY and CC BY-SA (any version) and OGL 3."""
    words = re.split(r"[\s-]+", (name or "").strip().lower())
    return FREE_LICENSE.fullmatch(" ".join(words)) is not None


def strip_html(markup: str) -> str:
    """Return the text of an HTML snippet, on one line."""
    # Commons repeats some names in a hidden element; drop it with its text.
    text = re.sub(
        r"<(\w+)[^>]*display:\s*none[^>]*>.*?</\1>", "", markup, flags=re.I | re.S
    )
    text = re.sub(r"<(br|/p|/div|/li|/td|/tr)\b[^>]*>", " ", text, flags=re.I)
    text = re.sub(r"<[^>]+>", "", text)
    # Unescape last, so an escaped "&lt;" isn't mistaken for a tag.
    return " ".join(html.unescape(text).split())


def short_description(text: str) -> str:
    """Tidy up one of Wikidata's descriptions.

    "English association football player (born 1975)" -> "English footballer"
    """
    text = re.sub(r"\s*\([^)]*\d[^)]*\)", "", text)  # the years are kept separately
    text = text.replace("association football player", "footballer")
    text = text.replace("association football", "football").strip()
    return text[:1].upper() + text[1:]


def read_year(date: str | None) -> int | None:
    """Return the year of "1975-05-02T00:00:00Z"; years BC are negative."""
    if date is None:
        return None
    year = int(re.match(r"-?\d+", date)[0])
    # The query service counts 1 BC as year 0, so 100 BC arrives as -99.
    return year if year > 0 else year - 1


def read_facts(row: dict[str, dict]) -> dict:
    """Turn one row of the facts query into what the deck needs."""
    values = {name: cell["value"] for name, cell in row.items()}
    # Values that are things or files come as links: the last part is the id.
    gender = values.get("gender", "").rpartition("/")[2]
    photo = values.get("photo", "").rpartition("/")[2]
    return {
        "about": short_description(values.get("about", "")),
        "gender": GENDERS.get(gender),
        "born": read_year(values.get("born")),
        "died": read_year(values.get("died")),
        "fame": int(values["fame"]),
        "photo": urllib.parse.unquote(photo) or None,
    }


def read_crop(text: str) -> Crop | None:
    """Read "left top size", all three as percentages of the photo's width."""
    if not text:
        return None
    left, top, size = map(float, text.split())
    return left, top, size


def thumb_width(crop: Crop | None) -> int:
    """Return the smallest standard width with enough pixels left after the crop."""
    needed = FACE_SIZE * 100 / (crop[2] if crop else 100)
    return next((width for width in THUMB_WIDTHS if width >= needed), THUMB_WIDTHS[-1])


def crop_box(width: int, height: int, crop: Crop | None) -> tuple[int, int, int]:
    """Return the left, top and size in pixels of the square to keep.

    Without a crop that is the biggest square at the top, where most faces are.
    """
    if crop is None:
        size = min(width, height)
        left, top = (width - size) // 2, 0
    else:
        left, top, size = (round(part * width / 100) for part in crop)
        size = min(size, width, height)
        left, top = min(left, width - size), min(top, height - size)
    if left == top == 0:
        # To sips, an offset of exactly 0, 0 means the middle of the photo.
        left, top = min(1, width - size), min(1, height - size)
    return left, top, size


def article_url(title: str) -> str:
    """Return the address of an English Wikipedia article, as Wikidata writes it."""
    path = urllib.parse.quote(title.replace(" ", "_"), safe=";@$!*(),/~:")
    return f"https://en.wikipedia.org/wiki/{path}"


def file_name(source: str) -> str:
    """Return the name of the file that a Commons page is about."""
    return urllib.parse.unquote(source.partition("/File:")[2]).replace("_", " ")


def chunks(items: list, size: int) -> Iterator[list]:
    for start in range(0, len(items), size):
        yield items[start : start + size]


# --- Network -------------------------------------------------------------------


def fetch(url: str) -> bytes:
    """GET a URL slowly and politely, retrying when the server is struggling."""
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    for attempt in range(MAX_ATTEMPTS):
        time.sleep(PAUSE)
        backoff = 2 ** (attempt + 1)  # 2s, 4s, 8s, 16s
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            if error.code != 429 and error.code < 500:
                raise FetchError(f"HTTP {error.code}") from error
            problem = f"HTTP {error.code}"
            # If the server says how long to wait, believe it.
            retry_after = error.headers.get("Retry-After") or ""
            if retry_after.isdigit():
                backoff = max(backoff, int(retry_after))
        except (OSError, http.client.HTTPException) as error:
            if isinstance(getattr(error, "reason", None), ssl.SSLCertVerificationError):
                sys.exit(
                    "Python can't find its HTTPS certificates. On macOS, run:\n"
                    "  SSL_CERT_FILE=/etc/ssl/cert.pem python3 scripts/build_deck.py"
                )
            problem = str(error) or type(error).__name__
        if attempt < MAX_ATTEMPTS - 1:
            print(f"  {problem}, trying again in {backoff}s", flush=True)
            time.sleep(backoff)
    raise FetchError(f"{problem} after {MAX_ATTEMPTS} attempts")


def find_facts(titles: list[str]) -> dict[str, dict]:
    """Look people up on Wikidata by the title of their English Wikipedia article."""
    title_of = {article_url(title): title for title in titles}
    facts: dict[str, dict] = {}
    for batch in chunks(list(title_of), BATCH_SIZE):
        query = FACTS_QUERY % " ".join(f"<{url}>" for url in batch)
        params = urllib.parse.urlencode({"query": query, "format": "json"})
        answer = json.loads(fetch(f"{WIKIDATA_QUERY}?{params}"))
        for row in answer["results"]["bindings"]:
            # Two equally good values make two rows; the first one will do.
            facts.setdefault(title_of[row["article"]["value"]], read_facts(row))
    return facts


def ask_commons(**params: str | int) -> dict:
    query = urllib.parse.urlencode({**params, "format": "json", "formatversion": 2})
    data = json.loads(fetch(f"{COMMONS_API}?{query}"))
    # MediaWiki reports its own errors with a normal 200 response.
    if "error" in data:
        raise FetchError(f"API error: {data['error'].get('code')}")
    return data


def find_photos(names: list[str], width: int) -> dict[str, dict]:
    """Return the Commons page of each file, with a thumbnail of that width."""
    photos = {}
    for batch in chunks(names, BATCH_SIZE):
        query = ask_commons(
            action="query",
            prop="imageinfo",
            iiprop="url|extmetadata",
            iiextmetadatafilter="Artist|Attribution|LicenseShortName|LicenseUrl",
            iiurlwidth=width,
            redirects=1,  # a file that was renamed leaves a redirect behind
            titles="|".join(f"File:{name}" for name in batch),
        )["query"]
        pages = {page["title"]: page for page in query["pages"]}
        steps = query.get("normalized", []) + query.get("redirects", [])
        moved = {step["from"]: step["to"] for step in steps}
        for name in batch:
            title = f"File:{name}"
            while title in moved:
                title = moved[title]
            photos[name] = pages[title]
    return photos


def read_credit(page: dict) -> dict:
    """Return the credit of a photo, or skip the person if it isn't free to use."""
    if not page.get("imageinfo"):
        raise SkipPerson("photo not found")
    info = page["imageinfo"][0]
    metadata = {key: field["value"] for key, field in info["extmetadata"].items()}
    license_name = metadata.get("LicenseShortName")
    if not is_free_license(license_name):
        raise SkipPerson(f"licence not free: {license_name or 'none given'}")
    author = strip_html(metadata.get("Artist", ""))
    if author in ("", "Unknown author"):
        # Some pages only say how to credit the photo.
        author = strip_html(metadata.get("Attribution", "")).removeprefix("© ")
    return {
        "author": author or "Unknown author",
        "license": license_name,
        "license_url": metadata.get("LicenseUrl") or None,
        "source": info["descriptionurl"],
    }


# --- Photos --------------------------------------------------------------------


def sips(*arguments: str | int | Path) -> str:
    """Run macOS's own image tool."""
    command = ["sips", *map(str, arguments)]
    return subprocess.run(command, capture_output=True, text=True, check=True).stdout


def save_face(url: str, crop: Crop | None, face: Path) -> None:
    """Download a photo and save a small square of it as a JPEG."""
    with tempfile.TemporaryDirectory() as folder:
        photo, square = Path(folder, "photo"), Path(folder, "square.png")
        photo.write_bytes(fetch(url))
        size = sips("-g", "pixelWidth", "-g", "pixelHeight", photo)
        width, height = map(int, re.findall(r"pixel(?:Width|Height): (\d+)", size))
        left, top, side = crop_box(width, height, crop)
        # In two steps, because in one sips would shrink the photo before cropping.
        cut = ("--cropToHeightWidth", side, side, "--cropOffset", top, left)
        sips("-s", "format", "png", *cut, photo, "--out", square)
        shrink = ("--resampleHeightWidth", FACE_SIZE, FACE_SIZE)
        jpeg = ("-s", "format", "jpeg", "-s", "formatOptions", JPEG_QUALITY)
        sips(*shrink, *jpeg, square, "--out", face)


# --- Building the deck ---------------------------------------------------------


def read_people() -> list[dict]:
    """Read people.csv, and stop at the first mistake in it."""
    with PEOPLE_CSV.open(encoding="utf-8", newline="") as file:
        people = list(csv.DictReader(file))
    seen: set[str] = set()
    for person in people:
        name = person["name"]
        person["id"] = slugify(name)
        # Only names that are too long for a card need a shorter one.
        person["card_name"] = person["card_name"] or name
        if not person["id"] or person["id"] in seen:
            sys.exit(f"{name!r} needs its own id, but got {person['id']!r}")
        if person["category"] not in CATEGORIES:
            sys.exit(f"{name}: unknown category {person['category']!r}")
        if person["continent"] not in CONTINENTS:
            sys.exit(f"{name}: unknown continent {person['continent']!r}")
        try:
            person["crop"] = read_crop(person["crop"])
        except ValueError:
            sys.exit(f"{name}: the crop must be three numbers, left top size")
        for year in ("born", "died"):
            if not re.fullmatch(r"(-?\d+)?", person[year]):
                sys.exit(f"{name}: {year} must be a year")
            person[year] = int(person[year]) if person[year] else None
        seen.add(person["id"])
    return people


def read_deck() -> dict[str, dict]:
    """Return what the last run wrote, by id."""
    if not PEOPLE_JSON.exists():
        return {}
    deck = json.loads(PEOPLE_JSON.read_text(encoding="utf-8"))
    return {entry["id"]: entry for entry in deck}


def needs_lookup(person: dict, entry: dict | None) -> bool:
    """Is this person new, or did their photo change?"""
    if entry is None or not (FACES_DIR / f"{person['id']}.jpg").exists():
        return True
    return person["photo"] not in ("", file_name(entry["credit"]["source"]))


def make_entry(person: dict, facts: dict, credit: dict) -> dict:
    """Put one person together; what the CSV says wins over Wikidata."""
    return {
        "id": person["id"],
        "name": person["name"],
        "card_name": person["card_name"],
        "category": person["category"],
        "country": person["country"],
        "continent": person["continent"],
        "about": person["about"] or facts["about"],
        "gender": facts["gender"],
        "born": person["born"] or facts["born"],
        "died": person["died"] or facts["died"],
        "fame": facts["fame"],
        "image": f"/faces/{person['id']}.jpg",
        "credit": credit,
    }


def look_up(people: list[dict], deck: dict[str, dict]) -> list[tuple[str, str]]:
    """Add these people to the deck. Returns who was skipped, and why."""
    print(f"Looking up {len(people)} people...", flush=True)
    facts = find_facts([person["enwiki"] for person in people])
    for person in people:
        # Without a photo in the CSV, use the main one on Wikidata.
        main_photo = facts.get(person["enwiki"], {}).get("photo")
        person["photo"] = person["photo"] or main_photo

    names_by_width: dict[int, list[str]] = {}
    for person in people:
        if person["photo"]:
            width = thumb_width(person["crop"])
            names_by_width.setdefault(width, []).append(person["photo"])
    photos = {}
    for width, names in names_by_width.items():
        photos |= find_photos(names, width)

    skipped = []
    for number, person in enumerate(people, start=1):
        print(f"[{number}/{len(people)}] {person['name']}", flush=True)
        deck.pop(person["id"], None)
        try:
            if person["enwiki"] not in facts:
                raise SkipPerson("title not found")
            if not person["photo"]:
                raise SkipPerson("no photo")
            page = photos[person["photo"]]
            credit = read_credit(page)
            face = FACES_DIR / f"{person['id']}.jpg"
            save_face(page["imageinfo"][0]["thumburl"], person["crop"], face)
        except SkipPerson as reason:
            skipped.append((person["name"], str(reason)))
        except (FetchError, subprocess.CalledProcessError) as error:
            skipped.append((person["name"], f"download failed: {error}"))
        else:
            deck[person["id"]] = make_entry(person, facts[person["enwiki"]], credit)
    return skipped


def write_deck(people: list[dict], deck: dict[str, dict]) -> None:
    """Save the deck, in the order of the CSV."""
    entries = [deck[person["id"]] for person in people if person["id"] in deck]
    PEOPLE_JSON.write_text(
        json.dumps(entries, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def print_report(
    people: list[dict], deck: dict[str, dict], skipped: list[tuple[str, str]]
) -> None:
    kept = {person["id"] for person in people} & deck.keys()
    print(f"\n{len(kept)} of {len(people)} people are in the deck.")
    if skipped:
        print(f"Skipped {len(skipped)}:")
        for name, reason in skipped:
            print(f"  - {name}: {reason}")

    used = {f"{person_id}.jpg" for person_id in kept}
    unused = sorted({photo.name for photo in FACES_DIR.glob("[!.]*")} - used)
    if unused:
        print(f"Photos no longer in the deck: {', '.join(unused)}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Build the deck of famous people.")
    parser.add_argument(
        "--refresh",
        nargs="*",
        metavar="NAME",
        help="look these people up again, or everyone if no name is given",
    )
    refresh = parser.parse_args().refresh
    if not shutil.which("sips"):
        sys.exit("Cropping the photos needs `sips`, which only macOS has.")

    people = read_people()
    unknown = set(refresh or []) - {person["name"] for person in people}
    if unknown:
        sys.exit(f"Not in people.csv: {', '.join(sorted(unknown))}")
    FACES_DIR.mkdir(parents=True, exist_ok=True)

    deck = read_deck()
    to_look_up = []
    for person in people:
        entry = deck.get(person["id"])
        asked_for = refresh == [] or person["name"] in (refresh or [])
        if asked_for or needs_lookup(person, entry):
            to_look_up.append(person)
        else:
            # The facts are still good, but the CSV may say something new.
            deck[person["id"]] = make_entry(person, entry, entry["credit"])

    try:
        skipped = look_up(to_look_up, deck)
    finally:
        # Even after Ctrl+C, so the next run only has to do the rest.
        write_deck(people, deck)
    print_report(people, deck, skipped)


if __name__ == "__main__":
    main()
