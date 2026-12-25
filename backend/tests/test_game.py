from collections import Counter

import pytest
from helpers import person

from app.game import Game, GameError, Phase, named_character
from app.people import PEOPLE

HIRO, LENA, ZURI = CARDS = [person("Hiro"), person("Lena"), person("Zuri")]


def new_game(turn="ann"):
    """A game past choosing: Ann is hiding Hiro, Ben is hiding Lena."""
    return Game(
        player_ids=("ann", "ben"),
        cards=(HIRO, LENA, ZURI),
        secrets={"ann": HIRO, "ben": LENA},
        turn=turn,
        phase=Phase.ASKING,
    )


def test_start_waits_for_both_players_to_choose():
    game = Game.start(["ann", "ben"], CARDS)

    assert game.secrets == {}
    assert game.turn in ("ann", "ben")
    assert game.phase is Phase.CHOOSING


def test_questions_start_once_both_players_have_chosen():
    game = Game.start(["ann", "ben"], CARDS)

    game.choose("ann", "hiro")
    assert game.phase is Phase.CHOOSING
    game.choose("ben", "lena")

    assert game.phase is Phase.ASKING
    assert game.secrets == {"ann": HIRO, "ben": LENA}


def test_both_players_may_hide_the_same_character():
    game = Game.start(["ann", "ben"], CARDS)

    game.choose("ann", "hiro")
    game.choose("ben", "hiro")

    assert game.phase is Phase.ASKING


def test_a_chosen_character_cannot_be_changed():
    game = Game.start(["ann", "ben"], CARDS)
    game.choose("ann", "hiro")

    with pytest.raises(GameError, match="already chosen"):
        game.choose("ann", "lena")
    assert game.secrets == {"ann": HIRO}


def test_choosing_an_unknown_character_is_rejected():
    game = Game.start(["ann", "ben"], CARDS)

    with pytest.raises(GameError, match="Unknown character"):
        game.choose("ann", "nobody")
    assert game.secrets == {}


def test_luck_decides_who_asks_first_unless_told_otherwise():
    turns = Counter(Game.start(["ann", "ben"], CARDS).turn for _ in range(200))

    assert turns["ann"] > 50 and turns["ben"] > 50
    assert Game.start(["ann", "ben"], CARDS, turn="ben").turn == "ben"


def test_no_questions_or_guesses_while_choosing():
    game = Game.start(["ann", "ben"], CARDS)

    with pytest.raises(GameError, match="both players have chosen"):
        game.ask(game.turn, "Hat?")
    with pytest.raises(GameError, match="both players have chosen"):
        game.guess(game.turn, "hiro")


def test_no_choosing_once_questions_have_started():
    with pytest.raises(GameError, match="already chosen"):
        new_game().choose("ann", "zuri")


def without_cards(view):
    """Everything in a view except the cards, which name everyone on the board."""
    return {key: value for key, value in view.items() if key != "cards"}


def test_while_choosing_players_see_who_is_ready_but_not_what_they_chose():
    game = Game.start(["ann", "ben"], CARDS)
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
        {"you_asked": True, "question": "Glasses?", "answer": True, "guess": None}
    ]
    assert game.view_for("ben")["history"] == [
        {"you_asked": False, "question": "Glasses?", "answer": True, "guess": None}
    ]


def test_a_no_passes_the_turn_too():
    game = new_game(turn="ann")

    game.ask("ann", "Glasses?")
    game.answer("ben", False)

    assert game.turn == "ben"


def test_not_sure_lets_the_same_player_ask_something_else():
    game = new_game(turn="ann")

    game.ask("ann", "Older than 50?")
    game.answer("ben", None)

    assert (game.turn, game.phase, game.question) == ("ann", Phase.ASKING, None)
    assert game.view_for("ann")["history"] == [
        {"you_asked": True, "question": "Older than 50?", "answer": None, "guess": None}
    ]
    game.ask("ann", "Glasses?")
    assert game.question == "Glasses?"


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
        {"you_asked": False, "question": "Is it Zuri?", "answer": False, "guess": "zuri"}
    ]


@pytest.mark.parametrize(
    "question",
    [
        "Is it Lena?",
        "is it lena",
        "Lena?",
        "Is your character Lena?",
        "Is this person Lena?",
        "Are you Lena?!",
        "Is it Lena? 🤔",
    ],
)
def test_a_question_that_names_a_character_is_a_guess(question):
    assert named_character(question, CARDS) is LENA


@pytest.mark.parametrize(
    ("name", "question"),
    [
        ("Son Heung-min", "Is it Son?"),
        ("Son Heung-min", "Is it Heung-min?"),
        ("Vinícius Júnior", "Is it Vinicius?"),
        ("Vinícius Júnior", "Is it Vinicius Jr?"),
    ],
)
def test_a_guess_can_use_the_name_everyone_knows(name, question):
    someone = person(name)
    assert named_character(question, [*CARDS, someone]) is someone


@pytest.mark.parametrize(
    "question",
    ["Is it Lena or Hiro?", "Does your character have Lena's hair?", "Is it a man?", "Glasses?"],
)
def test_other_questions_are_not_guesses(question):
    assert named_character(question, CARDS) is None


@pytest.mark.parametrize(
    ("name", "question"),
    [
        ("Jack Black", "Is he black?"),
        ("Angus Young", "Is he young?"),
        ("Stephen King", "King?"),
        ("Alexander the Great", "Is he great?"),
        ("Chris Brown", "Is he brown?"),
    ],
)
def test_a_word_that_happens_to_be_a_last_name_is_not_a_guess(name, question):
    someone = person(name)
    assert named_character(question, [*CARDS, someone]) is None
    assert named_character(f"Is it {name}?", [*CARDS, someone]) is someone


def test_asking_for_the_right_name_wins_without_an_answer():
    game = new_game(turn="ann")

    game.ask("ann", "Is it Lena?")

    assert (game.phase, game.winner, game.question) == (Phase.OVER, "ann", None)
    assert game.view_for("ann")["history"] == [
        {"you_asked": True, "question": "Is it Lena?", "answer": True, "guess": "lena"}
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


def test_a_game_cannot_go_on_forever(monkeypatch):
    monkeypatch.setattr("app.game.MAX_HISTORY", 1)
    game = new_game(turn="ann")
    game.guess("ann", "zuri")

    with pytest.raises(GameError, match="enough questions"):
        game.ask("ben", "Hat?")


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


FAMOUS = [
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
        "Shaquille O'Neal",
        "Alberto Santos-Dumont",
        "Martin Ødegaard",
        "MrBeast",
        "A. R. Rahman",
        "Prince",
        "Prince William",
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
        ("Is it Prince?", "Prince"),
        ("Is it Prince William?", "Prince William"),
        # Apostrophes, hyphens and spaces are typed in many ways.
        ("Is it O\u2019Neal?", "Shaquille O'Neal"),
        ("Is it Shaquille ONeal?", "Shaquille O'Neal"),
        ("Is it Santos Dumont?", "Alberto Santos-Dumont"),
        ("Is it Odegaard?", "Martin Ødegaard"),
        ("Is it Mr Beast?", "MrBeast"),
        ("Is it AR Rahman?", "A. R. Rahman"),
        # Other ways to say it.
        ("It's Messi!", "Lionel Messi"),
        ("I think it\u2019s Messi", "Lionel Messi"),
        ("Maybe he is Neymar?", "Neymar"),
    ],
)
def test_full_and_last_names_are_guesses(question, name):
    assert named_character(question, FAMOUS).name == name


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
        "It's a prince",
        "Is it?",
        "?",
    ],
)
def test_anything_else_stays_a_normal_question(question):
    assert named_character(question, FAMOUS) is None


def test_names_are_matched_against_the_cards_in_this_game():
    will, sam = person("Will Smith"), person("Sam Smith")

    # Shared in a game with both Smiths, but a guess when only one is in it.
    assert named_character("Is it Smith?", [will, sam]) is None
    assert named_character("Is it Smith?", [will]) is will


def test_a_last_name_that_is_also_a_first_name_is_a_normal_question():
    cristiano, ronaldo = person("Cristiano Ronaldo"), person("Ronaldo Nazário")

    assert named_character("Is it Ronaldo?", [cristiano, ronaldo]) is None
    assert named_character("Is it Ronaldo?", [cristiano]) is cristiano
    assert named_character("Is it Cristiano Ronaldo?", [cristiano, ronaldo]) is cristiano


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


def test_everyone_can_be_guessed_by_full_name_and_card_name():
    for start in range(0, len(PEOPLE), 50):
        board = PEOPLE[start : start + 50]
        for card in board:
            assert named_character(f"Is it {card.name}?", board) is card
            assert named_character(f"Is it {card.card_name}?", board) is card


def test_naming_someone_who_is_not_in_this_game_is_a_normal_question():
    game = new_game(turn="ann")

    game.ask("ann", "Is it Oskar?")

    assert game.phase is Phase.ANSWERING


def test_a_shared_last_name_waits_for_an_answer():
    game = Game(
        player_ids=("ann", "ben"),
        turn="ann",
        cards=tuple(FAMOUS),
        secrets={"ann": FAMOUS[0], "ben": FAMOUS[-1]},
        phase=Phase.ASKING,
    )

    game.ask("ann", "Is it Smith?")

    assert (game.phase, game.question) == (Phase.ANSWERING, "Is it Smith?")


def test_both_players_see_the_same_cards():
    game = new_game()

    ann_view, ben_view = game.view_for("ann"), game.view_for("ben")

    assert ann_view["cards"] == ben_view["cards"]
    assert ann_view["cards"][0] == {
        "id": "hiro",
        "name": "Hiro",
        "card_name": "Hiro",
        "category": "arts",
        "country": "Ghana",
        "continent": "Africa",
        "about": "Ghanaian painter",
        "gender": "woman",
        "born": 1950,
        "died": None,
        "fame": 10,
        "image": "/faces/hiro.jpg",
    }
