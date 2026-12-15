import { useState } from "react";

import type { Card } from "../types";
import { Avatar, describeLook, pick, seedFrom } from "./Avatar";

// All dark enough for white initials to be easy to read.
const INITIALS_COLORS = ["#1d4ed8", "#15803d", "#7e22ce", "#0e7490", "#be185d", "#9a3412"];

/** What a screen reader says for a card: drawn faces need their look described. */
export function describeCard(card: Card): string {
  return "image" in card ? card.name : describeLook(card);
}

/** The name under a face on the board, where a long one wouldn't fit. */
export function cardLabel(card: Card): string {
  return "image" in card ? card.card_name : card.name;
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
  card: Card;
  /** Hide from screen readers when the surrounding element already describes it. */
  decorative?: boolean;
}

/** A card's face: a drawing for the classic deck, a photo for the famous one. */
export function CardFace({ card, decorative = false }: Props) {
  // Remember which photo failed, not just that one did: after a rematch this
  // can be showing someone else, whose photo deserves its own try.
  const [failedImage, setFailedImage] = useState<string | null>(null);

  if (!("image" in card)) {
    return <Avatar character={card} decorative={decorative} />;
  }
  if (failedImage === card.image) {
    return (
      <span
        className="avatar initials"
        style={{ background: pick(INITIALS_COLORS, seedFrom(card.id)) }}
        {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": card.name })}
      >
        {initials(card.name)}
      </span>
    );
  }
  return (
    <img
      className="avatar photo"
      // Before src, or some browsers start loading before they know to wait.
      loading="lazy"
      src={card.image}
      alt={decorative ? "" : card.name}
      onError={() => setFailedImage(card.image)}
    />
  );
}
