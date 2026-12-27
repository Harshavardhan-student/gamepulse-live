import assert from 'node:assert/strict';
import http from 'node:http';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { WebSocket } from 'ws';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDb } from '../src/config/db.js';
import { DEMO_MATCH_ID, ensureDemoMatch } from '../src/game/demoMatch.js';
import { Ball } from '../src/models/Ball.js';
import { Match } from '../src/models/Match.js';
import { attachHub } from '../src/realtime/hub.js';
import { clearRecentBalls } from '../src/services/recentBalls.js';
import { createSimulator } from '../src/services/simulator.js';

// Safety check: these tests delete data, so refuse any other database.
if (!process.env.MONGO_URL?.endsWith('/gamepulse_test')) {
  throw new Error('Tests must run on the gamepulse_test database');
}

let server;
let hub;
let simulator;
let fans = [];

before(async () => {
  await connectDB();
  await Ball.init();
  await ensureDemoMatch();
  server = http.createServer(createApp());
  hub = attachHub(server);
  server.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
});

beforeEach(async () => {
  await Ball.deleteMany({});
  clearRecentBalls();
  simulator = createSimulator(DEMO_MATCH_ID);
});

afterEach(() => {
  for (const fan of fans) fan.socket.terminate();
  fans = [];
});

after(async () => {
  hub.close();
  server.close();
  await Promise.all([Ball.deleteMany({}), Match.deleteMany({})]);
  await disconnectDb();
});

function connectFan(query) {
  const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/ws?${query}`);
  const fan = { socket, seqs: [] };
  socket.on('message', (data) => fan.seqs.push(JSON.parse(data).seq));
  fan.closed = new Promise((resolve) => socket.on('close', resolve));
  fans.push(fan);
  return fan;
}

async function bowlMany(count) {
  for (let i = 0; i < count; i += 1) await simulator.bowl();
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

async function expectSeqs(fan, expected) {
  const deadline = Date.now() + 2000;
  while (fan.seqs.length < expected.length && Date.now() < deadline) await sleep(5);
  await sleep(30); // give any wrong extra message time to arrive
  assert.deepEqual(fan.seqs, expected);
}

test('every fan gets every ball in order', async () => {
  const everyone = range(1, 20).map(() => connectFan('matchId=demo&since=0'));
  await bowlMany(10);
  for (const fan of everyone) await expectSeqs(fan, range(1, 10));
});

test('a returning fan gets the missed balls, then live ones', async () => {
  await bowlMany(8);
  const fan = connectFan('matchId=demo&since=3');
  await expectSeqs(fan, range(4, 8));
  await bowlMany(2);
  await expectSeqs(fan, range(4, 10));
});

test('balls bowled during catch-up are not lost, repeated or out of order', async () => {
  await bowlMany(100);
  const bowling = bowlMany(60);
  const joining = [];
  for (let i = 0; i < 15; i += 1) {
    joining.push(connectFan('matchId=demo&since=0'));
    await sleep(3);
  }
  await bowling;
  for (const fan of joining) await expectSeqs(fan, range(1, 160));
});

test('without since, a fan gets only new balls', async () => {
  await bowlMany(5);
  const fan = connectFan('matchId=demo');
  await sleep(100);
  await bowlMany(2);
  await expectSeqs(fan, [6, 7]);
});

test('a since ahead of the match still gets live balls', async () => {
  await bowlMany(3);
  const fan = connectFan('matchId=demo&since=9999');
  await sleep(100);
  await bowlMany(1);
  await expectSeqs(fan, [4]);
});

test('bad requests are closed with a clear code', async () => {
  assert.equal(await connectFan('matchId=nope&since=0').closed, 4404);
  assert.equal(await connectFan('matchId=demo&since=abc').closed, 4400);
});
test('catch-up joins the database and live balls when memory is short', async () => {
  await bowlMany(20);
  clearRecentBalls(); // like a restart
  await bowlMany(5); // memory now has only 21 to 25
  const fan = connectFan('matchId=demo&since=10');
  await expectSeqs(fan, range(11, 25));
  const recentFan = connectFan('matchId=demo&since=22');
  await expectSeqs(recentFan, range(23, 25));
});
