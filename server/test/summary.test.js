import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { connectDB, disconnectDb } from '../src/config/db.js';
import { DEMO_MATCH_ID, ensureDemoMatch } from '../src/game/demoMatch.js';
import { wordsToDigits } from '../src/game/grounding.js';
import { checkSummary, describeEnd, findMoments } from '../src/game/inningsMoments.js';
import { applyBall, createMatchState } from '../src/game/scoring.js';
import { Ball } from '../src/models/Ball.js';
import { InningsSummary } from '../src/models/InningsSummary.js';
import { Match } from '../src/models/Match.js';
import { resetAiPauses } from '../src/services/ai.js';
import { getSummaries, startInningsSummaries } from '../src/services/inningsSummary.js';
import { matchEvents } from '../src/services/matchEvents.js';
import { clearRecentBalls } from '../src/services/recentBalls.js';
import { createSimulator } from '../src/services/simulator.js';

// Safety check: these tests delete data, so refuse any other database.
if (!process.env.MONGO_URL?.endsWith('/gamepulse_test')) {
  throw new Error('Tests must run on the gamepulse_test database');
}

const realFetch = globalThis.fetch;
let match;
let simulator;

before(async () => {
  await connectDB();
  await Promise.all([Ball.init(), InningsSummary.init()]);
  await ensureDemoMatch();
  match = await Match.findById(DEMO_MATCH_ID).lean();
});

beforeEach(async () => {
  await Promise.all([Ball.deleteMany({}), InningsSummary.deleteMany({})]);
  clearRecentBalls();
  resetAiPauses();
  simulator = createSimulator(DEMO_MATCH_ID);
});

afterEach(() => { globalThis.fetch = realFetch; });

after(async () => {
  await Promise.all([Ball, InningsSummary, Match].map((model) => model.deleteMany({})));
  await disconnectDb();
});

async function bowlUntil(isDone) {
  const balls = [];
  do balls.push(await simulator.bowl()); while (!isDone(balls.at(-1)));
  return balls;
}

// A stand-in for Groq, so tests are free and always give the same answer.
function mockAi(write) {
  globalThis.fetch = async (_url, { body }) => {
    const input = JSON.parse(JSON.parse(body).messages[1].content);
    return Response.json({ choices: [{ message: { content: JSON.stringify(write(input)) } }] });
  };
}

const copyFacts = ({ story, moments }) => ({
  text: story,
  highlights: moments.slice(-3).map(({ moment, fact }) => ({ moment, text: fact })),
});

test('moments are true, and there are always at least 3', async () => {
  for (let i = 0; i < 6; i += 1) {
    const balls = await bowlUntil((ball) => ball.inningsOver);
    const { round, innings: number, score } = balls.at(-1);
    const all = await Ball.find({ round }).sort({ seq: 1 }).lean();
    const state = all.reduce(applyBall, createMatchState(match, round));
    const innings = state.innings[number - 1];
    const moments = findMoments(innings, balls);

    assert.ok(moments.length >= 3);
    const topRuns = Math.max(...innings.batters.map((b) => b.runs));
    assert.match(moments[0], new RegExp(`made ${topRuns} run`));
    const perOver = Object.values(Object.groupBy(balls, (b) => b.over));
    const mostRuns = Math.max(...perOver.map((over) => over.reduce((sum, b) => sum + b.runs, 0)));
    assert.ok(moments.some((moment) => moment.includes(`went for ${mostRuns} run`)));
    assert.ok(describeEnd(state, innings).story.includes(`${score.runs}/${score.wickets} in ${score.overs.replace('.0', '')} overs`));
  }
});

test('AI text with a wrong number, name or winner is refused', () => {
  const facts = {
    story: 'Mumbai Monsoons finished on 88/9 in 10.0 overs. Hyderabad Hawks won by 4 wickets.',
    result: 'Hyderabad Hawks won by 4 wickets',
    moments: ['Arjun Salvi made 31 runs from 20 balls.', 'Ravi Teja took 3 wickets for 12 runs.', 'Over 6, bowled by Ravi Teja, went for 17 runs.'],
    names: ['Mumbai Monsoons', 'Hyderabad Hawks', 'Arjun Salvi', 'Ravi Teja'],
  };
  const good = {
    text: 'What a finish! Hyderabad Hawks won by 4 wickets.',
    highlights: [
      { moment: 1, text: 'Arjun Salvi lit it up with 31 runs from 20 balls!' },
      { moment: 2, text: 'Ravi Teja struck for 3 wickets.' },
      { moment: 3, text: 'Over 6 went for 17 runs.' },
    ],
  };
  const withFirst = (item) => ({ ...good, highlights: [item, ...good.highlights.slice(1)] });

  assert.equal(checkSummary(good, facts).highlights.length, 3);
  assert.equal(wordsToDigits('eight fours and a six for eleven'), '8 fours and a six for 11');
  const bad = {
    'a number from another moment': withFirst({ moment: 1, text: 'Arjun Salvi made 17 runs.' }),
    'a wrong number in words': withFirst({ moment: 1, text: 'Arjun Salvi hit two sixes in his 31.' }),
    'a name from another moment': withFirst({ moment: 1, text: 'Ravi Teja made 31 runs.' }),
    'an invented detail': withFirst({ moment: 1, text: 'Arjun Salvi pulled his way to 31 runs.' }),
    'the same moment twice': withFirst({ moment: 2, text: 'Ravi Teja took 3 wickets.' }),
    'a moment that does not exist': withFirst({ moment: 9, text: 'What a game.' }),
    'the wrong winner': { ...good, text: 'Mumbai Monsoons won by 4 wickets.' },
    'only 2 highlights': { ...good, highlights: good.highlights.slice(1) },
    nothing: null,
  };
  for (const [name, reply] of Object.entries(bad)) assert.equal(checkSummary(reply, facts), null, name);
  const firstInnings = { ...facts, result: null, story: 'Mumbai Monsoons finished on 88/9.' };
  assert.equal(checkSummary({ ...good, text: 'Mumbai Monsoons won.' }, firstInnings), null);
});

test('fans get one summary per innings, by AI when somebody is watching', async () => {
  mockAi(copyFacts);
  const sent = [];
  const onMessage = (_matchId, message) => { if (message.type === 'summary') sent.push(message.summary); };
  matchEvents.on('message', onMessage);
  const stop = startInningsSummaries(DEMO_MATCH_ID, () => true);
  const last = (await bowlUntil((ball) => ball.result)).at(-1);
  await stop();
  matchEvents.off('message', onMessage);

  assert.deepEqual(sent.map((s) => s.innings), [1, 2]);
  assert.ok(sent.every((s) => s.writtenByAi && s.highlights.length === 3));
  assert.equal(sent[1].title, last.result);
  assert.deepEqual(await getSummaries(DEMO_MATCH_ID), sent.reverse());
});

test('without viewers, or with a bad AI answer, the summary is plain facts', async () => {
  let calls = 0;
  mockAi(() => { calls += 1; return { text: 'They scored 999.', highlights: [] }; });
  for (const isWatched of [false, true]) {
    const stop = startInningsSummaries(DEMO_MATCH_ID, () => isWatched);
    await bowlUntil((ball) => ball.inningsOver);
    await stop();
    const [newest] = await getSummaries(DEMO_MATCH_ID, 1);
    assert.equal(newest.writtenByAi, false);
    assert.equal(newest.highlights.length, 3);
    assert.equal(calls, isWatched ? 1 : 0);
  }
});
