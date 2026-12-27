import { useEffect, useState } from 'react';
import { useAuth } from '../hooks/useAuth.jsx';
import { canAlert, needsInstall, turnOffAlerts, turnOnAlerts } from '../lib/alerts.js';
import { readSaved, save } from '../lib/storage.js';
import { formatTime } from '../lib/time.js';

const isLater = (time) => Boolean(time) && Date.parse(time) > Date.now();

export function AlertsButton() {
  const { user, request, openSignUp } = useAuth();
  const [until, setUntil] = useState(() => readSaved('alertsUntil'));
  const [isBusy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const isOn = Boolean(user) && isLater(until);

  // Switch the button back when the 30 minutes are over.
  useEffect(() => {
    if (!isLater(until)) return undefined;
    const timer = setTimeout(() => setUntil(null), Date.parse(until) - Date.now());
    return () => clearTimeout(timer);
  }, [until]);

  async function toggle() {
    if (!user) return openSignUp();
    setBusy(true);
    setError(null);
    try {
      const next = isOn ? (await turnOffAlerts(request), null) : await turnOnAlerts(request);
      setUntil(next);
      save('alertsUntil', next);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (needsInstall) {
    return (
      <p className="action-row hint">
        For wicket alerts on iPhone, tap Share, then Add to Home Screen, and open GamePulse from there.
      </p>
    );
  }
  if (!canAlert) return null;

  return (
    <div className="action-row">
      <button type="button" aria-pressed={isOn} disabled={isBusy} onClick={toggle}>
        {isBusy && 'One moment…'}
        {!isBusy && (isOn ? 'Turn off wicket alerts' : 'Alert me when a wicket falls')}
      </button>
      <small>{isOn ? `On until ${formatTime(until)}` : 'For 30 minutes, even if this page is closed'}</small>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
