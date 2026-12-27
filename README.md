# GamePulse (Krikbuzz Live)

A live cricket match centre. Fans follow every ball, predict the next over, chat, and ask an AI about the match.
The match is simulated, so it is always live: a ball every 2.5 seconds, starting again when it ends.

- **Site:** https://gamepulse-live.onrender.com
- **API:** https://gamepulse-api-h92r.onrender.com/api/matches

The API is on a free plan. If it has been asleep, the first visit can take about a minute.

## Test logins

| Role | Email | Password |
|---|---|---|
| Fan | `ram@gmail.com` | `123456` |
| Admin | `sai@gmail.com` | `123456789123` |

The fan login is public on purpose, and only for testing. An admin also sees a **Bowl a ball** button on the Live screen, which uses `POST /api/matches/demo/simulate`.

## Feature status

| Feature | Status | How it works |
|---|---|---|
| Accounts and roles | Done | JWT login. Fan and admin roles, checked on the server |
| Live feed | Done | A ball every 2.5 seconds, with the score and scorecard |
| Realtime and replay | Done | WebSocket. After a lost connection, missed balls arrive in order |
| Predictions | Done | Runs in the next over: 10 points if right, 3 for the range beside it. Live leaderboard |
| Fan chat | Done | 5 messages in 10 seconds. AI moderation blocks abuse with `422` |
| AI commentary | Done | Every ball has a line. Big moments get a fresh AI line, within the free plan's limits |
| Ask the match | Done | Answers only from this match's data, and says so when it cannot |
| Phone screens | Done | Loading, empty and error states, keyboard use, light and dark |
| Good to have: two servers | Done, tested locally | Redis shares live events. If one crashes, the other takes over. The live site runs one server |
| Good to have: innings summary | Done | The AI retells each innings with 3 highlights |
| Bonus: wicket alerts | Done | Push notifications, even when the page is closed |
| Bonus: offline scorecard | Done | Install it. The last score opens without internet |
| Bonus: voice | Done | Ask by speaking, and hear the answer. Hidden in browsers without support |

[ARCHITECTURE.md](ARCHITECTURE.md) has the diagram, data model and trade-offs.

## Run it on your computer

You need Node 26 and Docker.

```bash
docker compose up -d
npm install --prefix server
npm install --prefix client
cp server/.env.example server/.env
```

In `server/.env`, set `JWT_SECRET` (make one with `openssl rand -hex 32`). `GROQ_API_KEY` is optional, but the AI features need it.

Then start each of these in its own terminal, and open http://localhost:5173:

```bash
npm run dev --prefix server
```

```bash
npm run dev --prefix client
```

For an admin, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `server/.env`, then run `npm run create-admin --prefix server`.

### Two servers together

Stop the server above first, because it would bowl in the same match. Then start each of these in its own terminal:

```bash
REDIS_URL=redis://127.0.0.1:6380 PORT=4001 npm run dev --prefix server
```

```bash
REDIS_URL=redis://127.0.0.1:6380 PORT=4002 npm run dev --prefix server
```

Test both with 50 fans, half on each:

```bash
npm run load-test --prefix server -- http://localhost:4001,http://localhost:4002 50
```

Stop the one that says "This server is now the leader", and the other carries on with the match.

## Tests

`docker compose up -d` must be running. The tests use their own database and never call the real AI.

```bash
npm test --prefix server
```

```bash
npm test --prefix client
```

They cover the API contract, cricket scoring, predictions, reconnecting, moderation, AI checks, alerts, offline use, and two real servers with a crash.

## API

Send `Authorization: Bearer <token>` where a login is needed. Errors look like `{ "error": "message" }`.

| Request | Login | Answer |
|---|---|---|
| `GET /api/health` | | `{ status: "ok" }` |
| `POST /api/auth/signup` `{ name, email, password }` | | `{ token, user }` |
| `POST /api/auth/login` `{ email, password }` | | `{ token, user }` |
| `GET /api/matches` | | `{ matches }`. The live match is `demo` |
| `GET /api/matches/:id` | | `{ match, scorecard }` |
| `GET /api/matches/:id/balls?since=<seq>` | | `{ balls }` after that `seq` |
| `POST /api/matches/:id/predictions` `{ innings, over, bucket }` | Fan | `201`, or `409` if the over is locked or already picked |
| `GET /api/matches/:id/predictions` | Fan | `{ nextOver, predictions }` |
| `GET /api/matches/:id/leaderboard` | | `{ leaderboard }` |
| `GET /api/matches/:id/chat` | | `{ messages }` |
| `POST /api/matches/:id/chat` `{ text }` | Fan | `201`, `422` if blocked, or `429` if too fast |
| `POST /api/matches/:id/ask` `{ question }` | Fan | `{ answer }` |
| `GET /api/matches/:id/summaries` | | `{ summaries }`, newest first |
| `GET /api/matches/:id/alerts/key` | | `{ publicKey }` |
| `POST`, `DELETE /api/matches/:id/alerts` | Fan | Wicket alerts on or off |
| `POST /api/matches/:id/simulate` | Admin | `{ ball }`, bowled immediately |

**WebSocket:** `/ws?matchId=demo&since=<seq>`. Each message has a `type`: `ball` (with an increasing `seq`), `commentary`, `leaderboard`, `chat` or `summary`.

## Folders

```
server/src/game        cricket rules and AI checks, with no database or network
server/src/services    bowling, scoring, AI, alerts, and working with other servers
server/src/realtime    the WebSocket hub
server/src/routes      the REST API
client/src/components  the screens
client/src/hooks       live data and login
client/src/sw.js       offline use and notifications
```

## Known limits

- The Groq free plan allows about 100 AI requests a day for each model. So the AI writes at most 20 commentary lines and 20 summaries a day, and only while someone is watching. The rest use ready-made text.
- Limits on wrong passwords and AI questions are counted by each server. The chat limit is shared.
- On iPhone, alerts work only after adding the site to the Home Screen.
- Voice depends on the browser, and the button is hidden where it is not supported.

## AI usage log

### AI inside the app

All through Groq. [server/src/services/ai.js](server/src/services/ai.js) is the only file that calls it.

| Feature | Model | If the AI is unavailable |
|---|---|---|
| Chat moderation | `gpt-oss-20b`, then `gpt-oss-safeguard-20b` | Word filter |
| Commentary | `gpt-oss-120b` | Ready-made line |
| Ask the match | `gpt-oss-120b`, then `gpt-oss-20b` | The current score |
| Innings summary | `gpt-oss-120b` | Plain facts from the data |
