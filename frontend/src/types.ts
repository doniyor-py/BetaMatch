// The shapes the FastAPI backend sends and accepts. Keep these in step with
// backend/app/main.py (HTTP + socket messages) and Game.view_for in game.py.

export type Hair = "black" | "brown" | "blond" | "red" | "grey" | "bald";

export interface Character {
  id: string;
  name: string;
  hair: Hair;
  glasses: boolean;
  hat: boolean;
  beard: boolean;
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
}

export type Phase = "choosing" | "asking" | "answering" | "over";

export interface AnsweredQuestion {
  you_asked: boolean;
  question: string;
  answer: boolean;
  /** It named a character ("Is it Oskar?"), so the server answered it: a right guess wins. */
  guess: boolean;
}

/** One player's view of the game. The other player's character stays null until it's over. */
export interface GameView {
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
