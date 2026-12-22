import type { GameView } from "./types";

/** Whose move it is. While the players choose their characters, it can be both. */
export function toMove(game: GameView): { you: boolean; them: boolean } {
  switch (game.phase) {
    case "choosing":
      return { you: game.your_character === null, them: !game.they_chose };
    case "asking":
      return { you: game.your_turn, them: !game.your_turn };
    case "answering":
      // It's still the turn of the player who asked, but the other one has to answer.
      return { you: !game.your_turn, them: game.your_turn };
    case "over":
      return { you: false, them: false };
  }
}
