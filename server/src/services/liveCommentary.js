import { env } from '../config/env.js';
import { isGroundedLine, toBallFacts } from '../game/commentary.js';
import { Ball } from '../models/Ball.js';
import { AI_MODELS, askAi } from './ai.js';
import { setRecentCommentary } from './recentBalls.js';
import { matchEvents } from './simulator.js';

// Free plan: a few fresh lines a day, so "Ask the match" keeps most requests.
const MAX_FRESH_PER_DAY = 30;
const FRESH_GAP_MS = 2 * 60 * 1000;

const SYSTEM = `You are a popular TV cricket commentator, live on air. You receive JSON with the facts of one moment.
Say one line, at most 25 words, with real excitement and natural spoken sentences. Say the player's full name.
Tell the event first, then what it means for the team. Never read out the facts like a list.
Use only these facts. Copy names and numbers exactly, and write numbers as digits. Do not calculate anything.
Never mention anything that is not in the facts: the type of shot or delivery, where the ball went, fielders,
the crowd, the umpire, a player's own score, records, milestones or earlier balls.`;

const SCHEMA = {
  type: 'object',
  properties: { line: { type: 'string' } },
  required: ['line'],
  additionalProperties: false,
};

const isBigMoment = (ball) => Boolean(ball.wicket || ball.inningsOver);

// Every ball already has a line. This replaces some with a fresh AI one, a
// moment later. Balls never wait for it. Returns a function that stops it.
export function startLiveCommentary(matchId, hasViewers, everyBall = env.aiEveryBall) {
  let busy = null; // the line being written now
  let lastFreshAt = 0;
  let day = '';
  let countToday = 0;

  function shouldWrite(ball) {
    if (ball.matchId !== matchId || busy || !hasViewers(matchId)) return false;
    if (everyBall) return true;
    if (!isBigMoment(ball) || Date.now() - lastFreshAt < FRESH_GAP_MS) return false;

    const today = new Date().toISOString().slice(0, 10);
    if (today !== day) [day, countToday] = [today, 0];
    return countToday < MAX_FRESH_PER_DAY;
  }

  async function write(ball) {
    const { line } = await askAi({
      models: AI_MODELS.commentary,
      system: SYSTEM,
      input: toBallFacts(ball),
      schema: SCHEMA,
      maxTokens: 1000,
      timeoutMs: 5000,
      effort: 'medium',
    });
    if (!isGroundedLine(line, ball)) return; // keep the line it already has

    const commentary = line.trim();
    await Ball.updateOne({ matchId, seq: ball.seq }, { commentary });
    setRecentCommentary(matchId, ball.seq, commentary);
    matchEvents.emit('message', matchId, { type: 'commentary', seq: ball.seq, commentary });
  }

  function onBall(ball) {
    if (!shouldWrite(ball)) return;
    lastFreshAt = Date.now();
    countToday += 1;
    busy = write(ball)
      .catch((err) => console.warn('No fresh commentary:', err.message))
      .finally(() => { busy = null; });
  }

  matchEvents.on('ball', onBall);
  return async function stop() {
    matchEvents.off('ball', onBall);
    await busy;
  };
}
