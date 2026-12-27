import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../hooks/useAuth.jsx';

export function AuthDialog() {
  const { dialog, openSignUp, openLogIn, closeDialog, logIn, signUp } = useAuth();
  const dialogRef = useRef(null);
  const [isSending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const isNew = dialog === 'signUp';
  const isOpen = dialog !== null;

  // The browser's own dialog keeps focus inside and closes with Escape.
  useEffect(() => {
    if (isOpen) dialogRef.current.showModal();
    else dialogRef.current.close();
    setError(null);
  }, [isOpen]);

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const details = Object.fromEntries(new FormData(form));
    setSending(true);
    setError(null);
    try {
      await (isNew ? signUp(details) : logIn(details));
      form.reset();
      closeDialog();
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  function switchForm() {
    setError(null);
    if (isNew) openLogIn();
    else openSignUp();
  }

  const action = isNew ? 'Create account' : 'Log in';

  return (
    <dialog ref={dialogRef} onClose={closeDialog} aria-labelledby="auth-title">
      <form onSubmit={submit}>
        <h2 id="auth-title">{isNew ? 'Join the match' : 'Welcome back'}</h2>
        {isNew && (
          <label>
            Name <small>Other fans see this</small>
            <input name="name" required maxLength={50} autoComplete="nickname" />
          </label>
        )}
        <label>
          Email
          <input name="email" type="email" required autoComplete="email" />
        </label>
        <label>
          Password {isNew && <small>At least 6 characters</small>}
          <input
            name="password"
            type="password"
            required
            minLength={isNew ? 6 : undefined}
            autoComplete={isNew ? 'new-password' : 'current-password'}
          />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" className="primary" disabled={isSending}>
          {isSending ? 'One moment…' : action}
        </button>
        <button type="button" className="quiet" onClick={switchForm}>
          {isNew ? 'I already have an account' : 'I need an account'}
        </button>
        <button type="button" className="quiet" onClick={closeDialog}>Cancel</button>
      </form>
    </dialog>
  );
}
