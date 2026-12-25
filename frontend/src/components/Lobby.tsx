import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import { ApiError, createRoom, getRoom, joinRoom } from "../api";
import { chosenPeople, loadChoice, MIN_PEOPLE, saveChoice } from "../choice";
import { byGroup } from "../people";
import { loadLastSeat } from "../ticket";
import type { Person, RoomInfo, Ticket } from "../types";
import { usePeople } from "../usePeople";
import { CardFace } from "./CardFace";
import { LastRoom } from "./LastRoom";
import { PeopleChoice } from "./PeopleChoice";
import { PhotoCredits } from "./PhotoCredits";

// Same limits as the backend (MAX_NAME_LENGTH in main.py, CODE_LENGTH in rooms.py).
const MAX_NAME_LENGTH = 20;
const CODE_LENGTH = 6;
const NAME_KEY = "betamatch.name";

function loadName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

function saveName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // Storage is blocked: they'll have to type it again next time.
  }
}

/** Not maxLength: that would cut the end off a code pasted with a space in front. */
function tidyCode(text: string): string {
  return text.replace(/\s/g, "").toUpperCase().slice(0, CODE_LENGTH);
}

interface Props {
  /** Room code from an invite link, or "" if the player came without one. */
  invitedTo: string;
  /** Why the player is back here, e.g. their room closed. */
  notice: string | null;
  onEnter: (ticket: Ticket) => void;
}

export function Lobby({ invitedTo, notice, onEnter }: Props) {
  const [savedName] = useState(loadName);
  const [name, setName] = useState(savedName);
  const [code, setCode] = useState(invitedTo);
  const [invited, setInvited] = useState(invitedTo !== "");
  const [invitation, setInvitation] = useState<RoomInfo | null>(null);
  const [deadLink, setDeadLink] = useState<string | null>(null);
  const { people, failed, retry } = usePeople(!invited);
  const [choice, setChoice] = useState(loadChoice);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);

  // Find out who sent the link, and whether it still works.
  useEffect(() => {
    if (!invitedTo) return;
    function giveUp(problem: string | null) {
      setDeadLink(
        problem && `${problem} Ask your friend for a new link, or start a room yourself.`,
      );
      setInvited(false);
      setCode("");
    }
    getRoom(invitedTo).then(
      (room) => {
        if (!room.is_full) {
          setInvitation(room);
        } else if (loadLastSeat()?.code === invitedTo) {
          giveUp(null); // they're one of the two: <LastRoom> lets them back in
        } else {
          giveUp(`Room ${invitedTo} already has two players.`);
        }
      },
      (failure: unknown) => {
        // Any other problem, like a bad connection, may be over when they click "Join".
        if (failure instanceof ApiError && failure.status === 404) {
          giveUp(`There's no room ${invitedTo} (anymore).`);
        }
      },
    );
  }, [invitedTo]);

  // Easily done: a host taps the link they've just sent to a friend.
  const isOwnRoom = invitation !== null && loadLastSeat()?.code === invitation.code;

  // On a phone the button can be at the very bottom, and the message under it.
  useEffect(() => errorRef.current?.scrollIntoView({ block: "nearest" }), [error]);

  // Without the list of people the server simply plays with everyone.
  const chosen = people && chosenPeople(people, choice);
  const canCreate = failed || (chosen !== null && chosen.length >= MIN_PEOPLE);

  async function enterWith(request: (name: string) => Promise<Ticket>) {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Enter your name first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const ticket = await request(trimmed);
      saveName(trimmed);
      onEnter(ticket);
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Something went wrong.");
      setBusy(false);
    }
  }

  function create() {
    saveChoice(choice);
    const isEveryone = !chosen || chosen.length === people?.length;
    void enterWith((trimmed) =>
      createRoom(trimmed, {
        cards: choice.cards,
        people: isEveryone ? undefined : chosen.map((person) => person.id),
      }),
    );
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
    } else if (canCreate) {
      create();
    }
  }

  function joinOnEnter(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault(); // otherwise the form would create a room
      if (!busy) join();
    }
  }

  return (
    <main className="lobby">
      <header>
        <h1 className="brand">BetaMatch</h1>
        <p className="tagline">Guess who your friend is hiding before they guess yours.</p>
        <HandOfCards people={chosen ?? []} />
      </header>

      <div className="start">
        {(deadLink ?? notice) && (
          <p className="notice" role="status">
            {deadLink ?? notice}
          </p>
        )}
        <LastRoom invitedTo={invitedTo} onEnter={onEnter} />

        <form className="card lobby-card" onSubmit={submit}>
          <label className="field">
            <span>Your name</span>
            <input
              type="text"
              value={name}
              maxLength={MAX_NAME_LENGTH}
              autoFocus={!savedName}
              autoComplete="nickname"
              onChange={(event) => setName(event.target.value)}
            />
          </label>

          {invited ? (
            <>
              <p>
                {isOwnRoom ? (
                  "This link is for your friend. To try both sides yourself, join as a second player."
                ) : invitation ? (
                  <>
                    <strong>{invitation.players[0]}</strong> invited you to a game with{" "}
                    {invitation.cards} famous faces.
                  </>
                ) : (
                  <>
                    You're invited to room <strong className="code">{invitedTo}</strong>.
                  </>
                )}
              </p>
              <button type="submit" className={isOwnRoom ? undefined : "primary"} disabled={busy}>
                {isOwnRoom ? "Join as a second player" : "Join the game"}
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
              {people ? (
                <PeopleChoice people={people} choice={choice} onChange={setChoice} />
              ) : failed ? (
                <p className="notice">
                  The list of people didn't load, so you'd play with everyone.{" "}
                  <button type="button" className="link" onClick={retry}>
                    Try again
                  </button>
                </p>
              ) : (
                <p className="muted people-loading">Loading the people…</p>
              )}
              <button type="submit" className="primary" disabled={busy || !canCreate}>
                Create a room
              </button>
              <div className="divider">or join a friend</div>
              <div className="join-row">
                <input
                  type="text"
                  value={code}
                  placeholder="Room code"
                  aria-label="Room code"
                  autoCapitalize="characters"
                  autoComplete="off"
                  onChange={(event) => setCode(tidyCode(event.target.value))}
                  onKeyDown={joinOnEnter}
                />
                <button type="button" disabled={busy} onClick={join}>
                  Join
                </button>
              </div>
            </>
          )}

          {error && (
            <p ref={errorRef} className="error" role="alert">
              {error}
            </p>
          )}
        </form>
      </div>

      <ol className="how-to">
        {!invited && <li>Create a room and send the link to a friend.</li>}
        <li>Each of you secretly picks someone from the same board.</li>
        <li>Take turns asking yes/no questions, and flip down the faces each answer rules out.</li>
        <li>Think you know? Make a guess, but a wrong guess ends your turn.</li>
      </ol>

      <PhotoCredits />
    </main>
  );
}

// With the hidden card in the middle, that makes seven: styles.css fans out that many.
const FACES_IN_HAND = 6;
const BEST_PER_GROUP = 10;

/**
 * Some of the best-known people in the game, from each of the groups in turn,
 * around a card that nobody knows yet. Just for show.
 */
function HandOfCards({ people }: { people: Person[] }) {
  const [random] = useState(Math.random); // others on every visit, but not on every click
  const groups = byGroup(people).map(([, members]) =>
    [...members].sort((a, b) => b.fame - a.fame).slice(0, BEST_PER_GROUP),
  );
  const hand = new Set<Person>();
  for (let i = 0; i < FACES_IN_HAND && groups.length > 0; i++) {
    const best = groups[i % groups.length];
    const round = Math.floor(i / groups.length);
    hand.add(best[(Math.floor(random * best.length) + round) % best.length]);
  }
  const cards = [...hand].map((person) => <CardFace key={person.id} card={person} decorative />);
  // Blank ones until the people have loaded, and for a friend with an invitation.
  while (cards.length < FACES_IN_HAND) {
    cards.push(<span key={cards.length} className="avatar" />);
  }
  return (
    <div className="hand" aria-hidden="true">
      {cards.slice(0, FACES_IN_HAND / 2)}
      <span className="avatar hidden-card">?</span>
      {cards.slice(FACES_IN_HAND / 2)}
    </div>
  );
}
