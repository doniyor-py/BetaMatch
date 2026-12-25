"""Tests for scripts/build_deck.py. No network calls."""

import pytest

import build_deck
from build_deck import (
    article_url,
    crop_box,
    file_name,
    is_free_license,
    make_entry,
    read_credit,
    needs_lookup,
    read_crop,
    read_facts,
    read_year,
    short_description,
    slugify,
    strip_html,
    thumb_width,
)


@pytest.mark.parametrize(
    ("name", "slug"),
    [
        ("Lionel Messi", "lionel-messi"),
        ("Beyoncé", "beyonce"),
        ("Luka Modrić", "luka-modric"),
        ("Robert Downey Jr.", "robert-downey-jr"),
        ("  Queen   Elizabeth II ", "queen-elizabeth-ii"),
        # "Ø" has no accent to remove, so it needs its own rule.
        ("Martin Ødegaard", "martin-odegaard"),
    ],
)
def test_slugify(name, slug):
    assert slugify(name) == slug


@pytest.mark.parametrize(
    "name",
    [
        "CC0",
        "CC0 1.0",
        "Public domain",
        "CC BY 2.0",
        "CC BY 4.0",
        "CC BY-SA 3.0",
        "CC BY-SA 3.0 de",
        "cc-by-sa-4.0",
        "OGL 3",
        "OGL 3.0",
    ],
)
def test_free_licenses_are_accepted(name):
    assert is_free_license(name)


@pytest.mark.parametrize(
    "name",
    [
        "CC BY-NC 2.0",
        "CC BY-ND 4.0",
        "CC BY-NC-SA 4.0",
        "CC BY-NC-ND 3.0",
        "CC BY-NC",
        "Fair use",
        "GFDL",
        "OGL 1.0",
        "All rights reserved",
        "Not public domain",
        "",
        None,
    ],
)
def test_other_licenses_are_rejected(name):
    assert not is_free_license(name)


@pytest.mark.parametrize(
    ("markup", "text"),
    [
        ("Jane Doe", "Jane Doe"),
        ('<a href="https://example.com">Jane Doe</a>', "Jane Doe"),
        ("Jane &amp; John", "Jane & John"),
        ("Jane Doe<br />Example Agency", "Jane Doe Example Agency"),
        ("<p>Jane\n  Doe</p>\n", "Jane Doe"),
        ("J<b>an</b>e", "Jane"),
        # Commons repeats some names in a hidden element.
        ('Unknown<span style="display: none;">Unknown</span>', "Unknown"),
        # Escaped angle brackets are text, not a tag.
        ("Jane &lt;jane@example.com&gt;", "Jane <jane@example.com>"),
        ("", ""),
    ],
)
def test_strip_html(markup, text):
    assert strip_html(markup) == text


@pytest.mark.parametrize(
    ("description", "tidy"),
    [
        ("English actress (born 1990)", "English actress"),
        ("Dutch painter (1853–1890)", "Dutch painter"),
        ("English association football player (born 1975)", "English footballer"),
        ("Spanish association football manager", "Spanish football manager"),
        # Brackets without a year say something worth keeping.
        ("founder of an empire (Tamerlane)", "Founder of an empire (Tamerlane)"),
        ("", ""),
    ],
)
def test_short_description(description, tidy):
    assert short_description(description) == tidy


def test_read_year():
    assert read_year("1975-05-02T00:00:00Z") == 1975
    assert read_year("0980-01-01T00:00:00Z") == 980
    # The query service has a year 0, so 100 BC is its year -99.
    assert read_year("-0099-07-12T00:00:00Z") == -100
    assert read_year(None) is None


def test_read_facts():
    row = {
        "article": {"value": "https://en.wikipedia.org/wiki/Jane_Doe"},
        "about": {"value": "Ghanaian painter (born 1950)"},
        "gender": {"value": "http://www.wikidata.org/entity/Q6581072"},
        "born": {"value": "1950-01-01T00:00:00Z"},
        "fame": {"value": "9"},
        "photo": {"value": "http://commons.wikimedia.org/wiki/Special:FilePath/Jane%20Do%C3%A9.jpg"},
    }

    assert read_facts(row) == {
        "about": "Ghanaian painter",
        "gender": "woman",
        "born": 1950,
        "died": None,
        "fame": 9,
        "photo": "Jane Doé.jpg",
    }
    assert read_facts({"fame": {"value": "1"}}) == {
        "about": "",
        "gender": None,
        "born": None,
        "died": None,
        "fame": 1,
        "photo": None,
    }


def test_thumbnails_are_wide_enough_for_the_crop():
    assert thumb_width(None) == 330
    assert thumb_width((0, 0, 100)) == 330
    # Half of a 330px photo is only 165px, so take the next size.
    assert thumb_width((25, 10, 50)) == 960
    assert thumb_width((40, 10, 1)) == 3840


def test_crop_box_is_in_pixels():
    assert crop_box(500, 800, read_crop("10 20.5 60")) == (50, 102, 300)


def test_crop_box_without_a_crop_is_the_square_at_the_top():
    assert crop_box(800, 500, None) == (150, 0, 500)
    # One pixel off, because sips would take 0, 0 to mean the middle.
    assert crop_box(500, 800, None) == (0, 1, 500)
    assert crop_box(500, 500, None) == (0, 0, 500)


def test_crop_box_never_leaves_the_photo():
    assert crop_box(500, 400, (50, 50, 90)) == (100, 0, 400)
    assert crop_box(500, 800, (80, 0, 40)) == (300, 0, 200)


def test_article_url():
    wikipedia = "https://en.wikipedia.org/wiki"

    assert article_url("Lisa (rapper)") == f"{wikipedia}/Lisa_(rapper)"
    assert article_url("N'Golo Kanté") == f"{wikipedia}/N%27Golo_Kant%C3%A9"


def test_file_name():
    source = "https://commons.wikimedia.org/wiki/File:Beyonc%C3%A9_at_a_(big)_show.jpg"

    assert file_name(source) == "Beyoncé at a (big) show.jpg"


# --- The CSV and the deck of the last run ---------------------------------------

HEADER = "name,card_name,category,country,continent,enwiki,photo,crop,about,born,died\n"


def write_csv(tmp_path, monkeypatch, *rows):
    people_csv = tmp_path / "people.csv"
    people_csv.write_text(HEADER + "".join(f"{row}\n" for row in rows))
    monkeypatch.setattr(build_deck, "PEOPLE_CSV", people_csv)


def test_read_people(tmp_path, monkeypatch):
    write_csv(
        tmp_path,
        monkeypatch,
        "Jane Doe,,arts,Ghana,Africa,Jane Doe,,,,,",
        "Bartholomew Featherstonehaugh,Bart,screen,Fiji,Oceania,Bart F,b.jpg,5 0 50.5,,1901,",
    )

    jane, bart = build_deck.read_people()

    # Only a name that is too long for a card needs a shorter one.
    assert (jane["id"], jane["card_name"], jane["crop"]) == ("jane-doe", "Jane Doe", None)
    assert (bart["card_name"], bart["crop"]) == ("Bart", (5, 0, 50.5))
    assert (bart["born"], bart["died"]) == (1901, None)


@pytest.mark.parametrize(
    ("row", "problem"),
    [
        ("Jané Doe,,arts,Ghana,Africa,Jane Doe,,,,,", "needs its own id"),
        ("Joe,,film,Ghana,Africa,Joe,,,,,", "unknown category"),
        ("Joe,,arts,Ghana,Afrika,Joe,,,,,", "unknown continent"),
        ("Joe,,arts,Ghana,Africa,Joe,,10 20,,,", "three numbers"),
        ("Joe,,arts,Ghana,Africa,Joe,,,,May 1901,", "born must be a year"),
    ],
)
def test_mistakes_in_the_csv_are_reported(tmp_path, monkeypatch, row, problem):
    write_csv(tmp_path, monkeypatch, "Jane Doe,,arts,Ghana,Africa,Jane Doe,,,,,", row)

    with pytest.raises(SystemExit, match=problem):
        build_deck.read_people()


@pytest.mark.parametrize(
    ("metadata", "author"),
    [
        ({"Artist": "<a>Ann</a>", "Attribution": "Ann, 2020"}, "Ann"),
        ({"Attribution": "© Ben"}, "Ben"),
        ({"Artist": "Unknown author", "Attribution": "Ben"}, "Ben"),
        ({}, "Unknown author"),
    ],
)
def test_the_author_of_a_photo(metadata, author):
    fields = {"LicenseShortName": "CC BY 4.0", **metadata}
    info = {
        "extmetadata": {name: {"value": value} for name, value in fields.items()},
        "descriptionurl": "https://commons.wikimedia.org/wiki/File:Jane.jpg",
    }

    assert read_credit({"imageinfo": [info]})["author"] == author


PERSON = {
    "id": "jane-doe",
    "name": "Jane Doe",
    "card_name": "Jane",
    "category": "arts",
    "country": "Ghana",
    "continent": "Africa",
    "photo": "Jane Doe.jpg",
    "about": "",
    "born": None,
    "died": None,
}
FACTS = {"about": "Ghanaian painter", "gender": "woman", "born": 1950, "died": None, "fame": 9}
CREDIT = {"source": "https://commons.wikimedia.org/wiki/File:Jane_Doe.jpg"}


def test_what_the_csv_says_wins_over_wikidata():
    assert make_entry(PERSON, FACTS, CREDIT)["about"] == "Ghanaian painter"

    entry = make_entry(PERSON | {"about": "Famous painter", "died": 2020}, FACTS, CREDIT)

    assert entry["about"] == "Famous painter"
    assert entry["image"] == "/faces/jane-doe.jpg"
    assert (entry["born"], entry["died"], entry["credit"]) == (1950, 2020, CREDIT)


def test_only_new_people_and_changed_photos_are_looked_up(tmp_path, monkeypatch):
    monkeypatch.setattr(build_deck, "FACES_DIR", tmp_path)
    entry = make_entry(PERSON, FACTS, CREDIT)
    assert needs_lookup(PERSON, entry)  # their photo isn't there yet

    (tmp_path / "jane-doe.jpg").touch()

    assert needs_lookup(PERSON, None)
    assert not needs_lookup(PERSON, entry)
    assert needs_lookup(PERSON | {"photo": "Another photo.jpg"}, entry)
    # No photo in the CSV means that any photo will do.
    assert not needs_lookup(PERSON | {"photo": ""}, entry)
