import { useState } from 'react';
import { MATCH_PATH } from '../api.js';
import { useAuth } from '../hooks/useAuth.jsx';

// Only admins see this. The server checks the role again, so hiding the
// button is for tidiness and not for security.
export function BowlButton() {
  const { user, request } = useAuth();
  const [isBowling, setBowling] = useState(false);
  const [error, setError] = useState(null);

  if (user?.role !== 'admin') return null;

  async function bowl() {
    setBowling(true);
    setError(null);
    try {
      // The ball reaches everyone, including us, through the live feed.
      await request(`${MATCH_PATH}/simulate`, { method: 'POST' });
    } catch (err) {
      setError(err.message);
    } finally {
      setBowling(false);
    }
  }

  return (
    <div className="action-row">
      <button type="button" disabled={isBowling} onClick={bowl}>Bowl a ball</button>
      <small>Admin only. Every fan sees it at once</small>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
