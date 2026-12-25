import { plain } from "./people";
import type { AnsweredQuestion, Category, Person } from "./types";

/**
 * A yes/no question that the cards themselves can answer. That makes three
 * things possible: suggesting good questions, helping with the answer, and
 * flipping down everyone an answer rules out.
 */
export interface Trait {
  /** Questions of one kind are alike, so only the best of each kind is suggested. */
  kind: "gender" | "alive" | "born" | "continent" | "country" | "field" | "job";
  /** Short enough for a button. */
  label: string;
  question: string;
  /** Other ways to end the question: "Is it …?" */
  also?: string[];
  /** Whether it's true for someone, or null when their card doesn't say. */
  test: (person: Person) => boolean | null;
}

const FIELD_NAMES: Record<Category, string> = {
  sport: "sport",
  music: "music",
  screen: "film, TV or video",
  science: "science or technology",
  arts: "art, books or design",
  history: "politics or history",
};

const BORN_BEFORE = [1800, 1900, 1930, 1950, 1960, 1970, 1980, 1990, 2000];

// Countries that need a "the", and the short names people use for some of them.
const WITH_THE = ["United Kingdom", "United States", "Netherlands", "Philippines", "DR Congo"];
const SHORT_COUNTRIES: Record<string, string[]> = {
  "United Kingdom": ["from the uk", "from britain"],
  "United States": ["from the us", "from the usa", "from america"],
};

const GENDER: Trait[] = [
  {
    kind: "gender",
    label: "A woman?",
    question: "Is this person a woman?",
    also: ["female", "a girl", "a lady"],
    test: ({ gender }) => (gender === null ? null : gender === "woman"),
  },
  {
    kind: "gender",
    label: "A man?",
    question: "Is this person a man?",
    also: ["male", "a guy", "a boy"],
    test: ({ gender }) => (gender === null ? null : gender === "man"),
  },
];

const ALIVE: Trait[] = [
  {
    kind: "alive",
    label: "Alive today?",
    question: "Is this person alive today?",
    also: ["alive", "still alive", "living"],
    test: ({ died }) => died === null,
  },
  {
    kind: "alive",
    label: "Dead?",
    question: "Is this person dead?",
    test: ({ died }) => died !== null,
  },
];

/**
 * A question about a job, answered by the description on the card. Someone in a
 * nearby field may do it as well without the card saying so: many actors sing.
 */
function job(name: string, words: RegExp, unsure: Category[], also: string[] = []): Trait {
  return {
    kind: "job",
    label: `A ${name}?`,
    question: `Is this person a ${name}?`,
    also,
    test: ({ about, category }) => {
      if (words.test(about)) return true;
      return unsure.includes(category) ? null : false;
    },
  };
}

const FOOTBALLER: Trait = {
  kind: "job",
  label: "A footballer?",
  question: "Is this person a footballer?",
  also: ["a football player", "a soccer player"],
  // Not "no" for a football manager: many of them used to play.
  test: ({ about }) => (/footballer/i.test(about) ? true : /football/i.test(about) ? null : false),
};

const SINGER = job("singer", /singer|vocalist|tenor/i, ["music", "screen"]);
const ACTOR: Trait = {
  ...job("actor", /\bact(or|ress)\b/i, ["screen", "music", "sport"], ["an actress"]),
  question: "Is this person an actor?",
  label: "An actor?",
};

function bornBefore(year: number): Trait {
  return {
    kind: "born",
    label: `Born before ${year}?`,
    question: `Was this person born before ${year}?`,
    test: ({ born }) => (born === null ? null : born < year),
  };
}

function bornAfter(year: number): Trait {
  return {
    kind: "born",
    label: `Born after ${year}?`,
    question: `Was this person born after ${year}?`,
    test: ({ born }) => (born === null ? null : born > year),
  };
}

function field(category: Category): Trait {
  return {
    kind: "field",
    label: `Known for ${FIELD_NAMES[category]}?`,
    question: `Is this person known for ${FIELD_NAMES[category]}?`,
    test: (person) => person.category === category,
  };
}

function continent(name: string): Trait {
  return {
    kind: "continent",
    label: `From ${name}?`,
    question: `Is this person from ${name}?`,
    test: (person) => person.continent === name,
  };
}

function country(name: string): Trait {
  const place = WITH_THE.includes(name) ? `the ${name}` : name;
  return {
    kind: "country",
    label: `From ${place}?`,
    question: `Is this person from ${place}?`,
    also: SHORT_COUNTRIES[name],
    test: (person) => person.country === name,
  };
}

/** The questions worth suggesting for these faces. */
function suggestions(people: Person[]): Trait[] {
  const every = <Key extends keyof Person>(key: Key) => [...new Set(people.map((p) => p[key]))];
  return [
    GENDER[0],
    ALIVE[0],
    FOOTBALLER,
    ...every("category").map(field),
    ...every("continent").map(continent),
    ...every("country").map(country),
    ...BORN_BEFORE.map(bornBefore),
  ];
}

const START = /^(is|was|are) (it|he|she|they|(this|your|the) (person|character)) /;

/** The part of a question that matters: "Is she from Japan?" -> "from japan". */
function gist(question: string): string {
  return plain(question).replace(START, "");
}

/** The question with a known answer that this is, however it was typed. */
export function traitOf(question: string, cards: Person[]): Trait | null {
  const asked = gist(question);
  const [, when, year] = /^born (before|after) (\d+)$/.exec(asked) ?? [];
  if (year) {
    return when === "before" ? bornBefore(Number(year)) : bornAfter(Number(year));
  }
  const known = [...suggestions(cards), ...GENDER, ...ALIVE, SINGER, ACTOR];
  return known.find((trait) => [gist(trait.question), ...(trait.also ?? [])].includes(asked)) ?? null;
}

/**
 * Good questions to ask next, best first: the closer to half of the faces an
 * answer rules out, the better. Never one that was already asked.
 */
export function suggestQuestions(up: Person[], history: AnsweredQuestion[], limit = 5): Trait[] {
  const asked = history.filter((q) => q.you_asked).map((q) => gist(q.question));
  const best = new Map<Trait["kind"], { trait: Trait; score: number; split: string }>();
  for (const trait of suggestions(up)) {
    const answers = up.map(trait.test);
    const score = Math.min(
      answers.filter((answer) => answer === true).length,
      answers.filter((answer) => answer === false).length,
    );
    if (score > (best.get(trait.kind)?.score ?? 0) && !asked.includes(gist(trait.question))) {
      best.set(trait.kind, { trait, score, split: answers.join() });
    }
  }
  const sorted = [...best.values()].sort((a, b) => b.score - a.score);
  // When every African who is still up comes from Ghana, "From Africa?" and
  // "From Ghana?" are the same question: keep the first of the two.
  const splits = sorted.map(({ split }) => split);
  return sorted
    .filter(({ split }, i) => splits.indexOf(split) === i)
    .slice(0, limit)
    .map(({ trait }) => trait);
}

/** The cards that can't be the other player's character after this answer. */
export function ruledOut({ question, answer, guess }: AnsweredQuestion, cards: Person[]): Person[] {
  if (guess) {
    return answer ? [] : cards.filter((card) => card.id === guess);
  }
  const trait = answer === null ? null : traitOf(question, cards);
  return trait ? cards.filter((card) => trait.test(card) === !answer) : [];
}

/** The cards that all the answers together leave, whether or not they're still up. */
export function stillPossible(cards: Person[], history: AnsweredQuestion[]): Person[] {
  const out = new Set(history.filter((q) => q.you_asked).flatMap((q) => ruledOut(q, cards)));
  return cards.filter((card) => !out.has(card));
}
