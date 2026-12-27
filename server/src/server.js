import http from 'node:http';
import { attachHub } from './realtime/hub.js';
import { createApp } from './app.js';
import { connectDB, disconnectDb } from './config/db.js';
import { env } from './config/env.js';
import { DEMO_MATCH_ID, ensureDemoMatch } from './game/demoMatch.js';
import { Ball } from './models/Ball.js';
import { InningsSummary } from './models/InningsSummary.js';
import { Prediction } from './models/Prediction.js';
import { ensureAdmin } from './services/admin.js';
import { startCleanup } from './services/cleanup.js';
import { startInningsSummaries } from './services/inningsSummary.js';
import { startLeaderElection } from './services/leader.js';
import { startLiveCommentary } from './services/liveCommentary.js';
import { startPredictionScoring } from './services/predictionScoring.js';
import { loadRecentBalls } from './services/recentBalls.js';
import { closeRedis } from './services/redis.js';
import { startRelay } from './services/relay.js';
import { getSimulator } from './services/simulator.js';
import { startWicketAlerts } from './services/wicketAlerts.js';

// Bowling, and everything that must happen only once for each ball.
function startJobs(hasViewers) {
  const simulator = getSimulator(DEMO_MATCH_ID);
  const stops = [
    startPredictionScoring(DEMO_MATCH_ID),
    startLiveCommentary(DEMO_MATCH_ID, hasViewers),
    startInningsSummaries(DEMO_MATCH_ID, hasViewers),
    startWicketAlerts(DEMO_MATCH_ID),
    startCleanup(DEMO_MATCH_ID),
  ];
  simulator.start();

  return async function stop() {
    await simulator.stop();
    await Promise.all(stops.map((stopJob) => stopJob()));
  };
}

async function start() {
  await connectDB();
  // Make sure the unique indexes exist before the first ball or prediction.
  await Promise.all([Ball.init(), Prediction.init(), InningsSummary.init()]);
  await ensureDemoMatch();
  await loadRecentBalls(DEMO_MATCH_ID);
  if (env.adminEmail) await ensureAdmin(env.adminEmail, env.adminPassword);

  const server = http.createServer(createApp());
  const hub = attachHub(server);
  await new Promise((resolve) => server.listen(env.port, resolve));
  console.log(`API running at http://localhost:${env.port}`);

  // With Redis, servers share live events and choose one leader to do the jobs.
  // Without it, this is the only server, so it does them itself.
  const stopRelay = env.redisUrl ? startRelay() : () => {};
  const stopWork = env.redisUrl
    ? startLeaderElection(DEMO_MATCH_ID, hub.hasViewers, startJobs)
    : startJobs(hub.hasViewers);

  async function shutdown() {
    server.close();
    await stopWork();
    stopRelay();
    closeRedis();
    hub.close();
    await disconnectDb();
    process.exit(0);
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('Could not start the server:', err.message);
  process.exit(1);
});