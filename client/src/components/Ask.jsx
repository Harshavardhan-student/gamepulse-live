import { useEffect, useRef } from 'react';
import { MATCH_PATH } from '../api.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { speak, stopSpeaking } from '../lib/voice.js';
import { Composer } from './Composer.jsx';

const SUGGESTIONS = [
  'What is the score?',
  'Who is the top scorer?',
  'Who has bowled best?',
  'Which over was the most expensive?',
];

export function Ask({ answers, setAnswers }) {
  const { user, request, openSignUp } = useAuth();
  const endRef = useRef(null);
  const isWaiting = answers.at(-1)?.status === 'waiting';

  useEffect(() => {
    if (answers.length > 0) endRef.current?.scrollIntoView({ block: 'end' });
  }, [answers]);

  useEffect(() => stopSpeaking, []); // be quiet when the fan leaves this tab

  // A spoken question also gets a spoken answer.
  async function ask(question, isSpoken = false) {
    stopSpeaking();
    const id = crypto.randomUUID();
    const update = (change) =>
      setAnswers((all) => all.map((item) => (item.id === id ? { ...item, ...change } : item)));

    setAnswers((all) => [...all, { id, question, status: 'waiting' }]);
    try {
      const { answer } = await request(`${MATCH_PATH}/ask`, { method: 'POST', body: { question } });
      update({ status: 'done', answer });
      if (isSpoken) speak(answer);
      return true;
    } catch (err) {
      update({ status: 'failed', answer: err.message });
      return false;
    }
  }

  return (
    <div className="conversation">
      <div className="messages" tabIndex={0} role="log" aria-label="Questions and answers">
        <h2>Ask the match</h2>
        <p className="hint">AI answers from this match's data only. It won't guess who wins.</p>
        {answers.map(({ id, question, status, answer }) => (
          <div key={id} className="answer">
            <p className="message mine">{question}</p>
            <p className={status === 'failed' ? 'message error' : 'message'}>
              {status === 'waiting' ? 'Checking the match data…' : answer}
            </p>
          </div>
        ))}
        {user && !isWaiting && (
          <div className="suggestions">
            {SUGGESTIONS.map((question) => (
              <button key={question} type="button" onClick={() => ask(question)}>{question}</button>
            ))}
          </div>
        )}
        <div ref={endRef} />
      </div>
      {user ? (
        <Composer label="Your question" placeholder="Ask about this match" button="Ask" onSend={ask} hasVoice />
      ) : (
        <button type="button" className="primary" onClick={openSignUp}>Log in to ask</button>
      )}
    </div>
  );
}
