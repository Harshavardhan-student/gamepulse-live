import { ballBadge } from '../lib/match.js';

export function BallBadge({ ball }) {
  const { text, tone, label } = ballBadge(ball);
  return (
    <span className={`badge badge-${tone}`}>
      <span aria-hidden="true">{text}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}
