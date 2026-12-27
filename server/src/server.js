import http from 'node:http';
import { attachHub } from './realtime/hub.js';
import { createApp } from './app.js';
import { connectDB, disconnectDb } from './config/db.js';
import { env } from './config/env.js';
import { DEMO_MATCH_ID, ensureDemoMatch } from './game/demoMatch.js';
import { Ball } from './models/Ball.js';
import { Prediction } from './models/Prediction.js';
import { ensureAdmin } from './services/admin.js';
import { startCleanup } from './services/cleanup.js';
import { startLiveCommentary } from './services/liveCommentary.js';
import { startPredictionScoring } from './services/predictionScoring.js';
import { loadRecentBalls } from './services/recentBalls.js';
import { getSimulator } from './services/simulator.js';
import { startWicketAlerts } from './services/wicketAlerts.js';

async function start() {
  await connectDB();
  // Make sure the unique indexes exist before the first ball or prediction.
  await Promise.all([Ball.init(), Prediction.init()]);
  await ensureDemoMatch();
  await loadRecentBalls(DEMO_MATCH_ID);
  if (env.adminEmail) await ensureAdmin(env.adminEmail, env.adminPassword);

  const simulator = getSimulator(DEMO_MATCH_ID);
  const server = http.createServer(createApp());
  const hub = attachHub(server);
  const stopScoring = startPredictionScoring(DEMO_MATCH_ID);
  const stopLiveCommentary = startLiveCommentary(DEMO_MATCH_ID, hub.hasViewers);
  const stopWicketAlerts = startWicketAlerts(DEMO_MATCH_ID);
  const stopCleanup = startCleanup(DEMO_MATCH_ID);

  server.listen(env.port, () => {
    console.log(`API running at http://localhost:${env.port}`);
    simulator.start();
  });

   async function shutdown() {
    server.close();
    stopCleanup();
    await simulator.stop();
    await stopScoring();
    await stopLiveCommentary();
    await stopWicketAlerts();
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