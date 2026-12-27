import { useEffect, useState } from 'react';
import { MATCH_PATH, api } from '../api.js';
import { readSaved, save } from '../lib/storage.js';

// Loads the full scorecard now and after each over, and keeps a copy on the
// phone so that it can be read without internet.
export function useScorecard(lastBall, isLive) {
  const [scorecard, setScorecard] = useState(() => readSaved('scorecard'));
  const [error, setError] = useState(null);
  const overKey = lastBall && `${lastBall.round}-${lastBall.innings}-${lastBall.over}`;

  useEffect(() => {
    if (!isLive || !overKey) return undefined;
    const abort = new AbortController();
    api(MATCH_PATH, { signal: abort.signal })
      .then((data) => {
        setScorecard(data.scorecard);
        save('scorecard', data.scorecard);
        setError(null);
      })
      .catch((err) => { if (err.name !== 'AbortError') setError(err.message); });
    return () => abort.abort();
  }, [isLive, overKey]);

  return { scorecard, error };
}
