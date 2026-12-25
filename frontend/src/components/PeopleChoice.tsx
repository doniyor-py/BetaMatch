import { useState } from "react";

import {
  bestKnown,
  BOARD_SIZES,
  chosenPeople,
  include,
  MIN_PEOPLE,
  type Choice,
} from "../choice";
import { byGroup, groupOf, UZBEKISTAN } from "../people";
import type { Person } from "../types";
import { PeopleDialog } from "./PeopleDialog";

interface Props {
  /** Everyone in the deck. */
  people: Person[];
  choice: Choice;
  onChange: (choice: Choice) => void;
}

/** Who the host wants to play with: whole continents, Uzbekistan, or one by one. */
export function PeopleChoice({ people, choice, onChange }: Props) {
  const [choosing, setChoosing] = useState(false);
  const offered = choice.bestKnownOnly ? bestKnown(people) : people;
  const chosen = chosenPeople(people, choice);

  const groups = byGroup(people).map(([name, members]) => {
    const inGroup = (list: Person[]) => list.filter((person) => groupOf(person) === name).length;
    return {
      name,
      offered: inGroup(offered),
      chosen: inGroup(chosen),
      // All of its members, not only the best-known: a group that is out stays
      // out when the host changes their mind about those.
      set: (isIn: boolean) => onChange(include(choice, members, isIn)),
    };
  });
  const uzbekistan = groups.find(({ name }) => name === UZBEKISTAN);

  return (
    <>
      <fieldset>
        <legend>Who's in the game?</legend>
        <p className="muted" role="status">
          <strong>{chosen.length}</strong> famous people
        </p>
        <div className="chips">
          {groups
            .filter((group) => group !== uzbekistan)
            .map((group) => (
              <GroupChip key={group.name} {...group} />
            ))}
        </div>
        {uzbekistan && (
          <Switch
            label="People from Uzbekistan"
            hint={
              uzbekistan.chosen > 0
                ? `${uzbekistan.chosen} ${uzbekistan.chosen === 1 ? "person" : "people"}. Switch off if your friend won't know them.`
                : "Left out of this game."
            }
            checked={uzbekistan.chosen > 0}
            onChange={uzbekistan.set}
          />
        )}
        <Switch
          label="Best-known people only"
          hint="Makes the game easier."
          checked={choice.bestKnownOnly}
          onChange={(bestKnownOnly) => onChange({ ...choice, bestKnownOnly })}
        />
        <button type="button" onClick={() => setChoosing(true)}>
          Choose one by one
        </button>
        {chosen.length < MIN_PEOPLE && (
          <p className="error" role="alert">
            Choose at least {MIN_PEOPLE} people: {MIN_PEOPLE - chosen.length} more to go.
          </p>
        )}
      </fieldset>

      <fieldset>
        <legend>Faces on the board</legend>
        <div className="chips">
          {BOARD_SIZES.map((size) => (
            <label key={size} className="chip">
              <input
                type="radio"
                name="cards"
                checked={choice.cards === size}
                onChange={() => onChange({ ...choice, cards: size })}
              />
              {size}
            </label>
          ))}
        </div>
        {chosen.length >= MIN_PEOPLE && chosen.length < choice.cards && (
          <p className="muted">
            Only {chosen.length} people are in, so the board will have {chosen.length} faces.
          </p>
        )}
      </fieldset>

      {choosing && (
        <PeopleDialog
          people={offered}
          choice={choice}
          onChange={onChange}
          onClose={() => setChoosing(false)}
        />
      )}
    </>
  );
}

interface GroupChipProps {
  name: string;
  offered: number;
  chosen: number;
  set: (isIn: boolean) => void;
}

/** A checkbox for a whole group. With only some of its people in, it's neither on nor off. */
function GroupChip({ name, offered, chosen, set }: GroupChipProps) {
  const some = chosen > 0 && chosen < offered;
  return (
    <label className="chip">
      <input
        type="checkbox"
        checked={chosen === offered}
        ref={(input) => {
          // There's no HTML attribute for "neither", only this property.
          if (input) input.indeterminate = some;
        }}
        onChange={() => set(chosen < offered)}
      />
      {name} <small>{some ? `${chosen} of ${offered}` : offered}</small>
    </label>
  );
}

interface SwitchProps {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function Switch({ label, hint, checked, onChange }: SwitchProps) {
  return (
    <label className="switch">
      <span>
        <strong>{label}</strong>
        <small>{hint}</small>
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}
