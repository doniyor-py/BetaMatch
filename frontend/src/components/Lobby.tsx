import { useState, type FormEvent, type KeyboardEvent } from "react";

import { ApiError, createRoom, joinRoom } from "../api";
import type { DeckName, Ticket } from "../types";
import { PhotoCredits } from "./PhotoCredits";

// Same limits as the backend (MAX_NAME_LENGTH in main.py, CODE_LENGTH in rooms.py).
const MAX_NAME_LENGTH = 20;
const CODE_LENGTH = 6;
const DECKS: { id: DeckName; label: string; hint: string }[] = [
  { id: "classic", label: "Classic", hint: "Drawn faces" },
  { id: "famous", label: "Famous people", hint: "Real photos" },
];

interface Props {
  /** Room code from an invite link, or "" if the player came without one. */
  invitedTo: string;
  /** Why the player is back here, e.g. their room closed. */
  notice: string | null;
  onEnter: (ticket: Ticket) => void;
}

export function Lobby({ invitedTo, notice, onEnter }: Props) {
  const [name, setName] = useState("");
  const [code, setCode] = useState(invitedTo);
  const [invited, setInvited] = useState(invitedTo !== "");
  const [deck, setDeck] = useState<DeckName>("classic");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enterWith(request: (name: string) => Promise<Ticket>) {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Enter your name first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onEnter(await request(trimmed));
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Something went wrong.");
      setBusy(false);
    }
  }

  function create() {
    void enterWith((trimmed) => createRoom(trimmed, deck));
  }

  function join() {
    if (code.trim().length !== CODE_LENGTH) {
      setError(`Room codes have ${CODE_LENGTH} characters.`);
      return;
    }
    void enterWith((trimmed) => joinRoom(code, trimmed));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (invited) {
      join();
    } else {
      create();
    }
  }

  function joinOnEnter(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault(); // otherwise the form would create a room
      join();
    }
  }

  return (
    <main className="lobby">
      <header>
        <h1 className="brand">BetaMatch</h1>
        <p className="tagline">Guess your friend's secret character before they guess yours.</p>
      </header>

      {notice && <p className="notice">{notice}</p>}

      <form className="card lobby-card" onSubmit={submit}>
        <label className="field">
          <span>Your name</span>
          <input
            type="text"
            value={name}
            maxLength={MAX_NAME_LENGTH}
            autoFocus
            autoComplete="nickname"
            onChange={(event) => setName(event.target.value)}
          />
        </label>

        {invited ? (
          <>
            <p>
              You're invited to room <strong className="code">{invitedTo}</strong>.
            </p>
            <button type="submit" className="primary" disabled={busy}>
              Join the game
            </button>
            <button
              type="button"
              className="link"
              disabled={busy}
              onClick={() => setInvited(false)}
            >
              Start my own room instead
            </button>
          </>
        ) : (
          <>
            <fieldset className="deck-choice">
              <legend>Deck</legend>
              {DECKS.map(({ id, label, hint }) => (
                <label key={id} className="deck-option">
                  <input
                    type="radio"
                    name="deck"
                    value={id}
                    checked={deck === id}
                    onChange={() => setDeck(id)}
                  />
                  <span>
                    <strong>{label}</strong>
                    <small>{hint}</small>
                  </span>
                </label>
              ))}
            </fieldset>
            <button type="submit" className="primary" disabled={busy}>
              Create a room
            </button>
            <div className="divider">or join a friend</div>
            <div className="join-row">
              <input
                type="text"
                value={code}
                maxLength={CODE_LENGTH}
                placeholder="Room code"
                aria-label="Room code"
                onChange={(event) => setCode(event.target.value.toUpperCase())}
                onKeyDown={joinOnEnter}
              />
              <button type="button" disabled={busy} onClick={join}>
                Join
              </button>
            </div>
          </>
        )}

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>

      <ol className="how-to">
        <li>Create a room and send the link to a friend.</li>
        <li>Take turns asking yes/no questions about each other's secret character.</li>
        <li>Flip down the faces each answer rules out.</li>
        <li>Think you know? Make a guess, but a wrong guess ends your turn.</li>
      </ol>

      <PhotoCredits />
    </main>
  );
}
