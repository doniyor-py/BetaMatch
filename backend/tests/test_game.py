import random

import pytest

from app.characters import CHARACTERS, CHARACTERS_BY_ID
from app.game import Game, GameError, Phase


def new_game(turn="ann"):
    """A game with known secrets: Ann is hiding Hiro, Ben is hiding Lena."""
    return Game(
        player_ids=("ann", "ben"),
        secrets={"ann": CHARACTERS_BY_ID["hiro"], "ben": CHARACTERS_BY_ID["lena"]},
        turn=turn,
    )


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


def test_start_deals_secrets_and_picks_who_goes_first():
    game = Game.start(["ann", "ben"], random.Random(1))

    assert set(game.secrets) == {"ann", "ben"}
    assert all(secret in CHARACTERS for secret in game.secrets.values())
    assert game.turn in ("ann", "ben")
    assert game.phase is Phase.ASKING


def test_each_player_sees_only_their_own_character():
    view = new_game().view_for("ann")

    assert view["your_character"] == "hiro"
    assert view["their_character"] is None
    assert "lena" not in str(view)


def test_answering_passes_the_turn_and_records_the_question():
    game = new_game(turn="ann")

    game.ask("ann", "Glasses?")
    game.answer("ben", True)

    assert (game.turn, game.phase) == ("ben", Phase.ASKING)
    assert game.view_for("ann")["history"] == [
        {"you_asked": True, "question": "Glasses?", "answer": True}
    ]
    assert game.view_for("ben")["history"] == [
        {"you_asked": False, "question": "Glasses?", "answer": True}
    ]


def test_only_the_current_player_can_ask_or_guess():
    game = new_game(turn="ann")

    with pytest.raises(GameError, match="not your turn"):
        game.ask("ben", "Hat?")
    with pytest.raises(GameError, match="not your turn"):
        game.guess("ben", "hiro")
    assert (game.turn, game.phase) == ("ann", Phase.ASKING)


def test_a_question_must_be_answered_by_the_other_player_first():
    game = new_game(turn="ann")
    game.ask("ann", "Hat?")

    with pytest.raises(GameError, match="Wait for the other player"):
        game.answer("ann", True)
    with pytest.raises(GameError, match="Wait for your question"):
        game.ask("ann", "Glasses?")
    with pytest.raises(GameError, match="Wait for your question"):
        game.guess("ann", "lena")
    assert (game.phase, game.question) == (Phase.ANSWERING, "Hat?")


def test_cannot_answer_when_nothing_was_asked():
    with pytest.raises(GameError, match="no question"):
        new_game().answer("ben", True)
