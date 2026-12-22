import { useCallback, useEffect, useState } from "react";

import { getPeople } from "./api";
import type { Person } from "./types";

/** Everyone in the deck: null while they're loading, or when that failed. */
export function usePeople(wanted: boolean) {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    getPeople().then(setPeople, () => setFailed(true));
  }, []);

  useEffect(() => {
    if (wanted) load();
  }, [wanted, load]);

  return { people, failed, retry: load };
}
