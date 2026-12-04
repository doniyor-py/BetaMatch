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

function statusFor(game: GameView | null, opponent: string): string | null {
  if (!game) return null;
  switch (game.phase) {
    case "choosing":
      return game.your_character ? null : "Pick your character";
    case "asking":
      return game.your_turn ? "Your turn" : null;
    case "answering":
      // The player who asked waits; the other one has a question to answer.
      return game.your_turn ? null : `${opponent} asked you`;
    case "over":
      return game.you_won ? "You won!" : `${opponent} won`;
  }
}
