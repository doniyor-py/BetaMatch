import type { GameView, Person } from "./types";

/** A made-up person, so tests don't depend on who is in the deck. */
export function person(name: string, facts: Partial<Person> = {}): Person {
  const id = name.toLowerCase().replaceAll(" ", "-");
  return {
    id,
    name,
    card_name: name,
    category: "arts",
    country: "Ghana",
    continent: "Africa",
    about: "Ghanaian painter",
    gender: "woman",
    born: 1950,
    died: null,
    fame: 10,
    image: `/faces/${id}.jpg`,
    ...facts,
  };
}

export const HIRO = person("Hiro", { gender: "man", country: "Japan", continent: "Asia" });
export const LENA = person("Lena");

/** The view of a player hiding Hiro, whose turn it is, with whatever a test changes. */
export function view(changes: Partial<GameView> = {}): GameView {
  return {
    cards: [HIRO, LENA],
    phase: "asking",
    your_turn: true,
    your_character: "hiro",
    they_chose: true,
    question: null,
    history: [],
    their_character: null,
    you_won: null,
    ...changes,
  };
}
