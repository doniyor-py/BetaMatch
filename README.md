# BetaMatch

A real-time guessing game for two players. You both see the same board of
famous people, and each of you secretly picks one. Take turns asking yes/no
questions, flip down the faces each answer rules out, and be the first to guess
who the other player is hiding. To guess, ask "Is it Adele?" or pick a face: a
right guess wins, a wrong one ends your turn.

## The people

The deck has 843 people from 102 countries: athletes, musicians, actors,
scientists, artists, writers and figures from history. Whoever creates the room
chooses who can turn up:

- **By continent:** switch whole continents on or off.
- **People from Uzbekistan:** a switch of their own, for friends who wouldn't
  know them.
- **Best-known people only:** the more famous half of every group.
- **One by one:** search the whole list and leave anyone in or out.
- **Faces on the board:** 50, 75 or 100.

A game needs at least 50 people. When more are in, each game draws its faces at
random, and a rematch brings new ones until everyone has had a turn. The browser
remembers the choice for next time.

The photos come from [Wikimedia Commons](https://commons.wikimedia.org) under
free licences: CC0, public domain, CC BY, CC BY-SA and the UK's Open Government
Licence 3. **Photo credits**, in the lobby and in every room, lists each photo's
author and licence with a link to its Commons page.

## How it's built

- `backend/`: FastAPI. Rooms are created and joined over HTTP; questions,
  answers, guesses and chat travel over one WebSocket per player. The game
  rules are plain Python in `app/game.py`, and the server is the only source
  of truth.
- `frontend/`: React + TypeScript, built with Vite. FastAPI serves the built
  app, so in normal use everything runs from a single server.

## Run it

One-time setup (Python 3.12+ and Node 20+):

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
cd ../frontend
npm install
```

Build the frontend, then start the server:

```bash
cd frontend && npm run build
cd ../backend && .venv/bin/uvicorn app.main:app --port 8000
```

Open http://localhost:8000, create a room, and open the invite link in a second
tab (each tab is its own player).

### Working on the frontend

Run the API and the Vite dev server side by side for instant reloads. Vite
serves the page on port 5173 and forwards API and socket calls to port 8000.

```bash
cd backend && .venv/bin/uvicorn app.main:app --reload
cd frontend && npm run dev
```

### Adding people

`scripts/people.csv` has one line per person:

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

After changing it, run this on a Mac (it crops with `sips`, which is part of
macOS):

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

## Play with friends

**Same Wi-Fi:** start the server so other devices can reach it, then send
friends `http://<your-computer's-IP>:8000` (on macOS, `ipconfig getifaddr en0`
prints the IP). Only do this on a network you trust.

```bash
cd backend && .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
```

**Anywhere:** keep the server running and open a temporary public tunnel, for
example with [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/)
(`brew install cloudflared`). It prints an `https://…trycloudflare.com` link to
share; the page switches to a secure socket (`wss://`) by itself.

```bash
cloudflared tunnel --url http://localhost:8000
```

Rooms live in memory, so restarting the server ends every game. A room nobody
has been connected to for 30 minutes is removed, and the server holds at most
1000 rooms at once.

## Deploy

`Dockerfile` builds the frontend and runs FastAPI with it, and `render.yaml`
describes the service for [Render](https://render.com)'s free plan.

1. Sign in to Render with your GitHub account.
2. Choose **New → Blueprint**, pick this repository, and confirm the
   `betamatch` service. To host it closer to your players, change `region` in
   `render.yaml` before this step.
3. Wait for the first build. Render shows the app's address, something like
   `https://betamatch.onrender.com`: that's the link to share.

Every new commit on `main`, such as a merged pull request, deploys by itself.
Nothing runs the tests first, so run them before you merge.

On the free plan:

- The server sleeps after 15 minutes with no visitors. The next visit wakes it,
  which takes about a minute.
- Sleeping, redeploying or a restart ends every game in progress. Players see a
  notice and go back to the lobby.
- Keep it to one instance: a second one wouldn't know the first one's rooms.

The image runs on any host that runs containers. It listens on `$PORT`, or
8000 if that isn't set:

```bash
docker build -t betamatch .
docker run -p 8000:8000 betamatch
```

## Tests

```bash
cd backend && .venv/bin/pytest
cd frontend && npm test
```
