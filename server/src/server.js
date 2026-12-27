import http from 'node:http';
import { attachHub } from './realtime/hub.js';
import { createApp } from './app.js';
import { connectDB, disconnectDb } from './config/db.js';
import { env } from './config/env.js';
import { DEMO_MATCH_ID, ensureDemoMatch } from './game/demoMatch.js';
import { Ball } from './models/Ball.js';
import { getSimulator } from './services/simulator.js';

async function start() {
  await connectDB();
  await Ball.init(); // make sure the unique seq index exists before the first ball
  await ensureDemoMatch();

  const simulator = getSimulator(DEMO_MATCH_ID);
  const server = http.createServer(createApp());
  const hub = attachHub(server);

  server.listen(env.port, () => {
    console.log(`API running at http://localhost:${env.port}`);
    simulator.start();
  });

   async function shutdown() {
    server.close();
    await simulator.stop();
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