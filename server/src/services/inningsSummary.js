import { env } from '../config/env.js';
import { HIGHLIGHTS, checkSummary, describeEnd, findMoments } from '../game/inningsMoments.js';
import { applyBall, createMatchState } from '../game/scoring.js';
import { Ball } from '../models/Ball.js';
import { InningsSummary, toSummaryView } from '../models/InningsSummary.js';
import { Match } from '../models/Match.js';
import { AI_MODELS, askAi } from './ai.js';
import { matchEvents } from './matchEvents.js';

// Free plan: an innings ends every 3 minutes, so keep most requests for "Ask the match".
const MAX_AI_PER_DAY = 20;

const SYSTEM = `You are an excited TV cricket presenter. You receive JSON with "story", the end of an innings, and "moments", a numbered list of facts.
Write "text": 1 or 2 short, lively sentences that retell the story in your own words. If "result" is given, include it word for word.
If there is no result, the match is not over: say what the other team needs, and never say who won.
Then choose the 3 moments that mattered most and retell each one in your own words, as one full sentence of at most 18 words,
for example "Asha Roy lit up the innings with 40 runs from 22 balls!". Put its number in "moment".
Each text may use only the names and numbers of its own story or moment. Copy them exactly, and always write numbers as digits.
Do not calculate anything. Never add anything that is not there: the type of shot or delivery, fielders, the crowd,
pressure, records, or reasons why something happened.`;

const SCHEMA = {
  type: 'object',
  properties: {
    text: { type: 'string' },
    highlights: {
      type: 'array',
      items: {
        type: 'object',
        properties: { moment: { type: 'integer' }, text: { type: 'string' } },
        required: ['moment', 'text'],
        additionalProperties: false,
      },
    },
  },
  required: ['text', 'highlights'],
  additionalProperties: false,
};

async function writeWithAi(facts) {
  try {
    const reply = await askAi({
      models: AI_MODELS.commentary,
      system: SYSTEM,
      input: {
        story: facts.story,
        ...(facts.result && { result: facts.result }),
        moments: facts.moments.map((fact, i) => ({ moment: i + 1, fact })),
      },
      schema: SCHEMA,
      maxTokens: 2000,
      timeoutMs: 10_000,
      effort: 'medium',
    });
    const checked = checkSummary(reply, facts);
    if (!checked) console.warn('AI summary did not match the facts, so it was not used');
    return checked;
  } catch (err) {
    console.warn('No AI summary:', err.message);
    return null;
  }
}

// Without the AI, or if its text fails the check, the summary is the plain facts.
export async function summarise(match, ball, useAi) {
  const balls = await Ball.find({ matchId: match._id, round: ball.round, seq: { $lte: ball.seq } })
    .sort({ seq: 1 })
    .lean();
  const state = balls.reduce(applyBall, createMatchState(match, ball.round));
  const innings = state.innings[ball.innings - 1];

  const { title, story } = describeEnd(state, innings);
  const moments = findMoments(innings, balls.filter((b) => b.innings === ball.innings));
  const names = match.teams.flatMap((team) => [team.name, ...team.players]);
  const aiText = useAi ? await writeWithAi({ story, result: state.result, moments, names }) : null;

  return {
    round: ball.round,
    innings: ball.innings,
    title,
    ...(aiText ?? { text: story, highlights: moments.slice(0, HIGHLIGHTS) }),
    writtenByAi: Boolean(aiText),
  };
}

// The newest summaries, newest first.
export async function getSummaries(matchId, limit = 2) {
  const summaries = await InningsSummary.find({ matchId })
    .sort({ round: -1, innings: -1 })
    .limit(limit)
    .lean();
  return summaries.map(toSummaryView);
}

// Writes a summary after each innings. Returns a function that stops it.
export function startInningsSummaries(matchId, hasViewers) {
  let queue = Promise.resolve();
  let day = '';
  let countToday = 0;

  function mayUseAi() {
    if (!hasViewers(matchId)) return false;
    const today = new Date().toISOString().slice(0, 10);
    if (today !== day) [day, countToday] = [today, 0];
    countToday += 1;
    return env.aiEveryBall || countToday <= MAX_AI_PER_DAY;
  }

  async function write(ball) {
    const match = await Match.findById(matchId).lean();
    const summary = await summarise(match, ball, mayUseAi());
    const { round, innings } = summary;
    await InningsSummary.updateOne({ matchId, round, innings }, { $set: summary }, { upsert: true });
    matchEvents.emit('message', matchId, { type: 'summary', summary });
  }

  function onBall(ball) {
    if (ball.matchId !== matchId || !ball.inningsOver) return;
    queue = queue
      .then(() => write(ball))
      .catch((err) => console.error('Innings summary failed:', err.message));
  }

  matchEvents.on('ball', onBall);
  return async function stop() {
    matchEvents.off('ball', onBall);
    await queue;
  };
}
