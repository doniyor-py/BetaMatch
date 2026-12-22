import type { Category, Person } from "./types";

export const UZBEKISTAN = "Uzbekistan";
/** How a host picks people: by continent, with Uzbekistan as a group of its own. */
const GROUPS = [
  "Europe",
  "Asia",
  "Africa",
  "North America",
  "South America",
  "Oceania",
  UZBEKISTAN,
];

export const FIELDS: Record<Category, string> = {
  sport: "Sport",
  music: "Music",
  screen: "Film, TV & video",
  science: "Science & tech",
  arts: "Art & books",
  history: "History & politics",
};

export function groupOf(person: Person): string {
  return person.country === UZBEKISTAN ? UZBEKISTAN : person.continent;
}

/** People per group, in the order of GROUPS. Groups without people are left out. */
export function byGroup(people: Person[]): [string, Person[]][] {
  return GROUPS.map((group): [string, Person[]] => [
    group,
    people.filter((person) => groupOf(person) === group),
  ]).filter(([, members]) => members.length > 0);
}

function year(value: number): string {
  return value < 0 ? `${-value} BC` : String(value);
}

/** "Born 1975", "1879–1955" or "100–44 BC". */
export function years({ born, died }: Person): string {
  if (born === null) return died === null ? "" : `Died ${year(died)}`;
  if (died === null) return `Born ${year(born)}`;
  return died < 0 ? `${-born}–${year(died)}` : `${year(born)}–${year(died)}`;
}

/** What to know about someone besides their name: "Born 1975 · United Kingdom, Europe · Sport". */
export function facts(person: Person): string {
  const place = `${person.country}, ${person.continent}`;
  return [years(person), place, FIELDS[person.category]].filter(Boolean).join(" · ");
}

// Letters that don't split into a plain letter plus an accent.
const PLAIN_LETTERS: Record<string, string> = {
  ø: "o",
  ł: "l",
  đ: "d",
  ı: "i",
  æ: "ae",
  œ: "oe",
  ß: "ss",
};

/** Text the way people type it: no capitals, accents, dots or apostrophes. */
export function plain(text: string): string {
  return text
    .toLowerCase()
    .replace(/[øłđıæœß]/g, (letter) => PLAIN_LETTERS[letter])
    .normalize("NFKD") // splits "é" into "e" and an accent, which goes next
    .replace(/[\u0300-\u036f.'’‘ʻʼ`´]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const OTHER_COUNTRY_NAMES: Record<string, string> = {
  "United Kingdom": "UK Britain England Scotland Wales",
  "United States": "USA US America",
  Turkey: "Türkiye",
  "Ivory Coast": "Côte d'Ivoire",
};

/** Every word someone could be found by. */
export function searchWords(person: Person): string[] {
  const text = [
    person.name,
    person.card_name,
    person.country,
    OTHER_COUNTRY_NAMES[person.country],
    person.continent,
    FIELDS[person.category],
    person.about,
  ].join(" ");
  // The name without spaces too, so "mr beast" and "ar rahman" are found.
  return [...plain(text).split(" "), plain(person.name).replaceAll(" ", "")];
}

/** Whether every word of the search starts one of these words: "mes arg" finds Messi. */
export function matches(words: string[], search: string): boolean {
  const parts = plain(search).split(" ");
  const isFound = (part: string) => words.some((word) => word.startsWith(part));
  return parts.every(isFound) || isFound(parts.join(""));
}
