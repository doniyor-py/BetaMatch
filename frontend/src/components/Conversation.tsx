import { useEffect, useRef, useState, type FormEvent } from "react";

import { ASK_BUTTON_ID, QUESTION_BOX_ID } from "../questionBox";
import type { ThreadItem } from "../roomState";
import { stillPossible, suggestQuestions, type Trait } from "../traits";
import type { ClientMessage, GameView, Seat } from "../types";
import { useInView } from "../useInView";
import { AnswerPill } from "./TurnPanel";

// Same limits as MAX_QUESTION_LENGTH and MAX_CHAT_LENGTH in main.py.
const MAX_MESSAGE_LENGTH = 200;

/** Returns false when the message couldn't be sent. */
type Send = (message: ClientMessage) => boolean;

interface Props {
  thread: ThreadItem[];
  game: GameView | null;
  /** The faces this player has flipped down: questions about those aren't worth asking. */
  flipped: ReadonlySet<string>;
  myName: string;
  mySeat: Seat;
  /** undefined until a friend has joined. */
  opponent: string | undefined;
  /** They've left for good, so there's nobody to write to. */
  opponentLeft: boolean;
  send: Send;
}

interface Speaker {
  name: string;
  seat: Seat;
}

/** A player's name in their own color, so names stand out from what they wrote. */
function Who({ speaker }: { speaker: Speaker }) {
  return <span className={`who seat-${speaker.seat}`}>{speaker.name}</span>;
}

/** Questions, answers and chat in one thread, with one box to write in. */
export function Conversation({
  thread,
  game,
  flipped,
  myName,
  mySeat,
  opponent,
  opponentLeft,
  send,
}: Props) {
  const me: Speaker = { name: myName, seat: mySeat };
  const them: Speaker = { name: opponent ?? "your friend", seat: mySeat === 0 ? 1 : 0 };
  const listRef = useRef<HTMLOListElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const inView = useInView(sectionRef);
  // On a phone the board pushes the conversation off the screen, so a chat
  // message that comes in then shows up on top until the player has seen it.
  const newest = thread.at(-1);
  const [lastSeen, setLastSeen] = useState(0);
  if (inView && newest && newest.id !== lastSeen) {
    setLastSeen(newest.id);
  }
  const unread =
    !inView && newest?.kind === "chat" && newest.seat !== mySeat && newest.id > lastSeen
      ? newest
      : null;
  const pending = game?.phase === "answering" ? game : null;
  const canAsk = game?.phase === "asking" && game.your_turn;
  const ideas = canAsk
    ? suggestQuestions(
        stillPossible(game.cards, game.history).filter((card) => !flipped.has(card.id)),
        game.history,
      )
    : [];

  // Keep the newest line in view.
  useEffect(() => {
    const list = listRef.current;
    if (list) {
      list.scrollTop = list.scrollHeight;
    }
  }, [thread, pending?.question]);

  return (
    <section ref={sectionRef} className="card conversation">
      <h3>Conversation</h3>
      <ol ref={listRef} className="thread" aria-live="polite">
        {thread.length === 0 && !pending && (
          <li className="muted">Questions, answers and chat all show up here. Say hi!</li>
        )}
        {thread.map((item) => (
          <Line key={item.id} item={item} me={me} them={them} />
        ))}
        {pending && (
          <li className={pending.your_turn ? "bubble qa mine" : "bubble qa"}>
            <span>
              <Who speaker={pending.your_turn ? me : them} /> {pending.question}
            </span>
            <span className="pill">
              {pending.your_turn ? "Waiting…" : "Your answer?"}
            </span>
          </li>
        )}
      </ol>
      {unread && (
        <button
          type="button"
          className="toast unread"
          onClick={() => sectionRef.current?.scrollIntoView({ block: "center" })}
        >
          {unread.from}: {unread.text}
        </button>
      )}
      {!opponentLeft && (
        <Composer canAsk={canAsk} ideas={ideas} opponent={them.name} send={send} />
      )}
    </section>
  );
}

function Line({ item, me, them }: { item: ThreadItem; me: Speaker; them: Speaker }) {
  switch (item.kind) {
    case "chat": {
      // By seat, not name: both players may have typed the same name.
      const mine = item.seat === me.seat;
      return (
        <li className={mine ? "bubble mine" : "bubble"}>
          <Who speaker={{ name: item.from, seat: item.seat }} /> <span>{item.text}</span>
        </li>
      );
    }
    case "question":
      return (
        <li className={item.you_asked ? "bubble qa mine" : "bubble qa"}>
          <span>
            <Who speaker={item.you_asked ? me : them} /> {item.question}
          </span>
          <AnswerPill question={item} />
        </li>
      );
    case "new_game":
      return <li className="marker">New game</li>;
    case "result":
      // The panel says it too, but only until somebody starts the next game.
      return (
        <li className="marker">
          {item.you_won ? "You won!" : `${them.name} won.`}
          {item.they_hid && ` ${them.name} was hiding ${item.they_hid}.`}
        </li>
      );
  }
}

/** Put the cursor in the box. Not on touch screens, where the keyboard would pop up over the board. */
function focusWithMouse(box: HTMLInputElement | null) {
  if (window.matchMedia?.("(pointer: fine)").matches) {
    box?.focus({ preventScroll: true }); // the player may be looking at the board
  }
}

interface ComposerProps {
  /** It's this player's turn to ask, so the box sends a question unless they switch to chat. */
  canAsk: boolean;
  /** Questions to choose from, for a player who can't think of one. */
  ideas: Trait[];
  opponent: string;
  send: Send;
}

function Composer({ canAsk, ideas, opponent, send }: ComposerProps) {
  const [text, setText] = useState("");
  const [mode, setMode] = useState<"ask" | "chat">(canAsk ? "ask" : "chat");
  const [couldAsk, setCouldAsk] = useState(canAsk);
  const inputRef = useRef<HTMLInputElement>(null);

  // When your turn starts the box switches to asking, and back to chat after.
  // Not in the middle of a chat message: Enter would send that as your question.
  if (canAsk !== couldAsk) {
    setCouldAsk(canAsk);
    setMode(canAsk && !text.trim() ? "ask" : "chat");
  }
  const asking = canAsk && mode === "ask";

  // When your turn starts you can type right away, unless you're busy elsewhere:
  // in the search box, or moving over the board with the keyboard.
  useEffect(() => {
    if (canAsk && !document.activeElement?.matches(":focus-visible")) {
      focusWithMouse(inputRef.current);
    }
  }, [canAsk]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    if (send(asking ? { type: "ask", text: trimmed } : { type: "chat", text: trimmed })) {
      setText("");
    }
  }

  return (
    <form className={asking ? "composer asking" : "composer"} onSubmit={submit}>
      {canAsk && (
        <div className="mode" role="group" aria-label="Send as">
          <button
            id={ASK_BUTTON_ID}
            type="button"
            aria-pressed={mode === "ask"}
            onClick={() => setMode("ask")}
          >
            Question
          </button>
          <button type="button" aria-pressed={mode === "chat"} onClick={() => setMode("chat")}>
            Chat
          </button>
        </div>
      )}
      {asking && ideas.length > 0 && (
        <div className="ideas" role="group" aria-label="Ideas for a question">
          {ideas.map(({ label, question }) => (
            <button
              key={label}
              type="button"
              aria-pressed={text === question}
              onClick={() => {
                setText(question);
                focusWithMouse(inputRef.current); // so Enter asks it
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="composer-row">
        <input
          ref={inputRef}
          id={QUESTION_BOX_ID}
          type="text"
          value={text}
          maxLength={MAX_MESSAGE_LENGTH}
          placeholder={asking ? "Ask a yes/no question…" : `Message ${opponent}`}
          aria-label={asking ? "Your question" : "Chat message"}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" className={asking ? "primary" : undefined} disabled={!text.trim()}>
          {asking ? "Ask" : "Send"}
        </button>
      </div>
    </form>
  );
}
