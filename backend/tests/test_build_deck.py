"""Tests for scripts/build_deck.py. No network calls."""

import pytest

import build_deck
from build_deck import is_free_license, slugify, strip_html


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


def test_the_card_name_is_the_name_unless_the_file_gives_a_shorter_one(tmp_path, monkeypatch):
    people_csv = tmp_path / "people.csv"
    people_csv.write_text(
        "name,category,enwiki,card_name\n"
        "Jane Doe,film,Jane Doe,\n"
        "Bartholomew Featherstonehaugh,film,Bartholomew Featherstonehaugh,Bart\n"
    )
    monkeypatch.setattr(build_deck, "PEOPLE_CSV", people_csv)
    monkeypatch.setattr(build_deck, "FACES_DIR", tmp_path)
    monkeypatch.setattr(build_deck, "find_image", lambda title: f"{title}.jpg")
    monkeypatch.setattr(
        build_deck, "find_photo", lambda file: ("https://example.com/a.jpg", {"source": "a"})
    )
    monkeypatch.setattr(build_deck, "fetch", lambda url: b"photo")

    deck = [build_deck.build_entry(p, None, False) for p in build_deck.read_people()]

    assert [(entry["name"], entry["card_name"]) for entry in deck] == [
        ("Jane Doe", "Jane Doe"),
        ("Bartholomew Featherstonehaugh", "Bart"),
    ]
