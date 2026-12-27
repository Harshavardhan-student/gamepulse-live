import { catchUp } from './ballFeed.js';
import { matchEvents } from './matchEvents.js';
import { runScript } from './redis.js';
import { SERVER_ID } from './relay.js';

const CHECK_EVERY_MS = 1000;
const LEASE_MS = 4000; // a crashed leader is replaced after this long
const VIEWERS_MS = 5000;
const QUIET_MS = 4000; // a ball is due every 2.5 seconds
const SILENT_MS = 8000;

// Take the lead if nobody has it, or keep it if it is ours. Returns the leader,
// and whether any server has viewers.
const CLAIM = `
  if ARGV[3] == 'true' then redis.call('set', KEYS[2], '1', 'PX', ARGV[4]) end
  local leader = redis.call('get', KEYS[1])
  if not leader or leader == ARGV[1] then
    redis.call('set', KEYS[1], ARGV[1], 'PX', ARGV[2])
    leader = ARGV[1]
  end
  return { leader, redis.call('exists', KEYS[2]) }`;

const RELEASE = `
  if redis.call('get', KEYS[1]) == ARGV[1] then redis.call('del', KEYS[1]) end
  return 1`;

// Only one server, the leader, bowls and does the background work. `startJobs`
// starts that work and returns a function that stops it. Two leaders for a
// moment would be safe too: the database never accepts the same ball twice.
export function startLeaderElection(matchId, hasLocalViewers, startJobs) {
  const leaderKey = `gamepulse:leader:${matchId}`;
  const viewersKey = `gamepulse:viewers:${matchId}`;
  let stopJobs = null; // set while we are the leader
  let anyViewers = false;
  let lastBallAt = Date.now();
  let timer;
  let isStopped = false;

  const hasViewers = () => hasLocalViewers(matchId) || anyViewers;
  const quietFor = () => Date.now() - lastBallAt;
  const onBall = () => { lastBallAt = Date.now(); };

  async function shouldLead() {
    try {
      const [leader, viewers] = await runScript(
        CLAIM,
        [leaderKey, viewersKey],
        [SERVER_ID, LEASE_MS, hasLocalViewers(matchId), VIEWERS_MS],
      );
      anyViewers = viewers === 1;
      return leader === SERVER_ID;
    } catch {
      // Redis is down. The leader carries on, and another server
      // takes over only if the match has really stopped.
      return Boolean(stopJobs) || quietFor() > SILENT_MS;
    }
  }

  async function check() {
    if (!stopJobs && quietFor() > QUIET_MS) await catchUp(matchId);
    const lead = await shouldLead();

    if (lead && !stopJobs) {
      console.log('This server is now the leader');
      stopJobs = startJobs(hasViewers);
    } else if (!lead && stopJobs) {
      console.log('Another server is now the leader');
      await stopLeading();
    }
  }

  async function stopLeading() {
    const stop = stopJobs;
    stopJobs = null;
    await stop();
  }

  async function run() {
    await check().catch((err) => console.error('Leader check failed:', err.message));
    if (!isStopped) timer = setTimeout(() => { current = run(); }, CHECK_EVERY_MS);
  }

  matchEvents.on('ball', onBall);
  let current = run();

  return async function stop() {
    isStopped = true;
    clearTimeout(timer);
    await current;
    clearTimeout(timer);
    matchEvents.off('ball', onBall);
    if (!stopJobs) return;
    await stopLeading();
    // Hand over now, so the others do not wait for the lease to end.
    await runScript(RELEASE, [leaderKey], [SERVER_ID]).catch(() => {});
  };
}
