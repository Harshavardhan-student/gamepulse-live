// Small wrapper: storage can be full or blocked, and the app must still work.

export function readSaved(key) {
  try {
    return JSON.parse(localStorage.getItem(`gamepulse.${key}`));
  } catch {
    return null;
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(`gamepulse.${key}`, JSON.stringify(value));
  } catch {
    // Nothing to do. The app only loses its offline copy.
  }
}
