import { useEffect, useRef, useState, type ReactNode } from "react";

import { matches, searchWords } from "../people";
import { ruledOut } from "../traits";
import type { ClientMessage, GameView, Person } from "../types";
import type { FlippedCards } from "../useFlippedCards";
import { useInView } from "../useInView";
import { useSteadyScroll } from "../useSteadyScroll";
import { Board } from "./Board";
import { CardFace } from "./CardFace";
import { Confetti } from "./Confetti";
import { PersonFacts } from "./PersonFacts";
import { TurnPanel } from "./TurnPanel";
import { TurnReminder } from "./TurnReminder";

interface Props {
  game: GameView;
  opponent: string;
  /** They've left for good, so there are no more moves. */
  opponentLeft: boolean;
  board: FlippedCards;
  error: string | null;
  send: (message: ClientMessage) => void;
}

export function Game({ game, opponent, opponentLeft, board, error, send }: Props) {
  const { cards } = game;
  const { dealt, flipped, toggle, flipDown, undo } = board;
  const [mode, setMode] = useState<"flip" | "look" | "guess">("flip");
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [hideFlipped, setHideFlipped] = useState(false);
  const [search, setSearch] = useState("");
  // The next game starts with every face, and nobody picked.
  const [lastDealt, setLastDealt] = useState(dealt);
  if (lastDealt !== dealt) {
    setLastDealt(dealt);
    setMode("flip");
    setPickedId(null);
    setSearch("");
  }
  const panelRef = useRef<HTMLElement>(null);
  const panelInView = useInView(panelRef);
  const toolsRef = useRef<HTMLDivElement>(null);
  useSteadyScroll(toolsRef);

  // A click on a card flips it, except while you choose your own character,
  // guess theirs, or just want to see who someone is.
  const choosing = game.phase === "choosing" && game.your_character === null && !opponentLeft;
  const canGuess = game.phase === "asking" && game.your_turn && !opponentLeft;
  // Guess mode only makes sense on your own turn. If the turn moves on, leave it.
  if (mode === "guess" && !canGuess) {
    setMode("flip");
  }
  const picking = choosing || mode !== "flip";
  if (pickedId && !picking) {
    setPickedId(null);
  }
  const picked = cards.find((card) => card.id === pickedId);

  // With a keyboard, the bar for a picked face would be behind all the other
  // faces. So go there, and back to the face when the bar closes. Not to a
  // button in it: a player who holds Enter would guess by accident.
  const barRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!pickedId) return;
    const before = document.activeElement;
    barRef.current?.focus({ preventScroll: true });
    return () => {
      if (document.activeElement === document.body && before instanceof HTMLElement) {
        before.focus({ preventScroll: true });
      }
    };
  }, [pickedId]);

  const stillUp = cards.filter((card) => !flipped.has(card.id));
  const lastOne = stillUp.length === 1 ? stillUp[0] : null;
  const shown = (hideFlipped ? stillUp : cards).filter((card) => matches(searchWords(card), search));

  function startGuess() {
    setMode("guess");
    setPickedId(null); // it may be someone the player only looked up
    // On a phone the board may still be further down.
    toolsRef.current?.scrollIntoView({ block: "nearest" });
  }

  function guess(card: Person) {
    send({ type: "guess", character_id: card.id });
    setMode("flip");
  }

  function surprise() {
    setPickedId(cards[Math.floor(Math.random() * cards.length)].id);
  }

  // What this player's latest answer rules out, minus what is down already.
  const lastAnswer = game.history.filter((question) => question.you_asked).at(-1);
  const isOut = lastAnswer ? ruledOut(lastAnswer, stillUp) : [];
  const flipOffer = game.phase !== "over" && (isOut.length > 0 || undo) && (
    <div className="flip-offer">
      {isOut.length > 0 && (
        <button
          type="button"
          className="primary"
          onClick={() => flipDown(isOut.map((card) => card.id))}
        >
          Flip down the {isOut.length === 1 ? "face" : `${isOut.length} faces`} it rules out
        </button>
      )}
      {undo && (
        <button type="button" onClick={undo}>
          Undo flip
        </button>
      )}
    </div>
  );

  let bar: ReactNode = null;
  if (choosing && picked) {
    // Keep the card picked after confirming, until the server says it's chosen.
    bar = (
      <PickedPerson person={picked}>
        <button
          type="button"
          className="primary"
          onClick={() => send({ type: "choose", character_id: picked.id })}
        >
          Hide {picked.card_name}
        </button>
      </PickedPerson>
    );
  } else if (mode === "guess") {
    const cancel = (
      <button type="button" onClick={() => setMode("flip")}>
        Cancel
      </button>
    );
    bar = picked ? (
      <PickedPerson person={picked}>
        <button type="button" className="primary" onClick={() => guess(picked)}>
          Guess {picked.card_name}
        </button>
        {cancel}
      </PickedPerson>
    ) : (
      <>
        <p>Choose who you think {opponent} is hiding. A wrong guess ends your turn.</p>
        {cancel}
      </>
    );
  } else if (picked) {
    bar = (
      <>
        <PickedPerson person={picked}>
          <button type="button" onClick={() => toggle(picked.id)}>
            {flipped.has(picked.id) ? "Put back up" : "Flip down"}
          </button>
          {canGuess && (
            <button type="button" className="primary" onClick={() => guess(picked)}>
              Guess {picked.card_name}
            </button>
          )}
        </PickedPerson>
        <button
          type="button"
          className="close"
          aria-label="Close"
          onClick={() => setPickedId(null)}
        >
          ×
        </button>
      </>
    );
  } else if (!panelInView && !opponentLeft) {
    bar = (
      <TurnReminder
        game={game}
        opponent={opponent}
        send={send}
        flipOffer={flipOffer}
        onSurprise={surprise}
        onStartGuess={startGuess}
      />
    );
  }

  return (
    <div className="game">
      <TurnPanel
        ref={panelRef}
        game={game}
        opponent={opponent}
        opponentLeft={opponentLeft}
        send={send}
        flipOffer={flipOffer}
        onSurprise={surprise}
        onStartGuess={startGuess}
      />

      {error && (
        <p className="error toast" role="alert">
          {error}
        </p>
      )}

      <div ref={toolsRef} className="board-tools">
        {!choosing && (
          <>
            {lastOne && canGuess ? (
              <div className="last-one">
                <p>
                  Only <strong>{lastOne.name}</strong> is left.
                </p>
                <button type="button" className="primary" onClick={() => guess(lastOne)}>
                  Guess {lastOne.card_name}
                </button>
              </div>
            ) : (
              <div className="progress">
                <p>
                  <strong>{stillUp.length}</strong> of {cards.length} faces still up
                </p>
                {/* Full when a single face is left. The line above says it in numbers. */}
                <progress
                  value={cards.length - stillUp.length}
                  max={cards.length - 1}
                  aria-hidden="true"
                />
              </div>
            )}
            <div className="mode" role="group" aria-label="A click on a face">
              <button type="button" aria-pressed={mode === "flip"} onClick={() => setMode("flip")}>
                Flip
              </button>
              <button type="button" aria-pressed={mode === "look"} onClick={() => setMode("look")}>
                Who is it?
              </button>
            </div>
            <label className="tick">
              <input
                type="checkbox"
                checked={hideFlipped}
                onChange={(event) => setHideFlipped(event.target.checked)}
              />
              Hide flipped
            </label>
          </>
        )}
        <input
          type="search"
          value={search}
          placeholder="Find someone"
          aria-label="Find someone on the board"
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      {shown.length === 0 && <p className="muted no-faces">No faces to show here.</p>}
      <Board
        cards={shown}
        flipped={flipped}
        picking={picking}
        picked={pickedId}
        revealed={game.their_character}
        onCardClick={picking ? setPickedId : toggle}
      />

      {bar && (
        <div
          ref={barRef}
          className="action-bar"
          role="group"
          aria-label={picked?.name ?? "Your move"}
          tabIndex={-1}
        >
          {bar}
        </div>
      )}
      {game.you_won && <Confetti />}
    </div>
  );
}

/** Who a picked card is, and what the player can do with it. */
function PickedPerson({ person, children }: { person: Person; children: ReactNode }) {
  return (
    <>
      <div className="picked-person" role="status">
        <CardFace card={person} decorative />
        <PersonFacts person={person} />
      </div>
      <div className="actions">{children}</div>
    </>
  );
}
