import type { AnsweredQuestion, GameView, PresencePlayer, Seat, ServerMessage } from "./types";

/**
 * One line of the conversation: a chat message, an answered question, or a
 * marker for where a game starts or ends. `id` counts up from 1, so React can
 * key lines even after old ones are dropped.
 */
export type ThreadItem =
  | { id: number; kind: "chat"; from: string; seat: Seat; text: string }
  | ({ id: number; kind: "question" } & AnsweredQuestion)
  | { id: number; kind: "new_game" }
  | { id: number; kind: "result"; you_won: boolean };

// A ThreadItem before it gets its id. The conditional type applies Omit to
// each kind separately; Omit on the whole union would merge them into one shape.
type WithoutId<T> = T extends unknown ? Omit<T, "id"> : never;
type NewItem = WithoutId<ThreadItem>;

export interface RoomState {
  players: PresencePlayer[];
  game: GameView | null;
  thread: ThreadItem[];
  /** How many of the current game's answered questions are already in the thread. */
  questionsShown: number;
  error: string | null;
}

export const initialRoomState: RoomState = {
  players: [],
  game: null,
  thread: [],
  questionsShown: 0,
  error: null,
};

/** Older lines are dropped so a long session doesn't grow forever. */
export const MAX_THREAD_ITEMS = 200;

export type RoomAction = ServerMessage | { type: "dismiss_error" };

function append(thread: ThreadItem[], items: NewItem[]): ThreadItem[] {
  if (items.length === 0) return thread;
  let id = thread.at(-1)?.id ?? 0;
  const added = items.map((item) => ({ ...item, id: ++id }) as ThreadItem);
  return [...thread, ...added].slice(-MAX_THREAD_ITEMS);
}

/**
 * The server is the source of truth: every message is a full snapshot or a
 * new chat line, so this only has to store what arrives. No game rules here.
 * Questions arrive inside game snapshots, so each snapshot adds the ones the
 * thread doesn't have yet, in between the chat lines that came before them.
 */
export function roomReducer(state: RoomState, action: RoomAction): RoomState {
  switch (action.type) {
    case "presence":
      return { ...state, players: action.players };
    case "chat":
      return {
        ...state,
        thread: append(state.thread, [
          { kind: "chat", from: action.from, seat: action.seat, text: action.text },
        ]),
      };
    case "game": {
      const previous = state.game;
      const items: NewItem[] = [];
      let shown = state.questionsShown;
      // A rematch: the old game's lines stay, under a divider.
      if (previous?.phase === "over" && action.phase !== "over") {
        items.push({ kind: "new_game" });
        shown = 0;
      }
      for (const question of action.history.slice(shown)) {
        items.push({ kind: "question", ...question });
      }
      if (action.phase === "over" && previous?.phase !== "over") {
        items.push({ kind: "result", you_won: action.you_won === true });
      }
      return {
        ...state,
        game: action,
        thread: append(state.thread, items),
        questionsShown: action.history.length,
        // A new snapshot means a move went through, so an old error is stale.
        error: null,
      };
    }
    case "error":
      return { ...state, error: action.message };
    case "dismiss_error":
      return { ...state, error: null };
    default:
      // A message type this version doesn't know yet: ignore it.
      return state;
  }
}
