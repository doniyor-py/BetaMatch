# BetaMatch

A real-time guessing game for two players. You each get a secret character from
the same board of 24 original faces. Take turns asking yes/no questions, flip
down the faces each answer rules out, and be the first to guess who the other
player is hiding. A wrong guess loses.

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

Rooms live in memory, so restarting the server ends every game.

## Tests

```bash
cd backend && .venv/bin/pytest
cd frontend && npm test
```
