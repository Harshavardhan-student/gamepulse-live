import { Router } from 'express';
import { nextOver } from '../game/predictions.js';
import { toScorecard } from '../game/scoring.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { Ball, toBallMessage } from '../models/Ball.js';
import { Match } from '../models/Match.js';
import { getLiveMatch } from '../services/liveMatch.js';
import { getSummaries } from '../services/inningsSummary.js';
import { findLastBall } from '../services/matchState.js';
import { getNewestBall, getRecentBallsSince } from '../services/recentBalls.js';
import { getSimulator } from '../services/simulator.js';
import { alertsRouter } from './alerts.js';
import { askRouter } from './ask.js';
import { chatRouter } from './chat.js';
import { predictionsRouter } from './predictions.js';

export const matchesRouter = Router();

// Runs for every route that has :id, so unknown matches always return 404.
matchesRouter.param('id', async (req, res, next, id) => {
  const match = await Match.findById(id).lean();
  if (!match) throw new HttpError(404, 'Match not found');
  req.match = match;
  next();
});

function toMatchView(match, lastBall) {
  return {
    id: match._id,
    name: match.name,
    status: 'live',
    oversPerInnings: match.oversPerInnings,
    teams: match.teams.map(({ name, shortName }) => ({ name, shortName })),
    lastSeq: lastBall?.seq ?? 0,
    innings: lastBall?.innings ?? 1,
    score: lastBall?.score ?? null,
    result: lastBall?.result ?? null,
    nextOver: nextOver(lastBall, match.oversPerInnings),
  };
}

matchesRouter.get('/', async (req, res) => {
  const matches = await Match.find().lean();
  const views = await Promise.all(
    matches.map(async (match) =>
      toMatchView(match, getNewestBall(match._id) ?? (await findLastBall(match._id))),
    ),
  );
  res.json({ matches: views });
});

matchesRouter.get('/:id', async (req, res) => {
  const { state, balls } = await getLiveMatch(req.match);
  res.json({
    match: toMatchView(req.match, balls.at(-1)),
    scorecard: toScorecard(state),
  });
});

matchesRouter.get('/:id/balls', async (req, res) => {
  const since = Number(req.query.since ?? 0);
  if (!Number.isSafeInteger(since) || since < 0) {
    throw new HttpError(400, 'since must be a whole number, 0 or more');
  }

  const recentBalls = getRecentBallsSince(req.match._id, since);
  if (recentBalls) return res.json({ balls: recentBalls });

  const balls = await Ball.find({ matchId: req.match._id, seq: { $gt: since } })
    .sort({ seq: 1 })
    .lean();
  res.json({ balls: balls.map(toBallMessage) });
});

matchesRouter.get('/:id/summaries', async (req, res) => {
  res.json({ summaries: await getSummaries(req.match._id) });
});

matchesRouter.use('/:id', predictionsRouter);
matchesRouter.use('/:id', chatRouter);
matchesRouter.use('/:id', askRouter);
matchesRouter.use('/:id', alertsRouter);

// Bowls one ball immediately, on top of the automatic ones.
matchesRouter.post('/:id/simulate', requireAuth, requireRole('admin'), async (req, res) => {
  const ball = await getSimulator(req.match._id).bowl();
  res.json({ ball });
});