import { EventEmitter } from 'node:events';
import { commentaryFor } from '../game/commentary.js';
import { randomBall } from '../game/randomBall.js';
import {
  applyBall,
  createMatchState,
  isLegal,
  nextDelivery,
  summariseInnings,
} from '../game/scoring.js';
import { Ball, toBallMessage } from '../models/Ball.js';
import { Match } from '../models/Match.js';
import { loadMatchState } from './matchState.js';

const BALL_INTERVAL_MS = 2500;

// "ball" is sent after each ball is stored: (ball)
// "message" is anything else fans should see live: (matchId, message)
export const matchEvents = new EventEmitter();

const simulators = new Map();

export function getSimulator(matchId) {
  if (!simulators.has(matchId)) simulators.set(matchId, createSimulator(matchId));
  return simulators.get(matchId);
}

export function createSimulator(matchId, random = Math.random) {
  let current = null; // { match, state, lastSeq }
  let queue = Promise.resolve();
  let timer = null;
  let running = false;

  async function bowlNext() {
    if (!current) {
      const match = await Match.findById(matchId).lean();
      if (!match) throw new Error(`Match not found: ${matchId}`);
      const { state, lastSeq } = await loadMatchState(match);
      current = { match, state, lastSeq };
    }

    const { match, lastSeq } = current;
    // The match is over, so loop: start a new round.
    const state = current.state.result
      ? createMatchState(match, current.state.round + 1)
      : current.state;

    const place = nextDelivery(state);
    const outcome = randomBall(place.striker, random);
    const nextState = applyBall(state, { ...place, ...outcome });

    const ball = {
      matchId,
      seq: lastSeq + 1,
      round: state.round,
      ...place,
      ...outcome,
      legal: isLegal(outcome.extras),
      runs: outcome.batRuns + (outcome.extras?.runs ?? 0),
      score: summariseInnings(nextState.innings[place.innings - 1]),
      inningsOver:
        nextState.innings.length > state.innings.length || nextState.result !== null,
      result: nextState.result,
    };
    ball.commentary = commentaryFor(ball);

    let stored;
    try {
      stored = await Ball.create(ball);
    } catch (err) {
      current = null; // reload from the database before the next ball
      throw err;
    }

    current = { match, state: nextState, lastSeq: ball.seq };
    const message = toBallMessage(stored.toObject());
    matchEvents.emit('ball', message);
    return message;
  }

  // Balls go through a queue, so two calls can never take the same seq.
  function bowl() {
    const result = queue.then(bowlNext);
    queue = result.catch(() => {});
    return result;
  }

  async function tick() {
    const startedAt = Date.now();
    try {
      await bowl();
    } catch (err) {
      console.error('Simulator could not bowl:', err.message);
    }
    if (!running) return;
    const elapsed = Date.now() - startedAt;
    timer = setTimeout(tick, Math.max(0, BALL_INTERVAL_MS - elapsed));
  }

  function start() {
    if (running) return;
    running = true;
    tick();
  }

  async function stop() {
    running = false;
    clearTimeout(timer);
    await queue; // let the ball being saved finish
  }

  return { bowl, start, stop };
}