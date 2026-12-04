import { useState, type FormEvent } from "react";

import type { Character, ClientMessage, GameView } from "../types";
import { Avatar } from "./Avatar";

const MAX_QUESTION_LENGTH = 200; // same as MAX_QUESTION_LENGTH in main.py

interface Props {
  game: GameView;
  opponent: string;
  characters: ReadonlyMap<string, Character>;
  send: (message: ClientMessage) => void;
  /** Switch the board to guess mode, where a click picks a card. */
  onStartGuess: () => void;
}

/** What this player can do right now. Every move goes to the server, which decides what happens. */
export function TurnPanel(props: Props) {
  const mine = props.game.your_character && props.characters.get(props.game.your_character);

  return (
    <section className="card turn" aria-live="polite">
      {mine && (
        <div className="secret">
          <Avatar character={mine} />
          <div>
            <span className="label">You're hiding</span>
            <strong>{mine.name}</strong>
          </div>
        </div>
      )}
      <div className="turn-body">
        <TurnBody {...props} />
      </div>
    </section>
  );
}

function TurnBody({ game, opponent, characters, send, onStartGuess }: Props) {
  if (game.phase === "choosing") {
    if (!game.your_character) {
      return (
        <>
          <h2>Pick your character</h2>
          <p className="muted">
            Click a face on the board to hide it. {opponent}{" "}
            {game.they_chose ? "has already picked theirs." : "is picking theirs too."}
          </p>
        </>
      );
    }
    return (
      <>
        <h2>Waiting for {opponent} to pick…</h2>
        <p className="muted">Questions start as soon as they've chosen.</p>
      </>
    );
  }

  if (game.phase === "over") {
    const theirs = game.their_character && characters.get(game.their_character);
    return (
      <>
        <h2>{game.you_won ? "You won!" : `${opponent} won.`}</h2>
        {theirs && (
          <p>
            {opponent} was hiding <strong>{theirs.name}</strong>.
          </p>
        )}
        <div>
          <button type="button" className="primary" onClick={() => send({ type: "rematch" })}>
            Play again
          </button>
        </div>
      </>
    );
  }

  if (game.phase === "answering") {
    // While answering, your_turn is still true for the player who asked.
    if (game.your_turn) {
      return (
        <>
          <h2>Waiting for {opponent} to answer…</h2>
          <p className="question">“{game.question}”</p>
        </>
      );
    }
    return (
      <>
        <h2>{opponent} asks:</h2>
        <p className="question">“{game.question}”</p>
        <div className="answer-buttons">
          <button type="button" className="yes" onClick={() => send({ type: "answer", answer: true })}>
            Yes
          </button>
          <button type="button" className="no" onClick={() => send({ type: "answer", answer: false })}>
            No
          </button>
        </div>
      </>
    );
  }

  if (!game.your_turn) {
    return (
      <>
        <h2>{opponent}'s turn</h2>
        <p className="muted">They're thinking of a question…</p>
      </>
    );
  }

  return <AskForm send={send} onStartGuess={onStartGuess} />;
}

function AskForm({ send, onStartGuess }: Pick<Props, "send" | "onStartGuess">) {
  const [question, setQuestion] = useState("");

  function ask(event: FormEvent) {
    event.preventDefault();
    const text = question.trim();
    if (text) {
      send({ type: "ask", text });
      setQuestion("");
    }
  }

  return (
    <>
      <h2>Your turn</h2>
      <form className="ask-row" onSubmit={ask}>
        <input
          type="text"
          value={question}
          maxLength={MAX_QUESTION_LENGTH}
          placeholder="Ask a yes/no question, e.g. Does your character wear glasses?"
          aria-label="Your question"
          autoFocus
          onChange={(event) => setQuestion(event.target.value)}
        />
        <button type="submit" className="primary" disabled={!question.trim()}>
          Ask
        </button>
      </form>
      <p className="muted">
        Think you know? Ask “Is it Oskar?”, or{" "}
        <button type="button" className="link" onClick={onStartGuess}>
          Make a guess
        </button>{" "}
        on the board. Right wins; wrong ends your turn.
      </p>
    </>
  );
}
