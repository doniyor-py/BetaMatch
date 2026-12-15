"""Build the "famous people" deck from Wikidata and Wikimedia Commons.

    python3 scripts/build_deck.py            # download only the missing photos
    python3 scripts/build_deck.py --refresh  # download every photo again

Reads scripts/people.csv, saves photos in frontend/public/faces and writes
backend/app/decks/famous.json. Only freely licensed photos are kept, each with
the credit its licence asks for. Standard library only, so there is nothing to
install.
"""

import argparse
import csv
import html
import http.client
import json
import re
import ssl
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PEOPLE_CSV = ROOT / "scripts" / "people.csv"
FACES_DIR = ROOT / "frontend" / "public" / "faces"
DECK_JSON = ROOT / "backend" / "app" / "decks" / "famous.json"

WIKIDATA_API = "https://www.wikidata.org/w/api.php"
COMMONS_API = "https://commons.wikimedia.org/w/api.php"
# Wikimedia asks every client to say who it is and where to find its owner.
USER_AGENT = "BetaMatchDeckBuilder/1.0 (https://github.com/doniyor-py/BetaMatch)"

THUMB_WIDTH = 330  # one of Wikimedia's standard thumbnail sizes
PAUSE = 0.5  # seconds before every request
MAX_ATTEMPTS = 5
IMAGE_TYPES = {".jpg", ".jpeg", ".png", ".webp", ".gif"}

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


def call_api(api: str, **params: str | int) -> dict:
    query = urllib.parse.urlencode({**params, "format": "json", "formatversion": 2})
    data = json.loads(fetch(f"{api}?{query}"))
    # MediaWiki reports its own errors with a normal 200 response.
    if "error" in data:
        raise FetchError(f"API error: {data['error'].get('code')}")
    return data


def find_image(title: str) -> str:
    """Return the Commons file name of a person's main picture on Wikidata."""
    data = call_api(
        WIKIDATA_API,
        action="wbgetentities",
        sites="enwiki",
        titles=title,
        props="claims",
    )
    entity = next(iter(data["entities"].values()))
    if "missing" in entity:
        raise SkipPerson("title not found")

    claims = entity.get("claims") or {}  # an empty list when there are none
    images = [
        claim
        for claim in claims.get("P18", [])
        if claim["rank"] != "deprecated" and claim["mainsnak"]["snaktype"] == "value"
    ]
    if not images:
        raise SkipPerson("no image")
    # False sorts before True, so a "preferred" picture comes first.
    best = min(images, key=lambda claim: claim["rank"] != "preferred")
    return best["mainsnak"]["datavalue"]["value"]


def find_photo(file_name: str) -> tuple[str, dict]:
    """Return the thumbnail URL and the credit of a freely licensed file."""
    data = call_api(
        COMMONS_API,
        action="query",
        prop="imageinfo",
        iiprop="url|extmetadata",
        iiurlwidth=THUMB_WIDTH,
        titles=f"File:{file_name}",
    )
    page = data["query"]["pages"][0]
    if not page.get("imageinfo"):
        raise SkipPerson("no image")
    info = page["imageinfo"][0]
    metadata = {key: field["value"] for key, field in info["extmetadata"].items()}

    license_name = metadata.get("LicenseShortName")
    if not is_free_license(license_name):
        raise SkipPerson(f"licence not free: {license_name or 'none given'}")

    credit = {
        "author": strip_html(metadata.get("Artist", "")) or "Unknown author",
        "license": license_name,
        "license_url": metadata.get("LicenseUrl") or None,
        "source": info["descriptionurl"],
    }
    return info["thumburl"], credit


# --- Building the deck ---------------------------------------------------------


def read_people() -> list[dict]:
    with PEOPLE_CSV.open(encoding="utf-8", newline="") as file:
        people = list(csv.DictReader(file))
    seen: set[str] = set()
    for person in people:
        person["id"] = slugify(person["name"])
        # Only names that are too long for a card need a shorter one.
        person["card_name"] = person.get("card_name") or person["name"]
        if not person["id"] or person["id"] in seen:
            sys.exit(f"{person['name']!r} needs its own id, but got {person['id']!r}")
        seen.add(person["id"])
    return people


def read_old_sources() -> dict[str, str]:
    """Return which Commons file each photo came from on the last run."""
    if not DECK_JSON.exists():
        return {}
    deck = json.loads(DECK_JSON.read_text(encoding="utf-8"))
    return {entry["id"]: entry["credit"]["source"] for entry in deck}


def build_entry(person: dict, old_source: str | None, refresh: bool) -> dict:
    thumb_url, credit = find_photo(find_image(person["enwiki"]))

    # The URL can end in "?utm_source=...", so look only at its path.
    extension = Path(urllib.parse.urlsplit(thumb_url).path).suffix.lower()
    if extension not in IMAGE_TYPES:
        raise SkipPerson(f"download failed: unexpected file type {extension!r}")
    photo = FACES_DIR / f"{person['id']}{extension}"

    # If Wikidata now points to another picture, keeping the old file would
    # credit the wrong photographer.
    replaced = old_source is not None and old_source != credit["source"]
    if refresh or replaced or not photo.exists():
        photo.write_bytes(fetch(thumb_url))

    return {
        "id": person["id"],
        "name": person["name"],
        "card_name": person["card_name"],
        "category": person["category"],
        "image": f"/faces/{photo.name}",
        "credit": credit,
    }


def print_report(total: int, deck: list[dict], skipped: list[tuple[str, str]]) -> None:
    print(f"\nKept {len(deck)} of {total} people.")
    if skipped:
        print(f"Skipped {len(skipped)}:")
        for name, reason in skipped:
            print(f"  - {name}: {reason}")

    used = {Path(entry["image"]).name for entry in deck}
    unused = sorted({photo.name for photo in FACES_DIR.glob("[!.]*")} - used)
    if unused:
        print(f"Photos no longer in the deck: {', '.join(unused)}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Build the famous people deck.")
    parser.add_argument(
        "--refresh", action="store_true", help="download photos that already exist"
    )
    refresh = parser.parse_args().refresh

    people = read_people()
    old_sources = read_old_sources()
    FACES_DIR.mkdir(parents=True, exist_ok=True)
    DECK_JSON.parent.mkdir(parents=True, exist_ok=True)

    deck: list[dict] = []
    skipped: list[tuple[str, str]] = []
    for number, person in enumerate(people, start=1):
        print(f"[{number}/{len(people)}] {person['name']}", flush=True)
        try:
            deck.append(build_entry(person, old_sources.get(person["id"]), refresh))
        except SkipPerson as reason:
            skipped.append((person["name"], str(reason)))
        except FetchError as error:
            skipped.append((person["name"], f"download failed: {error}"))

    DECK_JSON.write_text(
        json.dumps(deck, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print_report(len(people), deck, skipped)


if __name__ == "__main__":
    main()
