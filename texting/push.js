'use strict';

const TextingPush = (() => {
  function supported() {
    return 'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator;
  }

  async function request(action, fields = {}) {
    const { data, error } = await db.auth.getSession();
    const token = data?.session?.access_token;
    if (error || !token) throw Error('Sign in to Texting again to use push alerts.');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    try {
      const result = await fetch(SUPABASE_URL + '/functions/v1/texting-push', {
        method: 'POST',
        headers: { 'Content-Type':'application/json', apikey:SUPABASE_KEY, Authorization:'Bearer '+token },
        body: JSON.stringify({ action, ...fields }),
        signal: controller.signal,
      });
      const response = await result.json().catch(() => ({}));
      if (result.status === 404) throw Error('The texting-push function is missing in Supabase.');
      if (response.code === 'BOOT_ERROR') throw Error('The texting-push function could not start. Check its Supabase logs.');
      if (response.code === 'UNAUTHORIZED_INVALID_JWT' || response.code === 'UNAUTHORIZED_LEGACY_JWT' ||
          result.status === 401 && /invalid jwt/i.test(response.message || '')) {
        throw Error('Check that Verify JWT with legacy secret is off for texting-push.');
      }
      if (!result.ok) throw Error(response.error || 'The push service returned an error. Try again.');
      return response;
    } catch (error) {
      if (controller.signal.aborted) throw Error('The push service took too long to answer. Tap Retry connection.');
      if (error instanceof TypeError) throw Error('Could not reach the push service. Check your connection, then tap Retry connection.');
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  async function registration() {
    if (!supported()) return null;
    return navigator.serviceWorker.getRegistration(location.href);
  }

  async function prepare() {
    const worker = await registration();
    if (!worker?.active) throw Error('Close and reopen Texting to finish the update.');
    const { key } = await request('key');
    if (typeof key !== 'string' || !/^[A-Za-z0-9_-]{87}$/.test(key)) throw Error('Push notifications are temporarily unavailable.');
    return {
      worker,
      serverKey: Uint8Array.from(atob(key.replaceAll('-','+').replaceAll('_','/')), char => char.charCodeAt(0)),
      subscription: await worker.pushManager.getSubscription(),
    };
  }

  function enable(prepared) {
    // Call subscribe directly from the user click so iOS can request permission.
    const subscribe = prepared.subscription ? Promise.resolve(prepared.subscription) :
      prepared.worker.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey:prepared.serverKey });
    return subscribe.then(async subscription => {
      prepared.subscription = subscription;
      await request('subscribe', { subscription:subscription.toJSON() });
    });
  }

  async function disable(prepared) {
    const worker = prepared?.worker ?? await registration();
    const subscription = worker?.active && await worker.pushManager.getSubscription();
    if (!subscription) return;
    // Stop delivery on this phone even if the server cannot remove the row yet.
    const stopped = await subscription.unsubscribe();
    if (!stopped && await worker.pushManager.getSubscription()) throw Error('Could not stop notifications on this phone.');
    if (prepared) prepared.subscription = null;
    await request('unsubscribe', { endpoint:subscription.endpoint });
  }

  return {supported,prepare,enable,disable};
})();
