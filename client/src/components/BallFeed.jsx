import { groupByOver, plural } from '../lib/match.js';
import { BallBadge } from './BallBadge.jsx';

export function BallFeed({ balls }) {
  if (balls.length === 0) return <p className="empty">Loading the latest balls…</p>;

  return (
    <section aria-label="Ball by ball">
      {groupByOver(balls).map((over) => (
        <section key={over.key} className="over">
          <h3>
            Over {over.over}
            <span>
              {over.team} · {plural(over.runs, 'run')}
              {over.wickets > 0 && `, ${plural(over.wickets, 'wicket')}`}
            </span>
          </h3>
          <ol>
            {over.balls.map((ball) => (
              <li key={ball.seq} className={ball.wicket ? 'ball ball-wicket' : 'ball'}>
                <span className="ball-label">{ball.label}</span>
                <BallBadge ball={ball} />
                <div>
                  <p>{ball.commentary ?? `${ball.bowler} to ${ball.striker}`}</p>
                  {ball.result && <p className="result">{ball.result}</p>}
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </section>
  );
}
