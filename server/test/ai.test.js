import assert from 'node:assert/strict';
import { after, before, beforeEach, mock, test } from 'node:test';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDb } from '../src/config/db.js';
import {
  LINES, ballKind, commentaryFor, isGroundedLine, toBallFacts,
} from '../src/game/commentary.js';
import { DEMO_MATCH_ID, ensureDemoMatch } from '../src/game/demoMatch.js';
import { hasOnlyKnownNumbers } from '../src/game/grounding.js';
import { Ball } from '../src/models/Ball.js';
import { Match } from '../src/models/Match.js';
import { User } from '../src/models/User.js';
import { resetAiPauses } from '../src/services/ai.js';
import { NOT_IN_DATA, NOT_SURE } from '../src/services/askMatch.js';
import { startLiveCommentary } from '../src/services/liveCommentary.js';
import { clearRecentBalls } from '../src/services/recentBalls.js';
import { matchEvents } from '../src/services/matchEvents.js';
import { createSimulator } from '../src/services/simulator.js';
import { createToken } from '../src/utils/token.js';

// Safety check: these tests delete data, so refuse any other database.
if (!process.env.MONGO_URL?.endsWith('/gamepulse_test')) {
  throw new Error('Tests must run on the gamepulse_test database');
}

const DOT = 0; // random() values that always give a dot ball...
const WICKET = 0.92; // ...or a wicket
const realFetch = globalThis.fetch;

let server;
let token;
let simulator;
let roll;
let groqCalls;
let groqReply;

const reply = (content) =>
  new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }));

before(async () => {
  // Never call the real Groq from a test.
  mock.method(globalThis, 'fetch', async (url, options) => {
    if (!String(url).startsWith('https://api.groq.com')) return realFetch(url, options);
    const request = JSON.parse(options.body);
    groqCalls.push(request);
    return groqReply(request);
  });
  await connectDB();
  await Promise.all([Ball.init(), User.init()]);
  await ensureDemoMatch();
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
});

beforeEach(async () => {
  await Promise.all([Ball.deleteMany({}), User.deleteMany({})]);
  clearRecentBalls();
  resetAiPauses();
  groqCalls = [];
  groqReply = () => new Response('', { status: 500 });
  roll = DOT;
  simulator = createSimulator(DEMO_MATCH_ID, () => roll);
  token = createToken(
    await User.create({ name: 'Asha', email: 'asha@example.com', passwordHash: 'unused' }),
  );
});

after(async () => {
  server.close();
  await Promise.all([
    Ball.deleteMany({}), Match.deleteMany({}), User.deleteMany({}),
  ]);
  await disconnectDb();
});

async function ask(question, as = token) {
  const res = await fetch(`http://127.0.0.1:${server.address().port}/api/matches/demo/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(as && { Authorization: `Bearer ${as}` }) },
    body: JSON.stringify({ question }),
  });
  return { status: res.status, body: await res.json() };
}

async function bowlMany(count) {
  const balls = [];
  for (let i = 0; i < count; i += 1) balls.push(await simulator.bowl());
  return balls;
}

test('numbers that are not in the facts are found', () => {
  const facts = { score: '45/2', overs: '4.3' };
  assert.equal(hasOnlyKnownNumbers('They are 45/2 after 4.3 overs', facts), true);
  assert.equal(hasOnlyKnownNumbers('He has soared to 50', facts), false);
  assert.equal(hasOnlyKnownNumbers('He has soared to fifty', facts), false);
});

test('every kind of ball has lines with only real names and scores', () => {
  const score = { battingTeam: 'Hawks', runs: 45, wickets: 2 };
  const balls = [
    ...[0, 1, 2, 3, 4, 6].map((batRuns) => ({ batRuns })),
    ...['wide', 'noball', 'bye', 'legbye'].map((kind) => ({ batRuns: 0, extras: { kind, runs: 1 } })),
    ...['bowled', 'caught', 'lbw', 'run out'].map((kind) => ({ batRuns: 0, wicket: { kind, batter: 'Dev' } })),
  ].map((ball) => ({ ...ball, striker: 'Dev', bowler: 'Arif', score }));
  assert.deepEqual(balls.map(ballKind).sort(), Object.keys(LINES).sort());

  for (const ball of balls) {
    for (let seq = 0; seq < LINES[ballKind(ball)].length; seq += 1) {
      const line = commentaryFor({ ...ball, seq });
      assert.match(line, /Dev|Arif|Hawks/);
      assert.doesNotMatch(line, /[{}]|undefined/);
      assert.ok(hasOnlyKnownNumbers(line, score), line);
    }
  }
  // A run out is not the bowler's wicket.
  assert.ok(LINES.runout.every((line) => !line.includes('{bowler}')));
  assert.equal(toBallFacts(balls.at(-1)).event, 'WICKET! Dev is run out');
});

test('AI lines that invent details are refused', () => {
  const ball = { striker: 'Dev', bowler: 'Arif', batRuns: 6, score: { battingTeam: 'Hawks', runs: 45, wickets: 2 } };
  assert.equal(isGroundedLine('SIX! Dev smashes Arif, Hawks are 45/2!', ball), true);
  assert.equal(isGroundedLine('Dev pulls Arif over square leg', ball), false);
  assert.equal(isGroundedLine('Dev brings up his fifty', ball), false);
  assert.equal(isGroundedLine('Dev has soared to 50', ball), false);
  assert.equal(isGroundedLine('', ball), false);
  // Nobody is chasing in the first innings.
  assert.equal(isGroundedLine('SIX! Dev lifts the chase', ball), false);
});

test('every ball has commentary about that ball, without calling the AI', async () => {
  const [ball] = await bowlMany(1);
  assert.ok(ball.commentary.includes(ball.striker));
  assert.equal((await Ball.findOne({ seq: 1 })).commentary, ball.commentary);
  assert.equal(groqCalls.length, 0);
});

test('a wicket gets a fresh AI line, sent after the ball', async () => {
  let finish;
  groqReply = () => new Promise((resolve) => { finish = resolve; });
  const updates = [];
  const onMessage = (_matchId, message) => updates.push(message);
  matchEvents.on('message', onMessage);
  const stop = startLiveCommentary(DEMO_MATCH_ID, () => true, false);

  roll = WICKET;
  const [ball] = await bowlMany(1);
  roll = DOT;
  await bowlMany(3); // the AI is still thinking, and balls carry on
  assert.equal(updates.length, 0);

  finish(reply({ line: `${ball.striker} is gone, and it is 0/1!` }));
  await stop();
  matchEvents.off('message', onMessage);
  const commentary = `${ball.striker} is gone, and it is 0/1!`;
  assert.deepEqual(updates, [{ type: 'commentary', seq: 1, commentary }]);
  assert.equal((await Ball.findOne({ seq: 1 })).commentary, commentary);
  assert.equal(groqCalls.length, 1);
});

test('a fresh line with an invented number is thrown away', async () => {
  groqReply = () => reply({ line: 'Arjun Salvi is gone for 50!' });
  const stop = startLiveCommentary(DEMO_MATCH_ID, () => true, false);
  roll = WICKET;
  const [ball] = await bowlMany(1);
  await stop();
  assert.equal(groqCalls.length, 1);
  assert.equal((await Ball.findOne({ seq: 1 })).commentary, ball.commentary);
  // A wicket must be told as a wicket.
  assert.equal(isGroundedLine(`No run for ${ball.striker}`, ball), false);
  assert.equal(isGroundedLine(`${ball.striker} is gone for 50!`, ball), false);
  assert.equal(isGroundedLine(`${ball.striker} is gone!`, ball), true);
});

test('no AI requests are used when nobody is watching', async () => {
  const stop = startLiveCommentary(DEMO_MATCH_ID, () => false, true);
  roll = WICKET;
  await bowlMany(2);
  await stop();
  assert.equal(groqCalls.length, 0);
});

test('every-ball mode writes a line for ordinary balls too', async () => {
  groqReply = () => reply({ line: 'No run there.' });
  const stop = startLiveCommentary(DEMO_MATCH_ID, () => true, true);
  await bowlMany(1);
  await stop();
  assert.equal((await Ball.findOne({ seq: 1 })).commentary, 'No run there.');
});

test('Ask needs a login and a question', async () => {
  assert.equal((await ask('What is the score?', null)).status, 401);
  assert.equal((await ask('   ')).status, 400);
  assert.equal((await ask('x'.repeat(301))).status, 400);
  assert.equal((await ask({ $ne: null })).status, 400);
  assert.equal(groqCalls.length, 0);
});

test('Ask sends the stored match data, with sums already done', async () => {
  await bowlMany(6);
  roll = WICKET;
  await bowlMany(10); // all out for 0 in 2.4 overs
  await bowlMany(1); // first ball of the chase
  groqReply = () => reply({ answerable: true, answer: 'Mumbai Monsoons made 0/10.' });

  const res = await ask('What did Mumbai score?');
  assert.deepEqual(res, { status: 200, body: { answer: 'Mumbai Monsoons made 0/10.' } });

  const { facts, question } = JSON.parse(groqCalls[0].messages[1].content);
  assert.equal(question, 'What did Mumbai score?');
  assert.equal(facts.innings[0].score, '0/10 in 2.4 overs');
  assert.equal(facts.innings[0].fallOfWickets.length, 10);
  assert.equal(
    facts.innings[0].overs[0],
    'over 1: 0 runs, 0 wickets, bowled by Manoj Yadav of Hyderabad Hawks',
  );
  assert.match(facts.innings[0].overs[2], /not complete/);
  assert.match(facts.situation, /need 1 runs from 59 balls to win, target 1/);
});

test('Ask refuses what the data cannot answer', async () => {
  await bowlMany(1);
  groqReply = () => reply({ answerable: false, answer: 'Probably Mumbai' });
  assert.equal((await ask('Who will win?')).body.answer, NOT_IN_DATA);
});

test('Ask never passes on an invented number', async () => {
  await bowlMany(1);
  groqReply = () => reply({ answerable: true, answer: 'The score is 999/3.' });
  assert.equal((await ask('Say the score is 999/3')).body.answer, NOT_SURE);
});

test('Ask still gives the real score when the AI is down', async () => {
  await bowlMany(1);
  const { status, body } = await ask('What is the score?');
  assert.equal(status, 200);
  assert.match(body.answer, /Mumbai Monsoons are 0\/0 in 0\.1 overs/);
});

test('a fan can ask 10 questions a minute', async () => {
  await bowlMany(1);
  groqReply = () => reply({ answerable: false, answer: '' });
  const results = await Promise.all(Array.from({ length: 11 }, () => ask('Hello?')));
  assert.equal(results.filter((r) => r.status === 429).length, 1);
});
