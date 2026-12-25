# BetaMatch

A real-time guessing game for two players, with 843 famous people.

**Play it at [betamatch.onrender.com](https://betamatch.onrender.com).** After a
quiet spell the server needs about a minute to wake up.

![The board in the middle of a game, with the conversation next to it](docs/game.jpg)

You both see the same board of famous people, and each of you secretly picks
one. Take turns asking yes/no questions, flip down the faces each answer rules
out, and be the first to guess who the other player is hiding. To guess, ask
"Is it Adele?" or pick a face: a right guess wins, a wrong one ends your turn.

It works on phones too, in light and dark mode, and with just a keyboard:

<img src="docs/phone.jpg" width="260" alt="The same game on a phone">

## What's interesting in the code

- **The server decides everything.** The browser only sends moves. Each player
  gets their own view of the game, and the other player's character isn't in it
  until the game is over, so there is nothing to find in the developer tools.
- **Lost connections are normal.** Phones drop them all the time. The page
  notices, even when the socket still looks open, reconnects by itself and gets
  the game back where it was.
- **Asking about a name is a guess.** The server recognises "is it mbappe" as
  Mbappé. With two Ronaldos on the board, "Is it Ronaldo?" stays a question.
- **Suggested questions** are the ones that come closest to splitting the faces
  that are still up in half. After an answer, one click flips down every face it
  rules out.
- **The rules don't know about the web.** `game.py` and `rooms.py` are plain
  Python, so they are tested without a server.
- **A script builds the deck** from Wikidata and Wikimedia Commons. It only keeps
  photos with a free licence, each with its credit.

## How a move travels

```mermaid
sequenceDiagram
    participant A as Ann's browser
    participant S as Server
    participant B as Ben's browser
    A->>S: ask "Is this person from Japan?"
    Note over S: game.py checks that it's Ann's turn
    S->>A: Ann's view of the game
    S->>B: Ben's view, with the question
    B->>S: answer "no"
    Note over S: game.py saves the answer, Ben asks next
    S->>A: Ann's new view
    S->>B: Ben's new view
```

- `backend/`: FastAPI. Rooms are created and joined over HTTP; questions,
  answers, guesses and chat travel over one WebSocket per player.
- `frontend/`: React and TypeScript, built with Vite. FastAPI serves the built
  app, so in normal use everything runs from a single server.

Rooms live in the server's memory. There is no database, and only one server
process.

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

## Run it

You need Python 3.12 or newer, and Node 22.22.2+, 24.15+ or 26+. Every block
below starts in the project's folder. On Windows, write `python` instead of
`python3`, and `.venv\Scripts\` instead of `.venv/bin/`.

Set it up once:

```bash
git clone https://github.com/doniyor-py/BetaMatch.git
cd BetaMatch
```

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
cd ../frontend
npm ci
npm run build
```

Start the server:

```bash
cd backend
.venv/bin/uvicorn app.main:app --port 8000
```

Open http://localhost:8000 and create a room. To try both sides yourself, open
the invite link in a second tab and choose **Join as a second player**.

### Working on the frontend

Vite shows every change at once. It serves the page on port 5173 and forwards
API and socket calls to port 8000, so this takes two terminals:

```bash
cd backend
.venv/bin/uvicorn app.main:app --reload
```

```bash
cd frontend
npm run dev
```

Then open http://localhost:5173. For the server on port 8000, run
`npm run build` again after a change.

### Tests

More than 500, and none of them needs a network connection:

```bash
cd backend
.venv/bin/pytest
cd ../frontend
npm test
```

### Adding people

The list is in `scripts/people.csv`, and [scripts/README.md](scripts/README.md)
explains how to change it.

## Play with friends on your own server

**Same Wi-Fi:** start the server so other devices can reach it, then send
friends `http://<your-computer's-IP>:8000` (on macOS, `ipconfig getifaddr en0`
prints the IP). Only do this on a network you trust.

```bash
cd backend && .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
```

**Anywhere:** keep the server running and open a temporary public tunnel, for
example with [cloudflared](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)
(`brew install cloudflared`). It prints an `https://…trycloudflare.com` link to
share; the page switches to a secure socket (`wss://`) by itself.

```bash
cloudflared tunnel --url http://localhost:8000
```

Rooms live in memory, so restarting the server ends every game. A room closes
when both players leave it, or after 30 minutes with nobody connected. The
server holds at most 1000 rooms at once.

## Deploy

`Dockerfile` builds the frontend and runs FastAPI with it, and `render.yaml`
describes the service for [Render](https://render.com)'s free plan.

1. Sign in to Render with your GitHub account.
2. Choose **New → Blueprint**, pick this repository, and confirm the
   `betamatch` service. To host it closer to your players, change `region` in
   `render.yaml` before this step.
3. Wait for the first build. Render shows the app's address, something like
   `https://betamatch.onrender.com`: that's the link to share.

Every commit on `main` that changes the app deploys by itself; changes to the
README, docs, tests or scripts don't. Nothing runs the tests first, so run them
before you merge.

On the free plan:

- The server sleeps after 15 minutes without any traffic. The next visit wakes
  it, which takes about a minute.
- Sleeping, redeploying or a restart ends every game in progress. Players see a
  notice and go back to the lobby.
- Keep it to one instance: a second one wouldn't know the first one's rooms.

The image runs on any host that runs containers. It listens on `$PORT`, or
8000 if that isn't set:

```bash
docker build -t betamatch .
docker run -p 8000:8000 betamatch
```

## Photos

The photos keep their own licences. **Photo credits**, in the game, names every
author and links to the original. They were cropped and resized to fit the cards.
