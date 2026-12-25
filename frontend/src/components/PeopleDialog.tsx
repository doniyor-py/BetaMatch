import { useMemo, useState } from "react";

import { include, MIN_PEOPLE, type Choice } from "../choice";
import { byGroup, FIELDS, matches, searchWords } from "../people";
import type { Category, Person } from "../types";
import { CardFace } from "./CardFace";
import { CardName } from "./CardName";
import { Dialog } from "./Dialog";

interface Props {
  /** Everyone the host can choose from: only the best-known, if that's what they want. */
  people: Person[];
  choice: Choice;
  onChange: (choice: Choice) => void;
  onClose: () => void;
}

/** Choose who is in the game one by one, or everyone a search finds. */
export function PeopleDialog({ people, choice, onChange, onClose }: Props) {
  const [search, setSearch] = useState("");
  const [field, setField] = useState<Category | null>(null);

  // The best-known people first, each with the words they can be found by.
  const everyone = useMemo(
    () =>
      [...people]
        .sort((a, b) => b.fame - a.fame)
        .map((person) => ({ person, words: searchWords(person) })),
    [people],
  );
  const shown = everyone
    .filter(({ person, words }) => (!field || person.category === field) && matches(words, search))
    .map(({ person }) => person);
  const count = people.filter((person) => !choice.without.has(person.id)).length;

  return (
    <Dialog title="Choose people" closeLabel="Done" className="people-dialog" onClose={onClose}>
      <input
        type="search"
        value={search}
        placeholder="A name, country or job"
        aria-label="Search people"
        onChange={(event) => setSearch(event.target.value)}
        onKeyDown={(event) => {
          // Safari's search box keeps Escape for itself, even when it's empty.
          if (event.key === "Escape" && !search) event.currentTarget.closest("dialog")?.close();
        }}
      />
      <div className="chips" role="group" aria-label="Known for">
        {(Object.keys(FIELDS) as Category[]).map((id) => (
          <button
            key={id}
            type="button"
            className="chip"
            aria-pressed={field === id}
            onClick={() => setField(field === id ? null : id)}
          >
            {FIELDS[id]}
          </button>
        ))}
      </div>
      <div className="bulk">
        <p role="status">
          <strong>{count}</strong> in the game
          {count < MIN_PEOPLE && (
            <span className="too-few"> · {MIN_PEOPLE - count} more needed</span>
          )}
        </p>
        <button
          type="button"
          disabled={shown.length === 0}
          onClick={() => onChange(include(choice, shown, true))}
        >
          Add {shown.length}
        </button>
        <button
          type="button"
          disabled={shown.length === 0}
          onClick={() => onChange(include(choice, shown, false))}
        >
          Remove {shown.length}
        </button>
      </div>
      <div className="people-list">
        {shown.length === 0 && <p className="muted">Nobody like that in the deck.</p>}
        {byGroup(shown).map(([group, members]) => (
          <section key={group}>
            <h3>{group}</h3>
            <ul>
              {members.map((person) => (
                <li key={person.id}>
                  <label className="person-option" title={person.about}>
                    <input
                      type="checkbox"
                      checked={!choice.without.has(person.id)}
                      onChange={(event) => onChange(include(choice, [person], event.target.checked))}
                    />
                    <CardFace card={person} decorative />
                    <CardName card={person} />
                  </label>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
