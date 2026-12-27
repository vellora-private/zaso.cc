'use strict';
const TextingKeys = (() => {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  function open() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('zaso-texting-device', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('keys');
      request.onerror = () => reject(new Error('Browser storage is unavailable.'));
      request.onsuccess = () => resolve(request.result);
    });
  }
  async function access(userId, value) {
    const storage = await open();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = storage.transaction('keys', value ? 'readwrite' : 'readonly');
        const store = transaction.objectStore('keys');
        const request = value ? store.put(value, userId) : store.get(userId);
        transaction.oncomplete = () => resolve(request.result);
        transaction.onabort = transaction.onerror = () => reject(new Error('Could not save or open this device key.'));
      });
    } finally { storage.close(); }
  }
  async function store(userId, armor, passphrase) {
    const wrappingKey = await crypto.subtle.generateKey({name:'AES-GCM',length:256}, false, ['encrypt','decrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const payload = encoder.encode(JSON.stringify({armor,passphrase}));
    const ciphertext = await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(userId)},wrappingKey,payload);
    await access(userId, {wrappingKey,iv,ciphertext});
  }
  async function unlock(armor, passphrase) {
    return openpgp.decryptKey({privateKey:await openpgp.readPrivateKey({armoredKey:armor}),passphrase});
  }
  async function get(userId, registered, legacyPassphrase) {
    const record = await access(userId);
    if (record) {
      const data = await crypto.subtle.decrypt({
        name:'AES-GCM',iv:record.iv,additionalData:encoder.encode(userId),
      },record.wrappingKey,record.ciphertext);
      const saved = JSON.parse(decoder.decode(data));
      return unlock(saved.armor,saved.passphrase);
    }
    const slot = 'zaso-texting-openpgp-v1:' + userId;
    const legacy = localStorage.getItem(slot);
    if (legacy) {
      if (!legacyPassphrase) return 'legacy';
      let key;
      try { key = await unlock(legacy,legacyPassphrase); }
      catch { return 'legacy'; }
      if (registered && key.toPublic().getFingerprint() !== registered.getFingerprint()) throw Error('This local key does not match your account.');
      await store(userId,legacy,legacyPassphrase);
      return key;
    }
    if (registered) return 'missing';
    const passphrase = Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2,'0')).join('');
    const generated = await openpgp.generateKey({
      type:'ecc',curve:'curve25519Legacy',userIDs:[{name:'Zaso Texting'}],passphrase
    });
    await store(userId,generated.privateKey,passphrase);
    return unlock(generated.privateKey,passphrase);
  }
  async function restore(userId, armor, registered) {
    const privateKey = await openpgp.readPrivateKey({armoredKey:armor});
    if (!registered || !privateKey.isDecrypted() || privateKey.getFingerprint() !== registered.getFingerprint()) {
      throw Error('The saved key does not match this Texting account.');
    }
    const passphrase = Array.from(crypto.getRandomValues(new Uint8Array(32)),byte=>byte.toString(16).padStart(2,'0')).join('');
    const protectedKey = await openpgp.encryptKey({privateKey,passphrase});
    await store(userId,protectedKey.armor(),passphrase);
  }
  return { get, restore };
})();
