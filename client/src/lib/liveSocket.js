import { liveUrl } from '../api.js';

const FIRST_RETRY_MS = 1000;
const MAX_RETRY_MS = 15_000;
const SILENCE_MS = 12_000; // balls come every 2.5 s, so silence means a dead link

// Keeps a WebSocket open. After a drop it reconnects with the last seq we
// have, and the server sends everything we missed, in order.
export function openLiveSocket({ getSince, onMessages, onStatus }) {
  let socket;
  let retryMs = FIRST_RETRY_MS;
  let retryTimer;
  let silenceTimer;
  let batch = [];
  let batchTimer = null;
  let closed = false;

  function connect() {
    clearTimeout(retryTimer);
    const current = new WebSocket(liveUrl(getSince()));
    socket = current;

    current.onopen = () => {
      retryMs = FIRST_RETRY_MS;
      onStatus('live');
      watchForSilence();
    };
    current.onmessage = (event) => {
      watchForSilence();
      batch.push(JSON.parse(event.data));
      // After a drop many balls arrive at once, so update the screen once.
      batchTimer ??= setTimeout(flush, 30);
    };
    current.onclose = () => {
      if (closed || current !== socket) return;
      flush();
      onStatus('reconnecting');
      clearTimeout(silenceTimer);
      retryTimer = setTimeout(connect, retryMs * (0.75 + Math.random() / 2));
      retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
    };
  }

  function flush() {
    clearTimeout(batchTimer);
    batchTimer = null;
    if (batch.length === 0) return;
    const messages = batch;
    batch = [];
    onMessages(messages);
  }

  function reconnectNow() {
    if (closed) return;
    const old = socket;
    flush();
    onStatus('reconnecting');
    connect(); // replaces `socket`, so the old one's close is ignored
    old?.close();
  }

  function watchForSilence() {
    clearTimeout(silenceTimer);
    silenceTimer = setTimeout(reconnectNow, SILENCE_MS);
  }

  // Phones pause pages in the background, so check when the fan comes back.
  function onWake() {
    if (document.visibilityState !== 'visible') return;
    if (socket.readyState > WebSocket.OPEN) reconnectNow();
  }

  document.addEventListener('visibilitychange', onWake);
  window.addEventListener('online', reconnectNow);
  connect();

  return function close() {
    closed = true;
    clearTimeout(retryTimer);
    clearTimeout(silenceTimer);
    clearTimeout(batchTimer);
    document.removeEventListener('visibilitychange', onWake);
    window.removeEventListener('online', reconnectNow);
    socket.close();
  };
}
