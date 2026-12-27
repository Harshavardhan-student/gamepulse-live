import { WebSocket, WebSocketServer } from 'ws';
import { Ball, toBallMessage } from '../models/Ball.js';
import { Match } from '../models/Match.js';
import { findLastBall } from '../services/matchState.js';
import { getNewestBall, getRecentBallsSince } from '../services/recentBalls.js';
import { matchEvents } from '../services/matchEvents.js';

const HEARTBEAT_MS = 30_000;
const MAX_UNSENT_BYTES = 1_000_000;

// Close codes 4000-4999 are free for apps to use.
const BAD_REQUEST = 4400;
const NOT_FOUND = 4404;

export function attachHub(server) {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
  const rooms = new Map(); // matchId -> Set of clients

  function join(client) {
    if (!rooms.has(client.matchId)) rooms.set(client.matchId, new Set());
    rooms.get(client.matchId).add(client);
  }

  function leave(client) {
    const room = rooms.get(client.matchId);
    room?.delete(client);
    if (room?.size === 0) rooms.delete(client.matchId);
  }

  wss.on('connection', async (socket, req) => {
    socket.isAlive = true;
    socket.on('pong', () => { socket.isAlive = true; });
    socket.on('error', () => socket.terminate());

    try {
      await connect(socket, new URL(req.url, 'http://localhost').searchParams);
    } catch (err) {
      console.error('WebSocket setup failed:', err.message);
      socket.close(1011, 'Something went wrong');
    }
  });

  async function connect(socket, params) {
    const matchId = params.get('matchId') ?? '';
    const since = readSince(params.get('since'));
    if (since === undefined) {
      return socket.close(BAD_REQUEST, 'since must be a whole number, 0 or more');
    }
    // Balls in memory prove the match exists, so skip the database.
    if (!getNewestBall(matchId) && !(await Match.exists({ _id: matchId }))) {
      return socket.close(NOT_FOUND, 'Match not found');
    }

    // Join before reading the database. Balls bowled from now on wait in
    // `waiting`, so none can slip through while old balls are being sent.
    const client = { socket, matchId, lastSeq: 0, waiting: [] };
    socket.on('close', () => leave(client));
    if (socket.readyState !== WebSocket.OPEN) return;
    join(client);

    const newest = getNewestBall(matchId) ?? (await findLastBall(matchId));
    const newestSeq = newest?.seq ?? 0;
    client.lastSeq = since === null ? newestSeq : Math.min(since, newestSeq);

    await sendMissedBalls(client);

    for (const { ball, text } of client.waiting) sendBall(client, ball, text);
    client.waiting = null; // caught up: balls now go straight through
  }

  async function sendMissedBalls(client) {
    const { socket, matchId, lastSeq } = client;

    const recentBalls = getRecentBallsSince(matchId, lastSeq);
    if (recentBalls) {
      for (const ball of recentBalls) sendBall(client, ball, JSON.stringify(ball));
      return;
    }

    const cursor = Ball.find({ matchId, seq: { $gt: lastSeq } })
      .sort({ seq: 1 })
      .lean()
      .cursor();

    for await (const ball of cursor) {
      if (socket.readyState !== WebSocket.OPEN) return;
      const text = JSON.stringify(toBallMessage(ball));
      // Wait for each write, so a slow phone never fills our memory.
      await new Promise((resolve) => socket.send(text, resolve));
      client.lastSeq = ball.seq;
    }
  }

  function sendBall(client, ball, text) {
    if (ball.seq <= client.lastSeq) return; // already sent during catch-up
    if (send(client.socket, text)) client.lastSeq = ball.seq;
  }

  function send(socket, text) {
    if (socket.readyState !== WebSocket.OPEN) return false;

    // Too far behind: disconnect. The app reconnects with its last seq.
    if (socket.bufferedAmount > MAX_UNSENT_BYTES) {
      socket.terminate();
      return false;
    }

    socket.send(text);
    return true;
  }

  function onBall(ball) {
    const text = JSON.stringify(ball); // once, not once per fan
    for (const client of rooms.get(ball.matchId) ?? []) {
      if (client.waiting) client.waiting.push({ ball, text });
      else sendBall(client, ball, text);
    }
  }

  // Everything that is not a ball, such as a new leaderboard.
  function onMessage(matchId, message) {
    const text = JSON.stringify(message);
    for (const client of rooms.get(matchId) ?? []) send(client.socket, text);
  }

  matchEvents.on('ball', onBall);
  matchEvents.on('message', onMessage);

  // Finds connections that died silently, such as a phone in a tunnel.
  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (!socket.isAlive) {
        socket.terminate();
        continue;
      }
      socket.isAlive = false;
      socket.ping();
    }
  }, HEARTBEAT_MS);

  function close() {
    matchEvents.off('ball', onBall);
    matchEvents.off('message', onMessage);
    clearInterval(heartbeat);
    for (const socket of wss.clients) socket.close(1001, 'Server restarting');
    wss.close();
  }

  const hasViewers = (matchId) => rooms.has(matchId);

  return { close, hasViewers };
}

// null means "not given", undefined means "not valid".
function readSince(value) {
  if (value === null) return null;
  const since = Number(value);
  return Number.isSafeInteger(since) && since >= 0 ? since : undefined;
}