import type { Character, Hair } from "../types";

// Every face is drawn from the character's traits, so the deck needs no image
// files. Hair, glasses, hat and beard come from the backend; skin tone, shirt,
// hat colour and hair length are picked from the id, so they never change.

const HAIR_COLORS: Record<Exclude<Hair, "bald">, string> = {
  black: "#2b2523",
  brown: "#7a4a26",
  blond: "#e3b94f",
  red: "#c2502a",
  grey: "#a9a9a9",
};
const BALD_BROWS_AND_BEARD = "#4a3b30";
const SKIN_TONES = ["#f6d5bd", "#eab894", "#d39b72", "#b47a52", "#8d5a3b", "#6b4029"];
const SHIRT_COLORS = ["#3b82f6", "#ef4444", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899", "#14b8a6"];
// No browns, reds, yellows or greys, so a hat is never mistaken for hair.
const HAT_COLORS = ["#1d4ed8", "#15803d", "#7e22ce", "#0e7490", "#be185d", "#4338ca"];

/** A stable number from the id: the same character always gets the same look. */
export function seedFrom(id: string): number {
  let hash = 0;
  for (const char of id) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }
  return hash;
}

export function pick<T>(options: readonly T[], seed: number): T {
  return options[seed % options.length];
}

/** What a screen reader says for a face, e.g. "Hiro: black hair, glasses, a hat". */
export function describeLook(character: Character): string {
  const parts = [character.hair === "bald" ? "bald" : `${character.hair} hair`];
  if (character.glasses) parts.push("glasses");
  if (character.hat) parts.push("a hat");
  if (character.beard) parts.push("a beard");
  return `${character.name}: ${parts.join(", ")}`;
}

interface Props {
  character: Character;
  /** Hide from screen readers when the surrounding element already describes it. */
  decorative?: boolean;
}

export function Avatar({ character, decorative = false }: Props) {
  const seed = seedFrom(character.id);
  const skin = pick(SKIN_TONES, seed);
  const shirt = pick(SHIRT_COLORS, seed >>> 3);
  const hatColor = pick(HAT_COLORS, seed >>> 6);
  const longHair = (seed >>> 9) % 2 === 0;
  const hair = character.hair === "bald" ? null : HAIR_COLORS[character.hair];
  const brows = hair ?? BALD_BROWS_AND_BEARD;

  return (
    <svg
      className="avatar"
      viewBox="0 0 100 100"
      {...(decorative
        ? { "aria-hidden": true }
        : { role: "img", "aria-label": describeLook(character) })}
    >
      {hair && longHair && <path d="M27 44 C25 14 75 14 73 44 L78 76 C66 81 34 81 22 76 Z" fill={hair} />}
      <rect x="43" y="60" width="14" height="14" rx="4" fill={skin} />
      <path d="M15 100 C15 80 31 71 50 71 C69 71 85 80 85 100 Z" fill={shirt} />
      <circle cx="29" cy="47" r="4.5" fill={skin} />
      <circle cx="71" cy="47" r="4.5" fill={skin} />
      <ellipse cx="50" cy="45" rx="21" ry="24" fill={skin} />
      {!hair && !character.hat && <ellipse cx="42" cy="28" rx="6" ry="3" fill="#fff" opacity="0.35" />}
      {hair && (
        // Side locks reach below a hat's brim, so hair colour shows even under a hat.
        <path
          d="M26 57 C20 4 80 4 74 57 L67 57 C67 46 66 40 61 36 C55 33 45 33 39 36 C34 40 33 46 33 57 Z"
          fill={hair}
        />
      )}
      <path d="M37 38.5 h8 M55 38.5 h8" stroke={brows} strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="42" cy="46" r="2.3" fill="#2b2b2b" />
      <circle cx="58" cy="46" r="2.3" fill="#2b2b2b" />
      <path d="M50 48 q-2.5 5 0 6" stroke="#000" strokeOpacity="0.2" strokeWidth="1.6" fill="none" />
      {character.beard && (
        <>
          <path
            d="M29 47 C29 67 38 74 50 74 C62 74 71 67 71 47 C68 57 61 62 50 62 C39 62 32 57 29 47 Z"
            fill={hair ?? BALD_BROWS_AND_BEARD}
          />
          <path d="M41 56.5 q9 -4.5 18 0 q-9 2.5 -18 0 Z" fill={hair ?? BALD_BROWS_AND_BEARD} />
        </>
      )}
      <path d="M44 59 q6 4 12 0" stroke="#8a3b2e" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      {character.glasses && (
        <g fill="none" stroke="#1f2a2e" strokeWidth="1.8">
          <circle cx="42" cy="46" r="6" />
          <circle cx="58" cy="46" r="6" />
          <path d="M48 46 h4 M36 45 l-6 -1 M64 45 l6 -1" />
        </g>
      )}
      {character.hat && (
        <>
          <path d="M26 33 C26 5 74 5 74 33 Z" fill={hatColor} />
          <rect x="21" y="30" width="58" height="6.5" rx="3" fill={hatColor} />
          <rect x="21" y="30" width="58" height="6.5" rx="3" fill="#000" opacity="0.18" />
        </>
      )}
    </svg>
  );
}
