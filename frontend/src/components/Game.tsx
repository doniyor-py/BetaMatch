import type { Character, GameView } from "../types";
import { useFlippedCards } from "../useFlippedCards";
import { Board } from "./Board";

interface Props {
  code: string;
  game: GameView;
  characters: Character[];
}

export function Game({ code, game, characters }: Props) {
  const { flipped, toggle } = useFlippedCards(code, game.phase);

  return (
    <div className="game">
      <Board
        characters={characters}
        flipped={flipped}
        guessing={false}
        picked={null}
        revealed={game.their_character}
        onCardClick={toggle}
      />
    </div>
  );
}
