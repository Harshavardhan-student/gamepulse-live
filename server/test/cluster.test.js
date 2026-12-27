// Starts two real servers that share one database and one Redis.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { after, afterEach, before, test } from 'node:test';
import mongoose from 'mongoose';
import { createClient } from 'redis';
import { WebSocket } from 'ws';
import { connectDB, disconnectDb } from '../src/config/db.js';
import { Ball } from '../src/models/Ball.js';
import { User } from '../src/models/User.js';
import { createToken } from '../src/utils/token.js';

// Safety check: these tests delete data, so refuse any other database.
if (!process.env.MONGO_URL?.endsWith('/gamepulse_test')) {
  throw new Error('Tests must run on the gamepulse_test database');
}

const PORTS = [4871, 4872];
const redis = createClient({ url: process.env.TEST_REDIS_URL, socket: { reconnectStrategy: false } });
redis.on('error', () => {});

let servers = [];
let fans = [];
let tokens;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(check, what, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return;
    await sleep(25);
  }
  assert.fail(`Waited too long for: ${what}`);
}

function startServer(port) {
  const child = spawn(process.execPath, ['src/server.js'], {
    env: { ...process.env, PORT: port, REDIS_URL: process.env.TEST_REDIS_URL, GROQ_API_KEY: '' },
  });
  const server = { port, child, log: '' };
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (text) => { server.log += text; });
  server.isLeader = () => server.log.lastIndexOf('now the leader') >= 0 && child.exitCode === null;
  server.exited = new Promise((resolve) => child.once('exit', resolve));
  servers.push(server);
  return server;
}

function connectFan(port) {
  const fan = { seqs: [], messages: [] };
  fan.socket = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`);
  fan.socket.on('message', (data) => {
    const message = JSON.parse(data);
    if (message.type === 'ball') fan.seqs.push(message.seq);
    else fan.messages.push(message);
  });
  fans.push(fan);
  return fan;
}

async function sendChat(port, token, text) {
  const res = await fetch(`http://127.0.0.1:${port}/api/matches/demo/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ text }),
  });
  return res.status;
}

function assertNoGaps({ seqs }) {
  assert.deepEqual(seqs, seqs.map((_, i) => i + 1));
}

before(async () => {
  await redis.connect().catch(() => {
    throw new Error('Redis is not running. Start it with: docker compose up -d');
  });
  await redis.del('gamepulse:leader:demo');
  await connectDB();
  await mongoose.connection.dropDatabase();
  await User.init();
  const users = await User.create(['asha', 'ravi'].map((name) => (
    { name, email: `${name}@example.com`, passwordHash: 'unused' }
  )));
  tokens = users.map(createToken);

  for (const port of PORTS) startServer(port);
  await waitFor(() => servers.every((s) => s.log.includes('API running')), 'both servers');
});

afterEach(() => {
  for (const fan of fans) fan.socket.terminate();
  fans = [];
});

after(async () => {
  for (const { child } of servers) child.kill('SIGTERM');
  await Promise.all(servers.map((server) => server.exited));
  await mongoose.connection.dropDatabase();
  await disconnectDb();
  redis.destroy();
});

test('fans on both servers see the same balls, from one leader', async () => {
  const [first, second] = PORTS.map(connectFan);
  await waitFor(() => first.seqs.length >= 3 && second.seqs.length >= 3, '3 balls on both');
  assertNoGaps(first);
  assertNoGaps(second);
  assert.equal(servers.filter((server) => server.isLeader()).length, 1);

  const balls = await Ball.find().sort({ seq: 1 }).lean();
  const gaps = balls.slice(1).map((ball, i) => ball.bowledAt - balls[i].bowledAt);
  assert.ok(Math.min(...gaps) > 2000, 'two servers must not bowl twice as fast');
});

test('chat crosses servers, and the limit counts both together', async () => {
  const [first, second] = PORTS.map(connectFan);
  await waitFor(() => first.seqs.length > 0 && second.seqs.length > 0, 'both fans to connect');

  assert.equal(await sendChat(PORTS[0], tokens[0], 'Hello from server one'), 201);
  const isHere = (fan) => fan.messages.some((m) => m.message?.text === 'Hello from server one');
  await waitFor(() => isHere(first) && isHere(second), 'the message on both', 1000);

  const statuses = [];
  for (let i = 0; i < 6; i += 1) statuses.push(await sendChat(PORTS[i % 2], tokens[1], `Great over ${i}`));
  assert.deepEqual(statuses, [201, 201, 201, 201, 201, 429]);
});

test('if the leader crashes, the other server takes over without losing a ball', async () => {
  const leader = servers.find((server) => server.isLeader());
  const other = servers.find((server) => server !== leader);
  const fan = connectFan(other.port);
  await waitFor(() => fan.seqs.length > 0, 'the fan to connect');

  leader.child.kill('SIGKILL');
  const seqAtCrash = fan.seqs.at(-1);
  await waitFor(() => fan.seqs.at(-1) >= seqAtCrash + 3, '3 more balls');
  assert.ok(other.isLeader());
  assertNoGaps(fan);
});
