// The shapes the FastAPI backend sends and accepts. Keep these in step with
// backend/app/main.py (HTTP + socket messages) and Game.view_for in game.py.

export type Hair = "black" | "brown" | "blond" | "red" | "grey" | "bald";

/** A card of the classic deck: a face drawn from its traits. */
export interface Character {
  id: string;
  name: string;
  hair: Hair;
  glasses: boolean;
  hat: boolean;
  beard: boolean;
}

export interface PhotoCredit {
  author: string;
  license: string;
  /** Public domain photos have no licence page. */
  license_url: string | null;
  source: string;
}

/** A card of the famous deck: a real person with a credited photo. */
export interface FamousPerson {
  id: string;
  name: string;
  /** What the board shows: shorter than the name when that wouldn't fit. */
  card_name: string;
  category: string;
  image: string;
  credit: PhotoCredit;
}

/** One line of the photo credits. */
export interface CreditedPhoto {
  name: string;
  credit: PhotoCredit;
}

/** Any card. Only famous ones have an image, so `"image" in card` tells them apart. */
export type Card = Character | FamousPerson;

export type DeckName = "classic" | "famous";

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
}

export type Phase = "choosing" | "asking" | "answering" | "over";

export interface AnsweredQuestion {
  you_asked: boolean;
  question: string;
  answer: boolean;
  /** It only named someone ("Is it <name>?"), so the server answered it: a right guess wins. */
  guess: boolean;
}

/** One player's view of the game. The other player's character stays null until it's over. */
export interface GameView {
  deck: DeckName;
  /** The 24 cards of this game, the same for both players. */
  cards: Card[];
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
}

export type ServerMessage =
  | { type: "presence"; players: PresencePlayer[] }
  | { type: "chat"; from: string; seat: Seat; text: string }
  | ({ type: "game" } & GameView)
  | { type: "error"; message: string };

export type ClientMessage =
  | { type: "chat"; text: string }
  | { type: "choose"; character_id: string }
  | { type: "ask"; text: string }
  | { type: "answer"; answer: boolean }
  | { type: "guess"; character_id: string }
  | { type: "rematch" };
