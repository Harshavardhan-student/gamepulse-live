import { MATCH_PATH, api } from '../api.js';

export const canAlert =
  import.meta.env.PROD && 'serviceWorker' in navigator && 'PushManager' in window;

// iPhones allow alerts only after the site is added to the Home Screen.
export const needsInstall =
  /iPhone|iPad/.test(navigator.userAgent) && !window.matchMedia('(display-mode: standalone)').matches;

export async function turnOnAlerts(request) {
  // Ask first: browsers only show the question right after a tap.
  if ((await Notification.requestPermission()) !== 'granted') {
    throw new Error('Notifications are blocked. Allow them for this site in your browser settings.');
  }

  const registration = await navigator.serviceWorker.ready;
  const { publicKey } = await api(`${MATCH_PATH}/alerts/key`);
  const subscription = await subscribe(registration, publicKey);
  const { expiresAt } = await request(`${MATCH_PATH}/alerts`, { method: 'POST', body: { subscription } });
  return expiresAt;
}

async function subscribe({ pushManager }, applicationServerKey) {
  const options = { userVisibleOnly: true, applicationServerKey };
  try {
    return await pushManager.subscribe(options);
  } catch (err) {
    if (err.name !== 'InvalidStateError') throw new Error("This browser can't receive alerts right now.");
    // An old subscription was made with a different key, so replace it.
    await (await pushManager.getSubscription())?.unsubscribe();
    return pushManager.subscribe(options);
  }
}

export async function turnOffAlerts(request) {
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return;
  await request(`${MATCH_PATH}/alerts`, { method: 'DELETE', body: { endpoint: subscription.endpoint } });
  await subscription.unsubscribe();
}
