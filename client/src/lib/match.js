// Pure helpers that turn balls into what the screen shows.

const MAX_BALLS = 150;

// Adds new balls in seq order, without repeats, and keeps the newest ones.
export function addBalls(balls, incoming) {
  const lastSeq = balls.at(-1)?.seq ?? 0;
  const added = incoming.filter((ball) => ball.seq > lastSeq);
  return added.length > 0 ? [...balls, ...added].slice(-MAX_BALLS) : balls;
}

export function setCommentary(balls, seq, commentary) {
  return balls.map((ball) => (ball.seq === seq ? { ...ball, commentary } : ball));
}

const EXTRA_BADGES = { wide: 'Wd', noball: 'Nb', bye: 'B', legbye: 'Lb' };
const EXTRA_NAMES = { wide: 'Wide', noball: 'No-ball', bye: 'Bye', legbye: 'Leg bye' };

// What a ball looks like: short text, a colour name, and words for screen readers.
export function ballBadge(ball) {
  if (ball.wicket) return { text: 'W', tone: 'wicket', label: `Wicket, ${ball.wicket.kind}` };
  if (ball.extras) {
    const { kind } = ball.extras;
    return { text: EXTRA_BADGES[kind], tone: 'extra', label: EXTRA_NAMES[kind] };
  }
  if (ball.batRuns === 6) return { text: '6', tone: 'six', label: 'Six' };
  if (ball.batRuns === 4) return { text: '4', tone: 'four', label: 'Four' };
  if (ball.batRuns === 0) return { text: '0', tone: 'dot', label: 'No run' };
  return { text: String(ball.batRuns), tone: 'run', label: plural(ball.batRuns, 'run') };
}

export function plural(count, word) {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

// Newest over first, and the newest ball first inside each over.
export function groupByOver(balls) {
  const overs = [];
  for (const ball of balls) {
    const key = `${ball.round}-${ball.innings}-${ball.over}`;
    if (overs.at(-1)?.key !== key) {
      overs.push({
        key,
        innings: ball.innings,
        over: ball.over,
        team: ball.score.battingTeam,
        runs: 0,
        wickets: 0,
        balls: [],
      });
    }
    const over = overs.at(-1);
    over.runs += ball.runs;
    if (ball.wicket) over.wickets += 1;
    over.balls.unshift(ball);
  }
  return overs.reverse();
}

// The next over to start, or null in the last over of the match.
// The server has the same rule and always makes the final decision.
export function nextOver(lastBall, oversPerInnings) {
  if (!lastBall) return { round: 1, innings: 1, over: 1 };
  const { round, innings, over, inningsOver, result } = lastBall;

  if (result) return { round: round + 1, innings: 1, over: 1 };
  if (!inningsOver && over < oversPerInnings) return { round, innings, over: over + 1 };
  return innings === 1 ? { round, innings: 2, over: 1 } : null;
}

// "Need 25 from 29 balls", or null when nobody is chasing.
export function chaseText(score, oversPerInnings) {
  if (!score?.target || score.runs >= score.target) return null;
  const [overs, balls] = score.overs.split('.').map(Number);
  const ballsLeft = oversPerInnings * 6 - (overs * 6 + balls);
  if (ballsLeft === 0 || score.wickets === 10) return null;
  return `Need ${score.target - score.runs} from ${plural(ballsLeft, 'ball')}`;
}
