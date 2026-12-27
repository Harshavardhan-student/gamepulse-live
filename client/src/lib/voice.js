// Speech to text and back, using what is built into the browser.

const Recognition = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;

export const canListen = Boolean(Recognition);

const PROBLEMS = {
  'not-allowed': 'Allow the microphone for this site, then try again.',
  'service-not-allowed': 'Voice is turned off in this browser. You can type instead.',
  'audio-capture': 'No microphone was found.',
  network: 'Voice needs an internet connection.',
};

// Listens to one question. Returns a function that stops listening.
export function listen({ onText, onEnd, onProblem }) {
  const recognition = new Recognition();
  recognition.lang = navigator.language?.startsWith('en') ? 'en-IN' : navigator.language;
  recognition.interimResults = true; // show the words while the fan is speaking
  let finalText = '';

  recognition.onresult = ({ results }) => {
    const heard = [...results];
    onText(heard.map((result) => result[0].transcript).join(''));
    finalText = heard
      .filter((result) => result.isFinal)
      .map((result) => result[0].transcript)
      .join('');
  };
  recognition.onerror = ({ error }) => {
    if (error === 'aborted') return;
    onProblem(PROBLEMS[error] ?? "I didn't hear anything. Try again.");
  };
  recognition.onend = () => onEnd(finalText.trim());

  recognition.start();
  return () => recognition.stop();
}

export function speak(text) {
  if (!globalThis.speechSynthesis) return;
  speechSynthesis.cancel();
  const speech = new SpeechSynthesisUtterance(text.replaceAll('/', ' for ')); // "45/2" as "45 for 2"
  speech.lang = 'en-IN';
  speechSynthesis.speak(speech);
}

export function stopSpeaking() {
  globalThis.speechSynthesis?.cancel();
}
