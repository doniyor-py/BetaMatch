import { useState } from "react";

import type { Person } from "../types";

// All dark enough for white initials to be easy to read.
const INITIALS_COLORS = ["#1d4ed8", "#15803d", "#7e22ce", "#0e7490", "#be185d", "#9a3412"];

/** Always the same color for the same person. */
function colorOf(id: string): string {
  const sum = [...id].reduce((total, char) => total + char.charCodeAt(0), 0);
  return INITIALS_COLORS[sum % INITIALS_COLORS.length];
}

/** "Lionel Messi" -> "LM", "Neymar" -> "N", "Robert Downey Jr." -> "RD". */
function initials(name: string): string {
  return name
    .split(" ")
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
}

interface Props {
  card: Person;
  /** Hide from screen readers when the surrounding element already names this person. */
  decorative?: boolean;
}

/** Someone's photo, or their initials when it can't be loaded. */
export function CardFace({ card, decorative = false }: Props) {
  // Remember which photo failed, not just that one did: later on this can be
  // showing someone else, whose photo deserves its own try.
  const [failedImage, setFailedImage] = useState<string | null>(null);

  if (failedImage === card.image) {
    return (
      <span
        className="avatar initials"
        style={{ background: colorOf(card.id) }}
        {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": card.name })}
      >
        {initials(card.name)}
      </span>
    );
  }
  return (
    <img
      className="avatar"
      // Before src, or some browsers start loading before they know to wait.
      loading="lazy"
      src={card.image}
      alt={decorative ? "" : card.name}
      onError={() => setFailedImage(card.image)}
    />
  );
}
