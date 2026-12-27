// Usage: npm run load-test -- [server url] [number of clients]
// For two servers, separate them with a comma: http://localhost:4000,http://localhost:4001
import { WebSocket } from 'ws';

const baseUrls = (process.argv[2] ?? 'http://localhost:4000').split(',');
const clientCount = Number(process.argv[3] ?? 50);
const RUN_MS = 20_000;
const OFFLINE_MS = 6_000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function connect(client) {
  const url = new URL('/ws', client.baseUrl);
  url.protocol = url.protocol.replace('http', 'ws');
  url.search = new URLSearchParams({ matchId: 'demo', since: client.lastSeq });

  client.socket = new WebSocket(url);
  client.socket.on('message', (data) => {
    const message = JSON.parse(data);
    if (message.type !== 'ball') return;

    if (message.seq !== client.lastSeq + 1) client.mistakes += 1;
    client.lastSeq = message.seq;
    client.received += 1;
    if (client.isLive) client.delays.push(Date.now() - Date.parse(message.bowledAt));
  });

  return new Promise((resolve, reject) => {
    client.socket.once('open', resolve);
    client.socket.once('error', reject);
  });
}

async function run() {
  const res = await fetch(new URL('/api/matches', baseUrls[0]));
  const { matches } = await res.json();
  const startSeq = matches.find((match) => match.id === 'demo').lastSeq;

  const clients = Array.from({ length: clientCount }, (_, i) => ({
    baseUrl: baseUrls[i % baseUrls.length], // share the clients between the servers
    lastSeq: startSeq, received: 0, mistakes: 0, delays: [], isLive: true,
  }));
  await Promise.all(clients.map(connect));
  console.log(`${clientCount} clients connected, starting after ball ${startSeq}`);

  // One fan loses network for a while, then comes back.
  const dropped = clients[0];
  await sleep(RUN_MS / 3);
  dropped.isLive = false; // replayed balls are old, so do not time them
  dropped.socket.close();
  dropped.baseUrl = baseUrls.at(-1); // it may come back to another server
  const seqWhenDropped = dropped.lastSeq;
  await sleep(OFFLINE_MS);
  await connect(dropped);
  await sleep(RUN_MS - RUN_MS / 3 - OFFLINE_MS);

  for (const client of clients) client.socket.close();

  const delays = clients.flatMap((client) => client.delays).sort((a, b) => a - b);
  const finalSeqs = clients.map((client) => client.lastSeq);
  const mistakes = clients.reduce((total, client) => total + client.mistakes, 0);
  // Clients close one after another, so allow for a ball landing in between.
  const everyoneUpToDate = Math.max(...finalSeqs) - Math.min(...finalSeqs) <= 1;
  const slowest = delays.at(-1);

  console.log(`Balls received by each client: about ${clients[1].received}`);
  console.log(`Missed, repeated or out of order: ${mistakes}`);
  console.log(`Dropped fan: left at ${seqWhenDropped}, now at ${dropped.lastSeq}`);
  console.log(`Delay: middle ${delays[Math.floor(delays.length / 2)]} ms, slowest ${slowest} ms`);

  const passed = delays.length > 0 && mistakes === 0 && everyoneUpToDate && slowest < 1000;
  console.log(passed ? 'PASSED' : 'FAILED');
  process.exit(passed ? 0 : 1);
}

run().catch((err) => {
  console.error('Load test could not run:', err.message);
  process.exit(1);
});