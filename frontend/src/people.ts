import type { Person } from "./types";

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
