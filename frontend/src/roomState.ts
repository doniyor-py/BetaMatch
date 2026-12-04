import type { GameView, PresencePlayer, ServerMessage } from "./types";

export interface ChatLine {
  /** Counts up from 1, so React can key lines even after old ones are dropped. */
  id: number;
  from: string;
  text: string;
}

export interface RoomState {
  players: PresencePlayer[];
  game: GameView | null;
  chat: ChatLine[];
  error: string | null;
}

export const initialRoomState: RoomState = { players: [], game: null, chat: [], error: null };

/** Older chat lines are dropped so a long session doesn't grow forever. */
export const MAX_CHAT_LINES = 100;

export type RoomAction = ServerMessage | { type: "dismiss_error" };

/**
 * The server is the source of truth: every message is a full snapshot or a
 * new chat line, so this only has to store what arrives. No game rules here.
 */
export function roomReducer(state: RoomState, action: RoomAction): RoomState {
  switch (action.type) {
    case "presence":
      return { ...state, players: action.players };
    case "chat": {
      const line = { id: (state.chat.at(-1)?.id ?? 0) + 1, from: action.from, text: action.text };
      return { ...state, chat: [...state.chat, line].slice(-MAX_CHAT_LINES) };
    }
    case "game":
      // A new snapshot means a move went through, so an old error is stale.
      return { ...state, game: action, error: null };
    case "error":
      return { ...state, error: action.message };
    case "dismiss_error":
      return { ...state, error: null };
    default:
      // A message type this version doesn't know yet: ignore it.
      return state;
  }
}
