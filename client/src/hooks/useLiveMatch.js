import { useEffect, useReducer, useRef } from 'react';
import { MATCH_ID, MATCH_PATH, api } from '../api.js';
import { openLiveSocket } from '../lib/liveSocket.js';
import { addBalls, setCommentary } from '../lib/match.js';
import { readSaved, save } from '../lib/storage.js';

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
  summary: null, // the newest innings summary
  savedAt: null, // set while the screen shows balls saved on this phone
};

// Start with the last score this phone saw, so it can be read without internet.
function startState() {
  const saved = readSaved('match');
  return saved?.match ? { ...initialState, ...saved } : initialState;
}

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
    case 'summaryLoaded':
      return { ...state, summary: newerSummary(state.summary, action.summary) };
    case 'messages':
      return action.messages.reduce(applyMessage, applyBalls(state, action.messages));
    default:
      return state;
  }
}

function applyBalls(state, messages) {
  const balls = messages.filter((message) => message.type === 'ball');
  if (balls.length === 0) return state;
  // The first live balls replace the saved ones.
  const older = state.savedAt ? [] : state.balls;
  return { ...state, balls: addBalls(older, balls), savedAt: null };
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
  if (message.type === 'summary') {
    return { ...state, summary: newerSummary(state.summary, message.summary) };
  }
  return state;
}

function newerSummary(current, next) {
  if (!current || !next) return next ?? current;
  const place = ({ round, innings }) => round * 2 + innings;
  return place(next) >= place(current) ? next : current;
}

function mergeChat(older, newer) {
  const ids = new Set(older.map((message) => message.id));
  return [...older, ...newer.filter((message) => !ids.has(message.id))].slice(-MAX_CHAT);
}

export function useLiveMatch() {
  const [state, dispatch] = useReducer(reducer, undefined, startState);
  const lastSeq = useRef(0);

  const { match, balls, savedAt } = state;

  useEffect(() => {
    if (match && balls.length > 0 && !savedAt) {
      save('match', { match, balls: balls.slice(-HISTORY_BALLS), savedAt: Date.now() });
    }
  }, [match, balls, savedAt]);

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
            if (status !== 'live') return;
            loadChat(); // also gets messages missed offline
            loadSummary();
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

    async function loadSummary() {
      try {
        const { summaries } = await api(`${MATCH_PATH}/summaries`, { signal: abort.signal });
        dispatch({ type: 'summaryLoaded', summary: summaries[0] });
      } catch {
        // The next innings brings a new one.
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
