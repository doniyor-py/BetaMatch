import { useEffect, useRef, useState, type FormEvent } from "react";

import type { ThreadItem } from "../roomState";
import type { ClientMessage, GameView } from "../types";

// Same limits as MAX_QUESTION_LENGTH and MAX_CHAT_LENGTH in main.py.
const MAX_MESSAGE_LENGTH = 200;

interface Props {
  thread: ThreadItem[];
  game: GameView | null;
  myName: string;
  /** undefined until a friend has joined. */
  opponent: string | undefined;
  send: (message: ClientMessage) => void;
}

/** Questions, answers and chat in one thread, with one box to write in. */
export function Conversation({ thread, game, myName, opponent, send }: Props) {
  const them = opponent ?? "your friend";
  const listRef = useRef<HTMLOListElement>(null);
  const pending = game?.phase === "answering" ? game : null;

  // Keep the newest line in view.
  useEffect(() => {
    const list = listRef.current;
    if (list) {
      list.scrollTop = list.scrollHeight;
    }
  }, [thread, pending?.question]);

  return (
    <section className="card conversation">
      <h3>Conversation</h3>
      <ol ref={listRef} className="thread" aria-live="polite">
        {thread.length === 0 && !pending && (
          <li className="muted">Questions, answers and chat all show up here. Say hi!</li>
        )}
        {thread.map((item) => (
          <Line key={item.id} item={item} myName={myName} opponent={them} />
        ))}
        {pending && (
          <li className={pending.your_turn ? "bubble qa mine" : "bubble qa"}>
            <span>
              <span className="who">{pending.your_turn ? myName : them}</span> {pending.question}
            </span>
            <span className="pill waiting">
              {pending.your_turn ? "Waiting…" : "Your answer?"}
            </span>
          </li>
        )}
      </ol>
      <Composer
        canAsk={game?.phase === "asking" && game.your_turn}
        opponent={them}
        send={send}
      />
    </section>
  );
}

function Line({ item, myName, opponent }: { item: ThreadItem; myName: string; opponent: string }) {
  switch (item.kind) {
    case "chat": {
      const mine = item.from === myName;
      return (
        <li className={mine ? "bubble mine" : "bubble"}>
          <span className="who">{item.from}</span> <span>{item.text}</span>
        </li>
      );
    }
    case "question": {
      const label = item.guess ? (item.answer ? "Right!" : "Wrong") : item.answer ? "Yes" : "No";
      return (
        <li className={item.you_asked ? "bubble qa mine" : "bubble qa"}>
          <span>
            <span className="who">{item.you_asked ? myName : opponent}</span> {item.question}
          </span>
          <span className={item.answer ? "pill yes" : "pill no"}>{label}</span>
        </li>
      );
    }
    case "new_game":
      return <li className="marker">New game</li>;
    case "result":
      return <li className="marker">{item.you_won ? "You won!" : `${opponent} won`}</li>;
  }
}

interface ComposerProps {
  /** It's this player's turn to ask, so the box sends a question unless they switch to chat. */
  canAsk: boolean;
  opponent: string;
  send: (message: ClientMessage) => void;
}

function Composer({ canAsk, opponent, send }: ComposerProps) {
  const [text, setText] = useState("");
  const [mode, setMode] = useState<"ask" | "chat">(canAsk ? "ask" : "chat");
  const [couldAsk, setCouldAsk] = useState(canAsk);
  const inputRef = useRef<HTMLInputElement>(null);

  // When your turn starts the box switches to asking, and back to chat after.
  if (canAsk !== couldAsk) {
    setCouldAsk(canAsk);
    setMode(canAsk ? "ask" : "chat");
  }
  const asking = canAsk && mode === "ask";

  // Put the cursor in the box when your turn starts. Not on touch screens,
  // where focusing would pop up the keyboard over the board.
  useEffect(() => {
    if (canAsk && window.matchMedia?.("(pointer: fine)").matches) {
      inputRef.current?.focus();
    }
  }, [canAsk]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    send(asking ? { type: "ask", text: trimmed } : { type: "chat", text: trimmed });
    setText("");
  }

  return (
    <form className={asking ? "composer asking" : "composer"} onSubmit={submit}>
      {canAsk && (
        <div className="mode" role="group" aria-label="Send as">
          <button type="button" aria-pressed={mode === "ask"} onClick={() => setMode("ask")}>
            Question
          </button>
          <button type="button" aria-pressed={mode === "chat"} onClick={() => setMode("chat")}>
            Chat
          </button>
        </div>
      )}
      <div className="composer-row">
        <input
          ref={inputRef}
          type="text"
          value={text}
          maxLength={MAX_MESSAGE_LENGTH}
          placeholder={asking ? "Ask a yes/no question, or “Is it Oskar?”" : `Message ${opponent}`}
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
