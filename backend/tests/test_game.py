import random

import pytest

from app.characters import CHARACTERS, CHARACTERS_BY_ID
from app.decks import CLASSIC, DECK_SIZE, FAMOUS, FamousPerson, PhotoCredit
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


def without_cards(view):
    """Everything in a view except the cards, which name all 24 characters."""
    return {key: value for key, value in view.items() if key != "cards"}


def test_while_choosing_players_see_who_is_ready_but_not_what_they_chose():
    game = Game.start(["ann", "ben"], random.Random(1))
    game.choose("ann", "hiro")

    ann_view, ben_view = game.view_for("ann"), game.view_for("ben")

    assert (ann_view["your_character"], ann_view["they_chose"]) == ("hiro", False)
    assert (ben_view["your_character"], ben_view["they_chose"]) == (None, True)
    assert "hiro" not in str(without_cards(ben_view))
    assert not ann_view["your_turn"] and not ben_view["your_turn"]


def test_each_player_sees_only_their_own_character():
    view = new_game().view_for("ann")

    assert view["your_character"] == "hiro"
    assert view["their_character"] is None
    assert "lena" not in str(without_cards(view))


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


def test_a_game_uses_the_classic_deck_unless_told_otherwise():
    game = Game.start(["ann", "ben"], random.Random(1))

    assert game.deck is CLASSIC
    assert game.cards == CHARACTERS


def test_a_famous_game_gets_24_random_cards_from_the_pool():
    game = Game.start(["ann", "ben"], random.Random(1), FAMOUS)

    assert len({card.id for card in game.cards}) == DECK_SIZE
    assert set(game.cards) <= set(FAMOUS.cards)


def test_the_same_seed_starts_the_same_famous_game():
    first = Game.start(["ann", "ben"], random.Random(7), FAMOUS)
    second = Game.start(["ann", "ben"], random.Random(7), FAMOUS)

    assert first == second


def test_a_famous_rematch_draws_new_cards_from_the_same_deck():
    rng = random.Random(1)
    game = Game.start(["ann", "ben"], rng, FAMOUS)
    game.phase = Phase.OVER

    fresh = game.rematch(rng)

    assert fresh.deck is FAMOUS
    assert len({card.id for card in fresh.cards}) == DECK_SIZE
    assert set(fresh.cards) != set(game.cards)


def test_a_classic_rematch_keeps_the_same_24_cards():
    game = Game.start(["ann", "ben"], random.Random(1))
    game.phase = Phase.OVER

    assert game.rematch(random.Random(2)).cards == CHARACTERS


def famous_game():
    """A famous game past choosing, and someone from the pool who isn't in it."""
    game = Game.start(["ann", "ben"], random.Random(1), FAMOUS)
    outsider = next(card for card in FAMOUS.cards if card not in game.cards)
    game.choose("ann", game.cards[0].id)
    game.choose("ben", game.cards[1].id)
    return game, outsider


def test_choosing_someone_who_is_not_in_this_game_is_rejected():
    _, outsider = famous_game()
    game = Game.start(["ann", "ben"], random.Random(1), FAMOUS)

    for character_id in (outsider.id, "hiro"):  # in the pool; in the other deck
        with pytest.raises(GameError, match="Unknown character"):
            game.choose("ann", character_id)
    assert game.secrets == {}


def test_guessing_someone_who_is_not_in_this_game_is_rejected():
    game, outsider = famous_game()
    asker = game.turn

    with pytest.raises(GameError, match="Unknown character"):
        game.guess(asker, outsider.id)
    # A rejected guess isn't a wrong guess, so it doesn't cost the turn.
    assert (game.turn, game.history) == (asker, [])


def test_guessing_the_right_famous_person_wins():
    game, _ = famous_game()
    asker = game.turn

    assert game.guess(asker, game.secrets[game.opponent(asker)].id) is True
    assert game.winner == asker


def person(name, card_name=None):
    """A made-up card, so these tests don't depend on who is in the pool."""
    credit = PhotoCredit(author="Ann", license="CC0", license_url=None, source="")
    return FamousPerson(
        id=name,
        name=name,
        card_name=card_name or name,
        category="film",
        image="",
        credit=credit,
    )


PEOPLE = [
    person(name)
    for name in (
        "Lionel Messi",
        "Kylian Mbappé",
        "Kevin De Bruyne",
        "Robert Downey Jr.",
        "Queen Elizabeth II",
        "The Weeknd",
        "Neymar",
        "Beyoncé",
        "Will Smith",
        "Sam Smith",
    )
]


@pytest.mark.parametrize(
    ("question", "name"),
    [
        # The full name, or the last name on its own.
        ("Is it Lionel Messi?", "Lionel Messi"),
        ("Is it Messi?", "Lionel Messi"),
        ("messi", "Lionel Messi"),
        ("Is your character called LIONEL  MESSI ?!", "Lionel Messi"),
        ("Is it Kevin De Bruyne?", "Kevin De Bruyne"),
        ("Is it De Bruyne?", "Kevin De Bruyne"),
        ("Is it The Weeknd?", "The Weeknd"),
        ("Is it Weeknd?", "The Weeknd"),
        # Accents don't matter, whichever side has them.
        ("Is it Mbappe?", "Kylian Mbappé"),
        ("Is it Mbappé?", "Kylian Mbappé"),
        ("Is it Mbappe\u0301?", "Kylian Mbappé"),  # "é" typed as "e" + an accent
        ("Is it Méssi?", "Lionel Messi"),
        # Neither do dots and suffixes.
        ("Is it Downey?", "Robert Downey Jr."),
        ("Is it Downey Jr.?", "Robert Downey Jr."),
        ("Is it Robert Downey?", "Robert Downey Jr."),
        ("Is it Robert Downey Jr?", "Robert Downey Jr."),
        ("Is it Queen Elizabeth?", "Queen Elizabeth II"),
        ("Is it Elizabeth II?", "Queen Elizabeth II"),
        # Single-word names.
        ("Is it Neymar?", "Neymar"),
        ("Beyonce?", "Beyoncé"),
        # The full name still works when the last name is shared.
        ("Is it Will Smith?", "Will Smith"),
    ],
)
def test_full_and_last_names_are_guesses(question, name):
    assert named_character(question, PEOPLE).name == name


@pytest.mark.parametrize(
    "question",
    [
        "Is it Smith?",  # Will or Sam?
        "Is it Lionel?",  # a first name alone
        "Is it Jr?",
        "Is it Messi or Neymar?",
        "Is it Lionel Messi's friend?",
        "Does your character play with Messi?",
        "Is it a queen?",
        "Is it Serena Williams?",  # not in this game
        "Is it?",
        "?",
    ],
)
def test_anything_else_stays_a_normal_question(question):
    assert named_character(question, PEOPLE) is None


def test_names_are_matched_against_the_cards_in_this_game():
    smiths = [card for card in PEOPLE if card.name.endswith("Smith")]

    # Shared in a game with both Smiths, but a guess when only one is in it.
    assert named_character("Is it Smith?", smiths) is None
    assert named_character("Is it Smith?", smiths[:1]) is smiths[0]


KHABIB = person("Khabib Nurmagomedov", "Khabib")
SIR_DAVID = person("David Attenborough", "Sir David")
BEYONCE = person("Beyoncé Knowles-Carter", "Beyoncé")
SHORT_NAMES = [KHABIB, SIR_DAVID, BEYONCE, person("David Beckham")]


@pytest.mark.parametrize(
    ("question", "card"),
    [
        ("Is it Khabib?", KHABIB),
        ("khabib", KHABIB),
        ("Is it KHÁBIB?", KHABIB),
        ("Is it Beyonce?", BEYONCE),
        ("Is it Sir David?", SIR_DAVID),
        # The name that isn't on the card keeps working.
        ("Is it Nurmagomedov?", KHABIB),
        ("Is it Khabib Nurmagomedov?", KHABIB),
        ("Is it Attenborough?", SIR_DAVID),
    ],
)
def test_the_name_on_the_card_is_a_guess_too(question, card):
    assert named_character(question, SHORT_NAMES) is card


def test_part_of_a_card_name_is_not_a_guess():
    # It could just as well mean David Beckham.
    assert named_character("Is it David?", SHORT_NAMES) is None


def test_a_card_name_that_fits_several_cards_is_a_normal_question():
    cards = [KHABIB, person("Ali Khabib")]

    assert named_character("Is it Khabib?", cards) is None
    assert named_character("Is it Khabib Nurmagomedov?", cards) is KHABIB


def test_every_famous_person_can_be_guessed_by_full_name_and_card_name():
    for card in FAMOUS.cards:
        assert named_character(f"Is it {card.name}?", FAMOUS.cards) is card
        assert named_character(f"Is it {card.card_name}?", FAMOUS.cards) is card


def test_naming_the_right_famous_person_wins_without_an_answer():
    game, _ = famous_game()
    asker = game.turn

    game.ask(asker, f"Is it {game.secrets[game.opponent(asker)].name}?")

    assert (game.phase, game.winner) == (Phase.OVER, asker)


def test_naming_someone_who_is_not_in_this_game_is_a_normal_question():
    game, outsider = famous_game()

    game.ask(game.turn, f"Is it {outsider.name}?")

    assert game.phase is Phase.ANSWERING


def test_a_shared_last_name_waits_for_an_answer():
    game = Game(
        player_ids=("ann", "ben"),
        turn="ann",
        cards=tuple(PEOPLE),
        secrets={"ann": PEOPLE[0], "ben": PEOPLE[-1]},
        phase=Phase.ASKING,
    )

    game.ask("ann", "Is it Smith?")

    assert (game.phase, game.question) == (Phase.ANSWERING, "Is it Smith?")


def test_both_players_see_the_deck_and_the_same_cards():
    game, _ = famous_game()

    ann_view, ben_view = game.view_for("ann"), game.view_for("ben")

    assert ann_view["deck"] == "famous"
    assert [card["id"] for card in ann_view["cards"]] == [card.id for card in game.cards]
    assert ann_view["cards"] == ben_view["cards"]
    fields = {"id", "name", "card_name", "category", "image", "credit"}
    assert set(ann_view["cards"][0]) == fields
    assert set(ann_view["cards"][0]["credit"]) == {"author", "license", "license_url", "source"}
