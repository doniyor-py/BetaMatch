import { useMemo, useState } from "react";

import type { Character, ClientMessage, GameView } from "../types";
import { useFlippedCards } from "../useFlippedCards";
import { Board } from "./Board";
import { TurnPanel } from "./TurnPanel";

interface Props {
  code: string;
  game: GameView;
  characters: Character[];
  opponent: string;
  error: string | null;
  send: (message: ClientMessage) => void;
}

export function Game({ code, game, characters, opponent, error, send }: Props) {
  const { flipped, toggle } = useFlippedCards(code, game.phase);
  const byId = useMemo(() => new Map(characters.map((c) => [c.id, c])), [characters]);
  const [guessing, setGuessing] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);

  // Guess mode only makes sense on your own turn. If the turn moves on, leave it.
  const canGuess = game.phase === "asking" && game.your_turn;
  if (guessing && !canGuess) {
    setGuessing(false);
    setPicked(null);
  }

  function stopGuessing() {
    setGuessing(false);
    setPicked(null);
  }

  function confirmGuess() {
    if (picked) {
      send({ type: "guess", character_id: picked });
    }
    stopGuessing();
  }

  const pickedName = picked ? byId.get(picked)?.name : null;

  return (
    <div className="game">
      <TurnPanel
        game={game}
        opponent={opponent}
        characters={byId}
        send={send}
        onStartGuess={() => setGuessing(true)}
      />

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {guessing && (
        <div className="guess-bar" role="status">
          {pickedName ? (
            <>
              <span>
                Guess <strong>{pickedName}</strong>? A wrong guess loses the game.
              </span>
              <button type="button" className="primary" onClick={confirmGuess}>
                Guess {pickedName}
              </button>
            </>
          ) : (
            <span>Click the character you think {opponent} is hiding.</span>
          )}
          <button type="button" onClick={stopGuessing}>
            Cancel
          </button>
        </div>
      )}

      <Board
        characters={characters}
        flipped={flipped}
        guessing={guessing}
        picked={picked}
        revealed={game.their_character}
        onCardClick={guessing ? setPicked : toggle}
      />
    </div>
  );
}
