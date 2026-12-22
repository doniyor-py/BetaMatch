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
    score: { you: 0, them: 0 },
    ...changes,
  };
}

/** Stands in for the browser's WebSocket so tests control when it opens, talks and drops. */
export class FakeSocket {
  static readonly OPEN = 1;
  static readonly CLOSED = 3;
  static instances: FakeSocket[] = [];

  readyState = 0;
  sent: unknown[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;

  constructor(public url: string) {
    FakeSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(JSON.parse(data));
  }

  close() {
    this.readyState = FakeSocket.CLOSED;
  }

  // Helpers that play the server's part.
  serverAccepts() {
    this.readyState = FakeSocket.OPEN;
    this.onopen?.();
  }

  serverSends(message: object) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }

  serverCloses(code: number) {
    this.readyState = FakeSocket.CLOSED;
    this.onclose?.({ code });
  }
}
