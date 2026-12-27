import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDb } from '../src/config/db.js';
import { DEMO_MATCH_ID, ensureDemoMatch } from '../src/game/demoMatch.js';
import { Ball } from '../src/models/Ball.js';
import { Match } from '../src/models/Match.js';
import { PushSubscription } from '../src/models/PushSubscription.js';
import { Setting } from '../src/models/Setting.js';
import { User } from '../src/models/User.js';
import { getLiveMatch } from '../src/services/liveMatch.js';
import { loadMatchState } from '../src/services/matchState.js';
import { clearRecentBalls } from '../src/services/recentBalls.js';
import { createSimulator } from '../src/services/simulator.js';
import { startWicketAlerts } from '../src/services/wicketAlerts.js';
import { createToken } from '../src/utils/token.js';

// Safety check: these tests delete data, so refuse any other database.
if (!process.env.MONGO_URL?.endsWith('/gamepulse_test')) {
  throw new Error('Tests must run on the gamepulse_test database');
}

const DOT = 0; // random() values that always give a dot ball...
const WICKET = 0.92; // ...or a wicket
const ADDRESS = 'https://fcm.googleapis.com/fcm/send/phone-1';
const keys = { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) };

let server;
let token;
let simulator;
let roll;
let sent;
let send;

const everything = [Ball, PushSubscription, Setting, User];

before(async () => {
  await connectDB();
  await Promise.all([Ball.init(), PushSubscription.init(), User.init()]);
  await ensureDemoMatch();
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
});

beforeEach(async () => {
  await Promise.all([Ball, PushSubscription, User].map((model) => model.deleteMany({})));
  clearRecentBalls();
  roll = DOT;
  simulator = createSimulator(DEMO_MATCH_ID, () => roll);
  sent = [];
  // A stand-in, so tests never contact a real push service.
  send = async (subscription, text) => { sent.push({ ...subscription, alert: JSON.parse(text) }); };
  token = await addFan('asha');
});

after(async () => {
  server.close();
  await Promise.all([...everything, Match].map((model) => model.deleteMany({})));
  await disconnectDb();
});

async function addFan(name) {
  return createToken(await User.create({ name, email: `${name}@example.com`, passwordHash: 'unused' }));
}

async function call(method, path, body, as = token) {
  const res = await fetch(`http://127.0.0.1:${server.address().port}/api/matches/demo${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(as && { Authorization: `Bearer ${as}` }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

const turnOn = (endpoint = ADDRESS, as = token) =>
  call('POST', '/alerts', { subscription: { endpoint, keys } }, as);

test('the public key stays the same, and the private key is never sent', async () => {
  const first = await call('GET', '/alerts/key', undefined, null);
  const second = await call('GET', '/alerts/key', undefined, null);
  assert.deepEqual(Object.keys(first.body), ['publicKey']);
  assert.equal(first.body.publicKey, second.body.publicKey);
});

test('alerts need a login and a real push service address', async () => {
  assert.equal((await turnOn(ADDRESS, null)).status, 401);
  const bad = [
    'http://fcm.googleapis.com/x', 'https://localhost/x', 'https://169.254.169.254/x',
    'https://fcm.googleapis.com.evil.com/x', 'https://evilpush.apple.com/x',
    'https://fcm.googleapis.com:8443/x', 'nonsense', null, { $ne: null },
  ];
  for (const endpoint of bad) {
    assert.equal((await call('POST', '/alerts', { subscription: { endpoint, keys } })).status, 400, String(endpoint));
  }
  assert.equal((await call('POST', '/alerts', {})).status, 400);
  assert.equal(await PushSubscription.countDocuments(), 0);
});

test('a phone gets one alert per wicket, and none for other balls', async () => {
  await turnOn();
  await turnOn(); // twice on the same phone is still one alert
  const stop = startWicketAlerts(DEMO_MATCH_ID, send);
  await simulator.bowl();
  roll = WICKET;
  const ball = await simulator.bowl();
  await stop();

  assert.equal(sent.length, 1);
  assert.equal(sent[0].endpoint, ADDRESS);
  assert.equal(sent[0].alert.title, `WICKET! ${ball.wicket.batter} is out`);
  assert.match(sent[0].alert.body, /Mumbai Monsoons are 0\/1 after 0\.2 overs/);
});

test('alerts stop after 30 minutes, or when the fan turns them off', async () => {
  const { body } = await turnOn();
  const minutes = (Date.parse(body.expiresAt) - Date.now()) / 60_000;
  assert.ok(minutes > 29 && minutes <= 30);

  await PushSubscription.updateOne({}, { expiresAt: new Date(Date.now() - 1000) });
  const stop = startWicketAlerts(DEMO_MATCH_ID, send);
  roll = WICKET;
  await simulator.bowl();
  await stop();
  assert.equal(sent.length, 0);

  await turnOn();
  await call('DELETE', '/alerts', { endpoint: ADDRESS }, await addFan('ravi'));
  assert.equal(await PushSubscription.countDocuments(), 1); // not Ravi's to delete
  await call('DELETE', '/alerts', { endpoint: ADDRESS });
  assert.equal(await PushSubscription.countDocuments(), 0);
});

test('a phone that is gone is forgotten, and others still get the alert', async () => {
  await turnOn();
  await turnOn('https://web.push.apple.com/phone-2');
  const stop = startWicketAlerts(DEMO_MATCH_ID, async (subscription, text) => {
    if (subscription.endpoint === ADDRESS) throw Object.assign(new Error('gone'), { statusCode: 410 });
    return send(subscription, text);
  });
  roll = WICKET;
  await simulator.bowl();
  await stop();
  assert.equal(sent.length, 1);
  assert.deepEqual((await PushSubscription.find()).map((s) => s.endpoint), ['https://web.push.apple.com/phone-2']);
});

test('balls never wait for slow alerts', async () => {
  await turnOn();
  let finish;
  const stop = startWicketAlerts(DEMO_MATCH_ID, () => new Promise((resolve) => { finish = resolve; }));
  roll = WICKET;
  await simulator.bowl();
  await simulator.bowl();
  assert.equal(await Ball.countDocuments(), 2);
  while (!finish) await new Promise((resolve) => setTimeout(resolve, 5));
  finish();
  await stop();
});

test('the scorecard from memory is the same as from the database', async () => {
  const match = await Match.findById(DEMO_MATCH_ID).lean();
  const random = createSimulator(DEMO_MATCH_ID);
  for (let i = 0; i < 200; i += 1) await random.bowl(); // past the end of the first match
  const live = await getLiveMatch(match);
  const stored = await loadMatchState(match);
  assert.deepEqual(live.state, stored.state);
  assert.equal(live.lastSeq, stored.lastSeq);
  assert.equal(await getLiveMatch(match), live); // worked out only once
});
