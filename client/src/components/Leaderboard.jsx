import { useEffect, useState } from 'react';
import { MATCH_PATH, api } from '../api.js';
import { useAuth } from '../hooks/useAuth.jsx';

// `live` is the top 10 sent after each over. The full list is loaded first,
// so a fan outside the top 10 can still find themselves.
export function Leaderboard({ live }) {
  const { user } = useAuth();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    const abort = new AbortController();
    api(`${MATCH_PATH}/leaderboard`, { signal: abort.signal })
      .then(({ leaderboard }) => {
        setRows(leaderboard);
        setError(null);
      })
      .catch((err) => { if (err.name !== 'AbortError') setError(err.message); });
    return () => abort.abort();
  }, []);

  const top = live ?? rows?.slice(0, 10);
  const me = rows?.find((row) => row.userId === user?.id);
  const isInTop = top?.some((row) => row.userId === user?.id);

  return (
    <>
      <h2>Leaderboard</h2>
      <p className="hint">Updates after every over.</p>
      {error && !top && <p className="error" role="alert">{error}</p>}
      {!top && !error && <p className="empty">Loading the leaderboard…</p>}
      {top?.length === 0 && <p className="empty">No predictions yet. Make one and lead the table.</p>}
      {top?.length > 0 && (
        <table className="leaders">
          <thead>
            <tr>
              <th scope="col">Rank</th><th scope="col">Fan</th>
              <th scope="col">Correct</th><th scope="col">Points</th>
            </tr>
          </thead>
          <tbody>
            {top.map((row) => <Row key={row.userId} row={row} isMe={row.userId === user?.id} />)}
            {me && !isInTop && <Row row={me} isMe />}
          </tbody>
        </table>
      )}
    </>
  );
}

function Row({ row, isMe }) {
  return (
    <tr className={isMe ? 'me' : undefined}>
      <td>{row.rank}</td>
      <th scope="row">{row.name}{isMe && ' (you)'}</th>
      <td>{row.correct} of {row.predictions}</td>
      <td><strong>{row.points}</strong></td>
    </tr>
  );
}
