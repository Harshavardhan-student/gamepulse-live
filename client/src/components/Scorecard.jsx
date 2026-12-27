import { useEffect, useState } from 'react';
import { MATCH_PATH, api } from '../api.js';

// Loads only while it is open, and again after each over.
export function Scorecard({ lastBall }) {
  const [isOpen, setOpen] = useState(false);
  const [innings, setInnings] = useState(null);
  const [error, setError] = useState(null);
  const overKey = lastBall && `${lastBall.round}-${lastBall.innings}-${lastBall.over}`;

  useEffect(() => {
    if (!isOpen) return undefined;
    const abort = new AbortController();
    api(MATCH_PATH, { signal: abort.signal })
      .then(({ scorecard }) => {
        setInnings(scorecard.innings);
        setError(null);
      })
      .catch((err) => { if (err.name !== 'AbortError') setError(err.message); });
    return () => abort.abort();
  }, [isOpen, overKey]);

  return (
    <details className="scorecard" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Full scorecard</summary>
      {error && <p className="error" role="alert">{error}</p>}
      {!innings && !error && <p className="empty">Loading the scorecard…</p>}
      {innings?.map((team) => <InningsTables key={team.number} team={team} />)}
      {innings && <p className="hint">Updates after each over.</p>}
    </details>
  );
}

function InningsTables({ team }) {
  const isAtCrease = (name) => name === team.striker || name === team.nonStriker;
  const batters = team.batters.filter((b) => b.out || b.balls > 0 || isAtCrease(b.name));
  const bowlers = team.bowlers.filter((b) => b.overs !== '0.0' || b.runs > 0);

  return (
    <>
      <h3>{team.battingTeam} <span>{team.runs}/{team.wickets} ({team.overs})</span></h3>
      <table>
        <thead>
          <tr><th scope="col">Batter</th><th scope="col">Runs</th><th scope="col">Balls</th><th scope="col">4s</th><th scope="col">6s</th></tr>
        </thead>
        <tbody>
          {batters.map((b) => (
            <tr key={b.name}>
              <th scope="row">{b.name}<small>{b.out ?? 'not out'}</small></th>
              <td><strong>{b.runs}</strong></td><td>{b.balls}</td><td>{b.fours}</td><td>{b.sixes}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {bowlers.length > 0 && (
        <table>
          <thead>
            <tr><th scope="col">Bowler</th><th scope="col">Overs</th><th scope="col">Runs</th><th scope="col">Wkts</th></tr>
          </thead>
          <tbody>
            {bowlers.map((b) => (
              <tr key={b.name}>
                <th scope="row">{b.name}</th>
                <td>{b.overs}</td><td>{b.runs}</td><td><strong>{b.wickets}</strong></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
