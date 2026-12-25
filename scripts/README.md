# Adding people to the deck

`people.csv` in this folder has one line per person:

| Column | What goes in it |
| --- | --- |
| `name` | The full name |
| `card_name` | A shorter name, only if the full one is too long for a card |
| `category` | `sport`, `music`, `screen`, `science`, `arts` or `history` |
| `country`, `continent` | Where the host's choice looks for them |
| `enwiki` | The title of their English Wikipedia article |
| `photo` | A file on Commons, only if the main photo on Wikidata isn't a good one |
| `crop` | The square to cut out of it: left, top and size, in % of the width |
| `about` | Who they are, only if Wikidata's description isn't a good one |
| `born`, `died` | A year, only if Wikidata has it wrong |

After changing it, run this in the project's folder, on a Mac (it crops with
`sips`, which is part of macOS):

```bash
python3 scripts/build_deck.py
```

The script takes the facts from Wikidata, checks each photo's licence on
Commons, saves the photo in `frontend/public/faces` and writes
`backend/app/people.json`. It leaves out anyone without a freely licensed photo
and ends with a report of who was skipped and why. It needs nothing installed
and waits between requests.

Only people who are new or have a different `photo` are looked up. For the rest,
for example after changing a `crop`, add `--refresh "Adele"`, or `--refresh` on
its own to look everyone up again.
