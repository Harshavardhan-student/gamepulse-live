import { useRef, useState } from 'react';
import { canListen, listen } from '../lib/voice.js';

const MAX_LENGTH = 300;

// The text box used by Chat and Ask. `onSend` returns true if it worked,
// so a refused message stays in the box and can be edited. With `hasVoice`,
// a fan can also speak, and it is sent when they stop: onSend(text, true).
export function Composer({ label, placeholder, button, onSend, hasVoice = false }) {
  const [text, setText] = useState('');
  const [isSending, setSending] = useState(false);

  const [isListening, setListening] = useState(false);
  const [problem, setProblem] = useState(null);
  const stopListening = useRef(null);

  function submit(event) {
    event.preventDefault();
    send(text, false);
  }

  function toggleVoice() {
    if (isListening) return stopListening.current();
    setProblem(null);
    setText('');
    setListening(true);
    stopListening.current = listen({
      onText: setText,
      onProblem: setProblem,
      onEnd(heard) {
        setListening(false);
        send(heard, true);
      },
    });
  }

  async function send(value, isSpoken) {
    const trimmed = value.trim().slice(0, MAX_LENGTH);
    if (!trimmed || isSending) return;
    setSending(true);
    const worked = await onSend(trimmed, isSpoken);
    setSending(false);
    if (worked) setText('');
  }

  return (
    <form className="composer" onSubmit={submit}>
      {problem && <p className="error" role="alert">{problem}</p>}
      {hasVoice && canListen && (
        <button
          type="button"
          className="mic"
          aria-label="Ask with your voice"
          aria-pressed={isListening}
          disabled={isSending}
          onClick={toggleVoice}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3M6 11a6 6 0 0 0 12 0M12 17v4" />
          </svg>
        </button>
      )}
      <input
        aria-label={label}
        placeholder={isListening ? 'Listening…' : placeholder}
        value={text}
        maxLength={MAX_LENGTH}
        autoComplete="off"
        enterKeyHint="send"
        onChange={(event) => setText(event.target.value)}
      />
      <button type="submit" className="primary" disabled={!text.trim() || isSending}>
        {isSending ? 'Wait…' : button}
      </button>
    </form>
  );
}
