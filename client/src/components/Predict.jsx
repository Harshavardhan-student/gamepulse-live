import { useCallback, useEffect, useState } from 'react';
import { MATCH_PATH } from '../api.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { nextOver, plural } from '../lib/match.js';

const BUCKETS = ['0-5', '6-10', '11+'];

const isSameOver = (a, b) =>
  a.round === b.round && a.innings === b.innings && a.over === b.over;

export function Predict({ lastBall, oversPerInnings, results }) {
  const { user, request, openSignUp } = useAuth();
  const [predictions, setPredictions] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      setPredictions((await request(`${MATCH_PATH}/predictions`)).predictions);
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  }, [user, request]);

  // Load now, and again each time an over is scored.
  useEffect(() => { load(); }, [load, results]);

  const open = lastBall && nextOver(lastBall, oversPerInnings);
  const mine = user ? predictions : null;
  const pick = open && mine?.find((prediction) => isSameOver(prediction, open));

  return (
    <>
      <h2>Predict the next over</h2>
      <p className="hint">10 points for the right range, 3 for the one beside it.</p>

      {!open && (
        <p className="notice">
          {lastBall
            ? 'This is the last over of the match. Predictions open again when it ends.'
            : 'Waiting for the first ball…'}
        </p>
      )}
      {open && pick && (
        <p className="notice" role="status">
          You picked <strong>{pick.bucket} runs</strong> for over {open.over}. Good luck!
        </p>
      )}
      {open && !pick && (
        <PredictForm
          key={`${open.round}-${open.innings}-${open.over}`}
          open={open}
          isLoggedIn={Boolean(user)}
          onLogIn={openSignUp}
          onSubmit={async (bucket) => {
            const { innings, over } = open;
            await request(`${MATCH_PATH}/predictions`, {
              method: 'POST',
              body: { innings, over, bucket },
            });
            await load();
          }}
        />
      )}

      <h3>Your predictions</h3>
      {user && error && <p className="error" role="alert">{error}</p>}
      {!user && <p className="empty">Log in to predict and earn points.</p>}
      {user && !mine && !error && <p className="empty">Loading your predictions…</p>}
      {mine?.length === 0 && <p className="empty">None yet. Your first pick will show here.</p>}
      {mine?.length > 0 && (
        <ul className="picks">
          {mine.map((prediction) => <Pick key={prediction.id} prediction={prediction} />)}
        </ul>
      )}
    </>
  );
}

function PredictForm({ open, isLoggedIn, onLogIn, onSubmit }) {
  const [bucket, setBucket] = useState(null);
  const [isSending, setSending] = useState(false);
  const [error, setError] = useState(null);

  async function submit(event) {
    event.preventDefault();
    if (!isLoggedIn) return onLogIn();
    setSending(true);
    setError(null);
    try {
      await onSubmit(bucket);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <fieldset className="buckets">
        <legend>
          Runs in over {open.over}{open.innings === 2 && open.over === 1 && ' of the 2nd innings'}
        </legend>
        {BUCKETS.map((value) => (
          <label key={value}>
            <input
              type="radio"
              name="bucket"
              value={value}
              checked={bucket === value}
              onChange={() => setBucket(value)}
            />
            <span>{value}</span>
          </label>
        ))}
      </fieldset>
      <button type="submit" className="primary" disabled={!bucket || isSending}>
        {isSending ? 'Saving…' : isLoggedIn ? 'Lock in my pick' : 'Log in to lock it in'}
      </button>
      {error && <p className="error" role="alert">{error}</p>}
      <p className="hint">Closes when the first ball of the over is bowled. You can't change a pick.</p>
    </form>
  );
}

function Pick({ prediction }) {
  const { innings, over, bucket, status, overRuns, points } = prediction;
  const outcome = {
    open: 'Waiting for the over',
    void: 'Over not bowled',
    scored: `Went for ${plural(overRuns, 'run')}`,
  }[status];

  return (
    <li>
      <div>
        <strong>{bucket} runs</strong>
        <small>Innings {innings}, over {over}. {outcome}</small>
      </div>
      {status === 'scored' && (
        <span className={`points points-${points}`}>{points > 0 ? `+${points}` : '0'}</span>
      )}
    </li>
  );
}
