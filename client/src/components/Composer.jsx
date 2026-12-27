import { useState } from 'react';

const MAX_LENGTH = 300;

// The text box used by Chat and Ask. `onSend` returns true if it worked,
// so a refused message stays in the box and can be edited.
export function Composer({ label, placeholder, button, onSend }) {
  const [text, setText] = useState('');
  const [isSending, setSending] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || isSending) return;
    setSending(true);
    const worked = await onSend(trimmed);
    setSending(false);
    if (worked) setText('');
  }

  return (
    <form className="composer" onSubmit={submit}>
      <input
        aria-label={label}
        placeholder={placeholder}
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
