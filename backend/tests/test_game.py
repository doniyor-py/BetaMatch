from app.characters import CHARACTERS, CHARACTERS_BY_ID


def test_deck_has_24_characters_with_unique_ids():
    assert len(CHARACTERS) == 24
    assert len(CHARACTERS_BY_ID) == 24


def test_no_two_characters_look_the_same():
    looks = {(c.hair, c.glasses, c.hat, c.beard) for c in CHARACTERS}

    assert len(looks) == len(CHARACTERS)


def test_characters_endpoint_lists_the_deck(client):
    response = client.get("/characters")

    assert response.status_code == 200
    body = response.json()
    assert [c["id"] for c in body] == [c.id for c in CHARACTERS]
    assert body[0] == {
        "id": "amara",
        "name": "Amara",
        "hair": "black",
        "glasses": False,
        "hat": True,
        "beard": False,
    }
