import type { CSSProperties } from "react";

import type { Person } from "../types";

/** The name under a photo. It needs a parent with "container-type: inline-size". */
export function CardName({ card }: { card: Person }) {
  // Tell the stylesheet how long the longest word is, so it can shrink a name
  // that wouldn't fit. Names may go on to the next line at a space or a hyphen.
  const longest = Math.max(...card.card_name.split(/[\s-]/).map((word) => word.length));
  return (
    <span className="card-name" style={{ "--longest-word": longest } as CSSProperties}>
      {card.card_name}
    </span>
  );
}
