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
      <p>
        Send them this link, or tell them the room code <strong className="code">{code}</strong>.
        The game starts as soon as you're both here.
      </p>
      <CopyLink link={inviteLink(code)} />
    </section>
  );
}

function CopyLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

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

  return (
    <div className="copy-link">
      <input
        ref={inputRef}
        type="text"
        readOnly
        value={link}
        aria-label="Invite link"
        onFocus={(event) => event.target.select()}
      />
      <button type="button" className="primary" onClick={copy}>
        {copied ? "Copied!" : "Copy link"}
      </button>
    </div>
  );
}
