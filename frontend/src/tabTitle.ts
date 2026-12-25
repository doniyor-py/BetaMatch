import { toMove } from "./turns";
import type { GameView } from "./types";

const APP_NAME = "BetaMatch";

/**
 * The browser tab's title. Players often switch to another tab while they
 * wait, so the title says when the game needs them.
 */
export function tabTitle(game: GameView | null, opponent: string | undefined): string {
  const status = statusFor(game, opponent ?? "Your friend");
  return status ? `${status} · ${APP_NAME}` : APP_NAME;
}

/** What the game needs from this player, or null while there's nothing to do. */
export function statusFor(game: GameView | null, opponent: string): string | null {
  if (!game) return null;
  if (game.phase === "over") return game.you_won ? "You won!" : `${opponent} won`;
  if (!toMove(game).you) return null;
  switch (game.phase) {
    case "choosing":
      return "Pick your character";
    case "asking":
      return "Your turn";
    case "answering":
      return `${opponent} asked you`;
  }
}
