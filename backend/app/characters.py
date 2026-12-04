"""The BetaMatch character deck: 24 original characters.

Plain data. The frontend draws each face from these traits, and no two
characters share the same combination, so careful questions can always
narrow the board down to one. To use your own deck, edit this list; ids
just need to be unique.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class Character:
    id: str
    name: str
    hair: str  # black, brown, blond, red, grey or bald
    glasses: bool
    hat: bool
    beard: bool


CHARACTERS: tuple[Character, ...] = (
    Character("amara", "Amara", "black", glasses=False, hat=True, beard=False),
    Character("bilal", "Bilal", "black", glasses=False, hat=False, beard=True),
    Character("chen", "Chen", "black", glasses=True, hat=False, beard=False),
    Character("dilnoza", "Dilnoza", "brown", glasses=False, hat=False, beard=False),
    Character("elif", "Elif", "red", glasses=True, hat=False, beard=False),
    Character("farhan", "Farhan", "brown", glasses=False, hat=True, beard=True),
    Character("greta", "Greta", "blond", glasses=False, hat=False, beard=False),
    Character("hiro", "Hiro", "black", glasses=True, hat=True, beard=False),
    Character("ines", "Ines", "brown", glasses=True, hat=True, beard=False),
    Character("jamal", "Jamal", "bald", glasses=False, hat=False, beard=True),
    Character("kofi", "Kofi", "bald", glasses=True, hat=False, beard=False),
    Character("lena", "Lena", "blond", glasses=True, hat=False, beard=False),
    Character("mateo", "Mateo", "brown", glasses=False, hat=False, beard=True),
    Character("nadia", "Nadia", "black", glasses=False, hat=False, beard=False),
    Character("oskar", "Oskar", "blond", glasses=False, hat=True, beard=True),
    Character("priya", "Priya", "brown", glasses=True, hat=False, beard=False),
    Character("quinn", "Quinn", "red", glasses=False, hat=True, beard=False),
    Character("rustam", "Rustam", "grey", glasses=False, hat=False, beard=True),
    Character("sofia", "Sofia", "grey", glasses=True, hat=False, beard=False),
    Character("tariq", "Tariq", "grey", glasses=True, hat=True, beard=True),
    Character("uma", "Uma", "red", glasses=False, hat=False, beard=False),
    Character("viktor", "Viktor", "bald", glasses=False, hat=True, beard=False),
    Character("yara", "Yara", "brown", glasses=False, hat=True, beard=False),
    Character("zuri", "Zuri", "blond", glasses=False, hat=True, beard=False),
)

CHARACTERS_BY_ID: dict[str, Character] = {c.id: c for c in CHARACTERS}
