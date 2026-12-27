import { useEffect, useReducer, useRef } from 'react';
import { MATCH_ID, MATCH_PATH, api } from '../api.js';
import { openLiveSocket } from '../lib/liveSocket.js';
import { addBalls, setCommentary } from '../lib/match.js';

const HISTORY_BALLS = 60;
const RETRY_MS = 4000;
const MAX_CHAT = 200;

const initialState = {
  status: 'loading', // loading, live or reconnecting
  loadError: null,
  match: null,
  balls: [],
  leaderboard: null, // the newest live update, or null
  results: [], // the overs that were just scored
  chat: null, // null means not loaded yet
};

function reducer(state, action) {
  switch (action.type) {
    case 'loaded':
      return { ...state, match: action.match, loadError: null };
    case 'loadFailed':
      return { ...state, loadError: action.message };
    case 'status':
      return { ...state, status: action.status };
    case 'chatLoaded':
      return { ...state, chat: mergeChat(action.messages, state.chat ?? []) };
    case 'messages':
      return action.messages.reduce(applyMessage, applyBalls(state, action.messages));
    default:
      return state;
  }
}

function applyBalls(state, messages) {
  const balls = messages.filter((message) => message.type === 'ball');
  return { ...state, balls: addBalls(state.balls, balls) };
}

function applyMessage(state, message) {
  if (message.type === 'commentary') {
    return { ...state, balls: setCommentary(state.balls, message.seq, message.commentary) };
  }
  if (message.type === 'leaderboard') {
    return { ...state, leaderboard: message.leaderboard, results: message.results };
  }
  if (message.type === 'chat') {
    return { ...state, chat: mergeChat(state.chat ?? [], [message.message]) };
  }
  return state;
}

function mergeChat(older, newer) {
  const ids = new Set(older.map((message) => message.id));
  return [...older, ...newer.filter((message) => !ids.has(message.id))].slice(-MAX_CHAT);
}

export function useLiveMatch() {
  const [state, dispatch] = useReducer(reducer, initialState);
  const lastSeq = useRef(0);

  useEffect(() => {
    const abort = new AbortController();
    let closeSocket;
    let retryTimer;

    async function load() {
      try {
        const { matches } = await api('/matches', { signal: abort.signal });
        const match = matches.find(({ id }) => id === MATCH_ID);
        dispatch({ type: 'loaded', match });
        lastSeq.current = Math.max(0, match.lastSeq - HISTORY_BALLS);
        closeSocket = openLiveSocket({
          getSince: () => lastSeq.current,
          onMessages(messages) {
            const newest = messages.findLast((message) => message.type === 'ball');
            if (newest) lastSeq.current = Math.max(lastSeq.current, newest.seq);
            dispatch({ type: 'messages', messages });
          },
          onStatus(status) {
            dispatch({ type: 'status', status });
            if (status === 'live') loadChat(); // also gets messages missed offline
          },
        });
      } catch (err) {
        if (err.name === 'AbortError') return;
        dispatch({ type: 'loadFailed', message: err.message });
        retryTimer = setTimeout(load, RETRY_MS);
      }
    }

    async function loadChat() {
      try {
        const { messages } = await api(`${MATCH_PATH}/chat`, { signal: abort.signal });
        dispatch({ type: 'chatLoaded', messages });
      } catch {
        // Live messages still arrive, and the next reconnect tries again.
      }
    }

    load();
    return () => {
      abort.abort();
      clearTimeout(retryTimer);
      closeSocket?.();
    };
  }, []);

  return state;
}
