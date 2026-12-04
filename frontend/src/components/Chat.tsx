import { useEffect, useRef, useState, type FormEvent } from "react";

import type { ChatLine } from "../roomState";

const MAX_CHAT_LENGTH = 200; // same as MAX_CHAT_LENGTH in main.py

interface Props {
  lines: ChatLine[];
  myName: string | undefined;
  onSend: (text: string) => void;
}

export function Chat({ lines, myName, onSend }: Props) {
  const [text, setText] = useState("");
  const listRef = useRef<HTMLOListElement>(null);

  // Keep the newest message in view.
  useEffect(() => {
    const list = listRef.current;
    if (list) {
      list.scrollTop = list.scrollHeight;
    }
  }, [lines]);

  function send(event: FormEvent) {
    event.preventDefault();
    const trimmed = text.trim();
    if (trimmed) {
      onSend(trimmed);
      setText("");
    }
  }

  return (
    <section className="card chat">
      <h3>Chat</h3>
      <ol ref={listRef} className="chat-lines" aria-live="polite">
        {lines.length === 0 && <li className="muted">Say hi to your opponent!</li>}
        {lines.map((line) => (
          <li key={line.id} className={line.from === myName ? "mine" : undefined}>
            <span className="who">{line.from}</span> {line.text}
          </li>
        ))}
      </ol>
      <form className="chat-row" onSubmit={send}>
        <input
          type="text"
          value={text}
          maxLength={MAX_CHAT_LENGTH}
          placeholder="Message"
          aria-label="Chat message"
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" disabled={!text.trim()}>
          Send
        </button>
      </form>
    </section>
  );
}
