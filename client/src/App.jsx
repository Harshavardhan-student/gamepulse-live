import { useState } from 'react';
import { AlertsButton } from './components/AlertsButton.jsx';
import { Ask } from './components/Ask.jsx';
import { AuthDialog } from './components/AuthDialog.jsx';
import { BallFeed } from './components/BallFeed.jsx';
import { BowlButton } from './components/BowlButton.jsx';
import { Chat } from './components/Chat.jsx';
import { Leaderboard } from './components/Leaderboard.jsx';
import { Predict } from './components/Predict.jsx';
import { Scoreboard } from './components/Scoreboard.jsx';
import { Scorecard } from './components/Scorecard.jsx';
import { Summary } from './components/Summary.jsx';
import { TabBar } from './components/TabBar.jsx';
import { useAuth } from './hooks/useAuth.jsx';
import { useLiveMatch } from './hooks/useLiveMatch.js';
import { useMediaQuery } from './hooks/useMediaQuery.js';
import { useScorecard } from './hooks/useScorecard.js';
import { formatTime } from './lib/time.js';

const TABS = ['live', 'predict', 'leaders', 'chat', 'ask'];

export function App() {
  const { status, loadError, match, balls, leaderboard, results, chat, summary, savedAt } = useLiveMatch();
  const [tab, setTab] = useState('live');
  const [answers, setAnswers] = useState([]); // kept here so changing tabs does not lose them
  const isWide = useMediaQuery('(min-width: 900px)');

  // Wide screens always show the live feed, so it does not need a tab.
  const tabs = isWide ? TABS.filter((name) => name !== 'live') : TABS;
  const current = tabs.includes(tab) ? tab : tabs[0];
  const lastBall = balls.at(-1);
  const { user } = useAuth();
  const { scorecard, error: scorecardError } = useScorecard(lastBall, status === 'live' && !savedAt);

  if (!match) return <Loading error={loadError} />;

  const live = (
    <>
      {savedAt && (
        <p className="notice" role="status">
          {loadError ? "You're offline. " : 'Connecting. '}
          This is the score saved at {formatTime(savedAt)}.
        </p>
      )}
      <BowlButton />
      <AlertsButton />
      <Summary summary={summary} round={lastBall?.round} />
      <Scorecard scorecard={scorecard} error={scorecardError} />
      <BallFeed balls={balls} />
    </>
  );

  return (
    <div className="app">
      <Header status={savedAt && loadError ? 'offline' : status} matchName={match.name} />
      <Scoreboard match={match} balls={balls} />
      {isWide && <main className="panel live-column">{live}</main>}
      <TabBar tabs={tabs} current={current} onChange={setTab} />
      <div className="panel" role={isWide ? 'region' : 'main'} aria-label={current} key={current}>
        {current === 'live' && live}
        {current === 'predict' && (
          <Predict
            key={user?.id} // start fresh for a different fan
            lastBall={lastBall}
            oversPerInnings={match.oversPerInnings}
            results={results}
          />
        )}
        {current === 'leaders' && <Leaderboard live={leaderboard} />}
        {current === 'chat' && <Chat messages={chat} />}
        {current === 'ask' && <Ask answers={answers} setAnswers={setAnswers} />}
      </div>
      <AuthDialog />
    </div>
  );
}

const STATUS_TEXT = { loading: 'Connecting', live: 'Live', reconnecting: 'Reconnecting', offline: 'Offline' };

function Header({ status, matchName }) {
  const { user, openLogIn, logOut } = useAuth();
  return (
    <header>
      <div>
        <h1>GamePulse</h1>
        <p>{matchName}</p>
      </div>
      <p className={`status status-${status}`} role="status">{STATUS_TEXT[status]}</p>
      {user ? (
        <button type="button" className="quiet" onClick={logOut}>Log out</button>
      ) : (
        <button type="button" className="quiet" onClick={openLogIn}>Log in</button>
      )}
    </header>
  );
}

function Loading({ error }) {
  return (
    <main className="loading">
      <h1>GamePulse</h1>
      <p role="status">{error ?? 'Getting the match ready…'}</p>
      <p className="hint">
        {error ? 'Trying again in a few seconds.' : 'If the server was asleep, this can take a minute.'}
      </p>
    </main>
  );
}
