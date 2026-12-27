# Architecture

## Diagram

```mermaid
flowchart LR
  subgraph Phone or laptop
    App[React app]
    SW[Service worker: offline and alerts]
  end
  App -- REST --> A[Server A: leader]
  App -- WebSocket --> A
  App -- REST + WebSocket --> B[Server B]
  A <-- live events --> R[(Redis)]
  B <-- live events --> R
  A --> M[(MongoDB)]
  B --> M
  A -- facts only --> G[Groq AI]
  B -- facts only --> G
  A -- wicket --> P[Google, Apple, Mozilla push]
  P --> SW
```

The live site runs one server, without Redis. Redis is only needed for two or more servers.

## The life of one ball

1. The simulator works out the next ball from the current score.
2. The ball is **saved in MongoDB** with the next `seq`.
3. The server sends it to its own fans over WebSocket, and to other servers through Redis.
4. Afterwards, and never delaying the ball: predictions are scored at the end of the over, wicket alerts are sent, and the AI may write a fresh line or an innings summary.

### Coming back after a lost connection

1. The app reconnects with the last `seq` it saw: `/ws?matchId=demo&since=120`.
2. The server puts the fan in the live group first, and holds new balls for them.
3. It sends balls 121 onwards from memory, or from MongoDB if they are older.
4. Then it sends the held balls, and skips any already sent. So nothing is lost, repeated or out of order.

### Two servers

- One server holds a 4 second lease in Redis and renews it every second. It is the **leader**, and it alone bowls and does the background work.
- If it crashes, the lease ends and another server takes over from the last stored ball.
- Each server passes on balls strictly as 1, 2, 3. If one is missing, it reads it from MongoDB.
- If Redis is down, the leader carries on and the others read new balls from MongoDB every few seconds.

## Data model

| Collection | Main fields | Rules kept by the database |
|---|---|---|
| `users` | email, name, passwordHash, role (`fan` or `admin`) | Unique email |
| `matches` | name, oversPerInnings, teams and players | |
| `balls` | matchId, **seq**, round, innings, over, striker, bowler, runs, extras, wicket, score after the ball, commentary | Unique `matchId + seq` |
| `predictions` | matchId, round, innings, over, userId, bucket, status (`open`, `scored`, `void`), points | Unique for each fan and over |
| `chatmessages` | matchId, userId, name, text | |
| `inningssummaries` | matchId, round, innings, title, text, highlights, writtenByAi | Unique for each innings. Deleted after 1 day |
| `pushsubscriptions` | endpoint, keys, matchId, userId, expiresAt | Unique endpoint. Deleted when it expires |
| `settings` | the server's push keys | |

- **`seq`** counts every ball and never resets. **`round`** counts how many times the match has started again.
- Totals are not stored twice. The scorecard is worked out from the balls, and the leaderboard from the predictions, so they cannot disagree.

## Trade-offs

| Choice | Why | What it costs |
|---|---|---|
| Save a ball before sending it | A crash never loses a ball that fans saw | A few milliseconds for each ball |
| Work out scores from balls | One source of truth, and a restart is safe | More work, so the latest scorecard is kept in memory |
| Redis pub/sub, not a stored queue | Simple and fast. MongoDB already has every ball | A chat message sent during a Redis failure does not reach fans on other servers live. They see it when they reload |
| One leader | No double bowling or double alerts | About 5 seconds without balls if it crashes |
| WebSocket without a library | Full control over replay and slow phones | We wrote reconnecting and heartbeats ourselves |
| Ready-made commentary, with AI for big moments | Instant, free and always correct | Less variety. `AI_COMMENTARY=every-ball` uses AI for each ball on a paid plan |
| Groq free plan | Fast and free | About 100 requests a day for each model |
| Strict checks on AI text | A wrong number or winner is worse than plain text | Some good AI text is also refused |
| If the AI is down, chat uses only a word filter | Chat keeps working | Clever abuse could get through during that time |
| Login kept in the browser's local storage | Simple across two web addresses | A script injected into the page could read it. React escapes all text, and logins end after 7 days |
| Keep the newest 5,000 balls | Fits the free database | A fan away for more than about 3.5 hours does not get every ball |

## Keeping the AI honest

1. **Code does the sums.** The AI receives finished facts, never raw data to add up.
2. **User text is only data.** Prompts say never to follow instructions inside a question or chat message.
3. **Answers must fit a fixed shape** (a JSON schema).
4. **Code checks the text.** Every number must be in the facts. Commentary and summaries are also checked for invented details, and summaries for names and winners.
5. **There is always a fallback** that does not need the AI.

## Security

- Passwords are hashed with bcrypt. Roles are read from the database on the server, never trusted from the app.
- Limits on wrong passwords, AI questions and chat messages.
- Alerts are sent only to the real push services, so nobody can make the server call another address.
- Secrets are only in environment variables. `.env` is ignored by Git.
