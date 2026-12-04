import random

import pytest

from app.characters import CHARACTERS, CHARACTERS_BY_ID
from app.game import Game, GameError, Phase, named_character


def new_game(turn="ann"):
    """A game past choosing: Ann is hiding Hiro, Ben is hiding Lena."""
    return Game(
        player_ids=("ann", "ben"),
        secrets={"ann": CHARACTERS_BY_ID["hiro"], "ben": CHARACTERS_BY_ID["lena"]},
        turn=turn,
        phase=Phase.ASKING,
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


def test_start_waits_for_both_players_to_choose():
    game = Game.start(["ann", "ben"], random.Random(1))

    assert game.secrets == {}
    assert game.turn in ("ann", "ben")
    assert game.phase is Phase.CHOOSING


def test_questions_start_once_both_players_have_chosen():
    game = Game.start(["ann", "ben"], random.Random(1))

    game.choose("ann", "hiro")
    assert game.phase is Phase.CHOOSING
    game.choose("ben", "lena")

    assert game.phase is Phase.ASKING
    assert game.secrets == {"ann": CHARACTERS_BY_ID["hiro"], "ben": CHARACTERS_BY_ID["lena"]}


def test_both_players_may_hide_the_same_character():
    game = Game.start(["ann", "ben"], random.Random(1))

    game.choose("ann", "hiro")
    game.choose("ben", "hiro")

    assert game.phase is Phase.ASKING


def test_a_chosen_character_cannot_be_changed():
    game = Game.start(["ann", "ben"], random.Random(1))
    game.choose("ann", "hiro")

    with pytest.raises(GameError, match="already chosen"):
        game.choose("ann", "lena")
    assert game.secrets == {"ann": CHARACTERS_BY_ID["hiro"]}


def test_choosing_an_unknown_character_is_rejected():
    game = Game.start(["ann", "ben"], random.Random(1))

    with pytest.raises(GameError, match="Unknown character"):
        game.choose("ann", "nobody")
    assert game.secrets == {}


def test_no_questions_or_guesses_while_choosing():
    game = Game.start(["ann", "ben"], random.Random(1))

    with pytest.raises(GameError, match="both players have chosen"):
        game.ask(game.turn, "Hat?")
    with pytest.raises(GameError, match="both players have chosen"):
        game.guess(game.turn, "hiro")


def test_no_choosing_once_questions_have_started():
    with pytest.raises(GameError, match="already chosen"):
        new_game().choose("ann", "zuri")


def test_while_choosing_players_see_who_is_ready_but_not_what_they_chose():
    game = Game.start(["ann", "ben"], random.Random(1))
    game.choose("ann", "hiro")

    ann_view, ben_view = game.view_for("ann"), game.view_for("ben")

    assert (ann_view["your_character"], ann_view["they_chose"]) == ("hiro", False)
    assert (ben_view["your_character"], ben_view["they_chose"]) == (None, True)
    assert "hiro" not in str(ben_view)
    assert not ann_view["your_turn"] and not ben_view["your_turn"]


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
        {"you_asked": True, "question": "Glasses?", "answer": True, "guess": False}
    ]
    assert game.view_for("ben")["history"] == [
        {"you_asked": False, "question": "Glasses?", "answer": True, "guess": False}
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


def test_right_guess_wins_and_reveals_both_characters():
    game = new_game(turn="ann")

    assert game.guess("ann", "lena") is True

    ann_view, ben_view = game.view_for("ann"), game.view_for("ben")
    assert (ann_view["phase"], ann_view["you_won"], ann_view["their_character"]) == (
        "over",
        True,
        "lena",
    )
    assert (ben_view["you_won"], ben_view["their_character"]) == (False, "hiro")


def test_wrong_guess_passes_the_turn():
    game = new_game(turn="ann")

    assert game.guess("ann", "zuri") is False

    assert (game.phase, game.turn, game.winner) == (Phase.ASKING, "ben", None)
    assert game.view_for("ben")["history"] == [
        {"you_asked": False, "question": "Is it Zuri?", "answer": False, "guess": True}
    ]


@pytest.mark.parametrize(
    "question",
    ["Is it Lena?", "is it lena", "Lena?", "Is your character Lena?", "Are you Lena?!"],
)
def test_a_question_that_names_a_character_is_a_guess(question):
    assert named_character(question).id == "lena"


@pytest.mark.parametrize(
    "question",
    ["Is it Lena or Hiro?", "Does your character have Lena's hair?", "Is it a man?", "Glasses?"],
)
def test_other_questions_are_not_guesses(question):
    assert named_character(question) is None


def test_asking_for_the_right_name_wins_without_an_answer():
    game = new_game(turn="ann")

    game.ask("ann", "Is it Lena?")

    assert (game.phase, game.winner, game.question) == (Phase.OVER, "ann", None)
    assert game.view_for("ann")["history"] == [
        {"you_asked": True, "question": "Is it Lena?", "answer": True, "guess": True}
    ]


def test_asking_for_the_wrong_name_passes_the_turn_without_an_answer():
    game = new_game(turn="ann")

    game.ask("ann", "is it zuri")

    assert (game.phase, game.turn, game.question) == (Phase.ASKING, "ben", None)
    assert game.history[-1].answer is False


def test_a_question_that_mentions_a_name_is_answered_as_usual():
    game = new_game(turn="ann")

    game.ask("ann", "Does your character have Lena's hair?")

    assert (game.phase, game.question) == (Phase.ANSWERING, "Does your character have Lena's hair?")


def test_guessing_an_unknown_character_is_rejected():
    game = new_game(turn="ann")

    with pytest.raises(GameError, match="Unknown character"):
        game.guess("ann", "nobody")
    assert game.phase is Phase.ASKING


def test_no_moves_after_the_game_is_over():
    game = new_game(turn="ann")
    game.guess("ann", "lena")

    with pytest.raises(GameError, match="over"):
        game.ask("ben", "Hat?")
    with pytest.raises(GameError, match="over"):
        game.answer("ben", True)
    with pytest.raises(GameError, match="over"):
        game.guess("ben", "hiro")
    assert game.winner == "ann"


def test_rematch_only_after_the_game_ends():
    with pytest.raises(GameError, match="Finish this game first"):
        new_game().rematch()


def test_rematch_starts_a_fresh_game_with_the_same_players():
    game = new_game(turn="ann")
    game.ask("ann", "Hat?")
    game.answer("ben", False)
    game.guess("ben", "hiro")

    fresh = game.rematch(random.Random(1))

    assert fresh.player_ids == ("ann", "ben")
    assert (fresh.phase, fresh.secrets, fresh.question, fresh.history, fresh.winner) == (
        Phase.CHOOSING,
        {},
        None,
        [],
        None,
    )
