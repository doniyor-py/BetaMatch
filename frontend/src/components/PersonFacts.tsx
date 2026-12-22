import { facts } from "../people";
import type { Person } from "../types";

/** Who someone is, for a player who has never heard of them. */
export function PersonFacts({ person }: { person: Person }) {
  return (
    <div className="person-facts">
      <strong>{person.name}</strong>
      <span>{person.about}</span>
      <small>{facts(person)}</small>
    </div>
  );
}
