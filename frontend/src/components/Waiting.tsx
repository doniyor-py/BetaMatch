import { useRef, useState } from "react";

import { inviteLink } from "../ticket";
import type { PresencePlayer } from "../types";

interface Props {
  code: string;
  /** The other player, once they've joined. */
  opponent: PresencePlayer | undefined;
}

export function Waiting({ code, opponent }: Props) {
  return (
    <section className="card waiting">
      <h2>
        {opponent ? `Waiting for ${opponent.name} to come online…` : "Waiting for a friend to join…"}
      </h2>
      <p>Tell them the room code, or send them the link.</p>
      <p className="code-tiles">
        <span className="sr-only">{[...code].join(" ")}</span>
        {[...code].map((letter, i) => (
          <span key={i} aria-hidden="true">
            {letter}
          </span>
        ))}
      </p>
      <InviteLink link={inviteLink(code)} />
      <p className="muted">The game starts as soon as you're both here.</p>
    </section>
  );
}

function InviteLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  // The phone's own menu, with WhatsApp, Telegram and so on. Not every browser has it.
  const canShare = "share" in navigator;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // The clipboard API only works on https or localhost. On a plain
      // http://192.168... address, select the text so it can be copied by hand.
      inputRef.current?.select();
    }
  }

  async function share() {
    try {
      await navigator.share({ title: "BetaMatch", text: "Guess who I'm hiding!", url: link });
    } catch {
      // The player closed the menu without choosing an app: nothing to do.
    }
  }

  return (
    <>
      <div className="invite-link">
        <input
          ref={inputRef}
          type="text"
          readOnly
          value={link}
          aria-label="Invite link"
          onFocus={(event) => event.target.select()}
        />
        <button type="button" className={canShare ? undefined : "primary"} onClick={copy}>
          {copied ? "Copied!" : "Copy link"}
        </button>
      </div>
      {canShare && (
        <button type="button" className="primary" onClick={share}>
          Send to a friend
        </button>
      )}
    </>
  );
}
