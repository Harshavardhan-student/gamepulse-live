import { useEffect, useRef, useState } from 'react';
import { MATCH_PATH } from '../api.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { Composer } from './Composer.jsx';

const NEAR_BOTTOM_PX = 120;

const formatTime = (value) =>
  new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export function Chat({ messages }) {
  const { user, request, openSignUp } = useAuth();
  const [error, setError] = useState(null);
  const listRef = useRef(null);
  const isAtBottom = useRef(true);

  // Follow new messages, unless the fan has scrolled up to read older ones.
  useEffect(() => {
    const list = listRef.current;
    if (list && isAtBottom.current) list.scrollTop = list.scrollHeight;
  }, [messages]);

  function onScroll({ currentTarget: list }) {
    isAtBottom.current =
      list.scrollHeight - list.scrollTop - list.clientHeight < NEAR_BOTTOM_PX;
  }

  // The new message comes back through the WebSocket, like everyone else's.
  async function send(text) {
    setError(null);
    isAtBottom.current = true;
    try {
      await request(`${MATCH_PATH}/chat`, { method: 'POST', body: { text } });
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    }
  }

  return (
    <div className="conversation">
      <h2 className="sr-only">Fan chat</h2>
      <div className="messages" ref={listRef} onScroll={onScroll} role="log" tabIndex={0} aria-label="Messages">
        {!messages && <p className="empty">Loading the chat…</p>}
        {messages?.length === 0 && <p className="empty">Nobody has spoken yet. Say hello to the other fans.</p>}
        {messages?.map((message) => (
          <div key={message.id} className={message.userId === user?.id ? 'message mine' : 'message'}>
            <p className="message-by">
              {message.name} <time dateTime={message.createdAt}>{formatTime(message.createdAt)}</time>
            </p>
            <p>{message.text}</p>
          </div>
        ))}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {user ? (
        <Composer label="Your message" placeholder="Message other fans" button="Send" onSend={send} />
      ) : (
        <button type="button" className="primary" onClick={openSignUp}>Log in to chat</button>
      )}
    </div>
  );
}
