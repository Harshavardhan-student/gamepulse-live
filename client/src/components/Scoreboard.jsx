import { ballBadge, chaseText, groupByOver, plural } from '../lib/match.js';
import { BallBadge } from './BallBadge.jsx';

// Digits on separate plates, like a hand-turned scoreboard at a small ground.
function Plates({ text }) {
  return [...text].map((char, index) =>
    char === '/' ? (
      <span key={index} className="slash">/</span>
    ) : (
      <span key={`${index}-${char}`} className="plate">{char}</span>
    ),
  );
}

export function Scoreboard({ match, balls }) {
  const lastBall = balls.at(-1);
  const score = lastBall?.score ?? match.score;
  const innings = lastBall?.innings ?? match.innings;
  const result = lastBall ? lastBall.result : match.result;
  const thisOver = groupByOver(balls)[0];

  if (!score) {
    return <section className="board"><p>The first ball is on its way.</p></section>;
  }

  const total = `${score.runs}/${score.wickets}`;
  const note = result ?? chaseText(score, match.oversPerInnings) ?? `Run rate ${score.runRate.toFixed(2)}`;

  return (
    <section className="board" aria-label="Score">
      <div className="board-main">
        <div>
          <h2>{score.battingTeam}</h2>
          <p className="board-overs">
            {score.overs} of {match.oversPerInnings} overs
            <span>{innings === 1 ? '1st innings' : `Target ${score.target}`}</span>
          </p>
        </div>
        <p className="plates" aria-hidden="true"><Plates text={total} /></p>
        <p className="sr-only">{score.runs} for {score.wickets}</p>
      </div>

      <div className="board-foot">
        <p className={result ? 'result' : undefined}>{note}</p>
        {thisOver && (
          <ol className="this-over" aria-label={`Over ${thisOver.over}, ${plural(thisOver.runs, 'run')} so far`}>
            {thisOver.balls.toReversed().map((ball) => (
              <li key={ball.seq}><BallBadge ball={ball} /></li>
            ))}
          </ol>
        )}
      </div>

      {/* Read out only big moments. Every ball would never stop talking. */}
      <p className="sr-only" aria-live="polite">
        {lastBall && ['wicket', 'six', 'four'].includes(ballBadge(lastBall).tone) &&
          `${lastBall.commentary ?? ballBadge(lastBall).label}`}
        {result}
      </p>
    </section>
  );
}
