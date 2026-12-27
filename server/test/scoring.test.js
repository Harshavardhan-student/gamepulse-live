import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBall } from '../src/game/randomBall.js';
import {
  applyBall,
  createMatchState,
  currentInnings,
  nextDelivery,
  runRate,
  summariseInnings,
} from '../src/game/scoring.js';

const players = (letter) => Array.from({ length: 11 }, (_, i) => `${letter}${i + 1}`);
const match = {
  oversPerInnings: 2,
  teams: [
    { name: 'Alpha', players: players('A') },
    { name: 'Beta', players: players('B') },
  ],
};

// Plays short codes: a number is runs off the bat, W is a wicket,
// wd is a wide, nb is a no-ball, b is a bye, lb is a leg bye.
const EXTRAS = { wd: 'wide', nb: 'noball', b: 'bye', lb: 'legbye' };

function play(codes, state = createMatchState(match, 1)) {
  for (const code of codes.split(' ')) {
    const place = nextDelivery(state);
    state = applyBall(state, {
      ...place,
      batRuns: Number(code) || 0,
      extras: EXTRAS[code] ? { kind: EXTRAS[code], runs: 1 } : null,
      wicket: code === 'W' ? { kind: 'bowled', batter: place.striker } : null,
    });
  }
  return state;
}

test('wides and no-balls add runs but do not count as legal balls', () => {
  const innings = currentInnings(play('1 wd nb 4'));
  const score = summariseInnings(innings);
  assert.equal(score.runs, 7);
  assert.equal(score.overs, '0.2');
  assert.equal(innings.extras, 2);
});

test('an over ends after six legal balls', () => {
  const state = play('0 0 wd 0 0 0 0');
  assert.equal(summariseInnings(currentInnings(state)).overs, '1.0');
  assert.equal(nextDelivery(state).over, 2);
  assert.equal(nextDelivery(state).label, '1.1');
});

test('run rate uses balls, not the overs text', () => {
  assert.equal(runRate(27, 27), 6); // 27 runs in 4.3 overs, not 27 / 4.3
  assert.equal(runRate(0, 0), 0);
});

test('strike changes on odd runs and at the end of an over', () => {
  assert.equal(currentInnings(play('1')).striker, 'A2');
  assert.equal(currentInnings(play('2')).striker, 'A1');
  assert.equal(currentInnings(play('wd')).striker, 'A1');
  assert.equal(currentInnings(play('lb')).striker, 'A2');
  assert.equal(currentInnings(play('0 0 0 0 0 0')).striker, 'A2');
  assert.equal(currentInnings(play('0 0 0 0 0 1')).striker, 'A1');
});

test('byes count for the team but not for the batter or bowler', () => {
  const innings = currentInnings(play('b'));
  assert.equal(innings.runs, 1);
  assert.equal(innings.batters[0].runs, 0);
  assert.equal(innings.batters[0].balls, 1);
  assert.equal(innings.bowlers[0].runs, 0);
});

test('a wicket brings in the next batter', () => {
  const innings = currentInnings(play('W'));
  assert.equal(innings.wickets, 1);
  assert.equal(innings.batters[0].out, 'bowled');
  assert.equal(innings.striker, 'A3');
  assert.equal(innings.bowlers[0].wickets, 1);
});

test('ten wickets end the innings', () => {
  const state = play('W W W W W W W W W W');
  assert.equal(state.innings[0].wickets, 10);
  assert.equal(state.innings.length, 2);
});

const FIRST_INNINGS = '1 1 1 1 1 1 0 0 0 0 0 0'; // 6 runs, so the target is 7

test('the chase stops as soon as the target is reached', () => {
  const state = play(`${FIRST_INNINGS} 4 4`);
  assert.equal(state.innings[1].target, 7);
  assert.equal(state.result, 'Beta won by 10 wickets');
});

test('a failed chase and a tie are described correctly', () => {
  const failed = play(`${FIRST_INNINGS} 4 1 0 0 0 0 0 0 0 0 0 0`);
  assert.equal(failed.result, 'Alpha won by 1 run');
  const tied = play(`${FIRST_INNINGS} 4 2 0 0 0 0 0 0 0 0 0 0`);
  assert.equal(tied.result, 'Match tied');
});

test('300 random matches always add up', () => {
  for (let i = 0; i < 300; i += 1) {
    let state = createMatchState(match, 1);
    while (!state.result) {
      const place = nextDelivery(state);
      state = applyBall(state, { ...place, ...randomBall(place.striker) });
    }
    for (const innings of state.innings) {
      const sum = (list, key) => list.reduce((total, item) => total + item[key], 0);
      assert.equal(sum(innings.batters, 'runs') + innings.extras, innings.runs);
      assert.equal(sum(innings.bowlers, 'legalBalls'), innings.legalBalls);
      assert.equal(innings.batters.filter((b) => b.out).length, innings.wickets);
      assert.ok(innings.legalBalls <= 12 && innings.wickets <= 10);
    }
  }
});