# BetaMatch

A real-time guessing game for two players. Each of you secretly picks a
character from the same board of 24 faces. Take turns asking yes/no questions,
flip down the faces each answer rules out, and be the first to guess who the
other player is hiding. To guess, ask "Is it Oskar?" or pick a face: a right
guess wins, a wrong one ends your turn.

## Decks

Whoever creates the room chooses the deck. A rematch keeps it.

- **Classic:** 24 original drawn characters, the same ones every game.
- **Famous people:** photos of athletes, musicians, actors, scientists and
  historical figures. Each game draws 24 people at random from a larger pool, so
  a rematch brings new faces. Both players always see the same 24.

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

### Rebuilding the famous people deck

`scripts/people.csv` lists the people in the pool: a name, a category, the title
of their English Wikipedia article and, only if the name is too long for a card,
a shorter `card_name` to show on the board. After changing it, run:

```bash
python3 scripts/build_deck.py
```

The script finds each person's main picture on Wikidata, checks its licence on
Commons, saves the photo in `frontend/public/faces` and writes
`backend/app/decks/famous.json`. It leaves out anyone without a freely licensed
photo and ends with a report of who was skipped and why. It needs nothing
installed, waits between requests, and downloads only the photos that are
missing; add `--refresh` to download them all again.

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
