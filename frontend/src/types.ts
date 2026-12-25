// The shapes the FastAPI backend sends and accepts. Keep these in step with
// backend/app/people.py, main.py (HTTP + socket messages) and view_for in game.py and rooms.py.

export type Category = "sport" | "music" | "screen" | "science" | "arts" | "history";

/** One card: a famous person. */
export interface Person {
  id: string;
  name: string;
  /** What the board shows: shorter than the name when that wouldn't fit. */
  card_name: string;
  category: Category;
  country: string;
  continent: string;
  /** Who this is, in a few words. */
  about: string;
  gender: "woman" | "man" | null;
  /** Years; BC is negative. */
  born: number | null;
  /** null while they're alive. */
  died: number | null;
  /** How many Wikipedias have an article about them. */
  fame: number;
  image: string;
}

/** One line of the photo credits. */
export interface PhotoCredit {
  /** Who is in the photo. */
  name: string;
  author: string;
  license: string;
  /** Public domain photos have no licence page. */
  license_url: string | null;
  source: string;
}

/** What anyone with the code may know about a room. */
export interface RoomInfo {
  code: string;
  players: string[];
  is_full: boolean;
  /** How many faces are on the board. */
  cards: number;
}

/** 0 for the host, 1 for the player who joined: presence lists players in join order. */
export type Seat = 0 | 1;

/** What this browser tab needs to (re)connect as its player. */
export interface Ticket {
  code: string;
  playerId: string;
  seat: Seat;
}

export interface PresencePlayer {
  name: string;
  online: boolean;
  /** They pressed "Leave". Without that, someone who is offline may be back. */
  left: boolean;
}

export type Phase = "choosing" | "asking" | "answering" | "over";

export interface AnsweredQuestion {
  you_asked: boolean;
  question: string;
  /** null: the other player wasn't sure. */
  answer: boolean | null;
  /** The id of the character it named ("Is it <name>?"). The server answers those: a right guess wins. */
  guess: string | null;
}

/** One player's view of the game. The other player's character stays null until it's over. */
export interface GameView {
  /** The cards of this game, the same for both players. */
  cards: Person[];
  phase: Phase;
  your_turn: boolean;
  /** null until this player has chosen. */
  your_character: string | null;
  /** Whether the other player has chosen their character (not which one). */
  they_chose: boolean;
  question: string | null;
  history: AnsweredQuestion[];
  their_character: string | null;
  you_won: boolean | null;
  /** Games won in this room, this one included. */
  score: { you: number; them: number };
}

export type ServerMessage =
  | { type: "presence"; players: PresencePlayer[] }
  | { type: "chat"; from: string; seat: Seat; text: string }
  | ({ type: "game" } & GameView)
  | { type: "error"; message: string }
  | { type: "pong" };

export type ClientMessage =
  | { type: "chat"; text: string }
  | { type: "choose"; character_id: string }
  | { type: "ask"; text: string }
  | { type: "answer"; answer: boolean | null }
  | { type: "guess"; character_id: string }
  | { type: "rematch" }
  | { type: "ping" }
  | { type: "leave" };
