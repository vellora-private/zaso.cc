'use strict';
const $ = id => document.getElementById(id);
const launch = matchMedia('(display-mode: standalone)').matches || navigator.standalone || new URLSearchParams(location.search).get('app') === '1';
$('landing').hidden = !!launch;
$('app').hidden = !launch;
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(console.warn);
let installPrompt;
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault(); installPrompt = event; $('install-button').hidden = false;
});
$('install-button').onclick = async () => {
  if (installPrompt) await installPrompt.prompt();
  installPrompt = null; $('install-button').hidden = true;
};

let user, privateKey, publicKey, peer, peerKey, rows = [], pollBusy = false;
let loadedThread = '', trustedThread = '';
const showError = error => { $('status').textContent = error.message || String(error); };
function checked(result) {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}
function keySlot() { return 'zaso-texting-openpgp-v1:' + user.id; }
async function getKey(id) {
  const row = checked(await db.from('texting_keys').select('public_key').eq('owner',id).maybeSingle());
  return row ? openpgp.readKey({armoredKey:row.public_key}) : null;
}
function fingerprint(key) { return key.getFingerprint().toUpperCase().match(/.{1,4}/g).join(' '); }
async function init() {
  if (!globalThis.crypto?.subtle) throw Error('Texting requires HTTPS.');
  if (typeof db === 'undefined' || !globalThis.openpgp) throw Error('Messaging dependencies did not load. Reload once connected.');
  const result = await db.auth.getUser();
  user = result.data.user;
  if (!user) {
    $('gate-copy').textContent = 'Sign in with your zaso.cc account, then return here.';
    $('signin').hidden = $('retry').hidden = false;
    return;
  }
  $('signin').hidden = $('retry').hidden = true;
  const profile = checked(await db.from('profiles').select('username').eq('id',user.id).maybeSingle());
  if (!profile?.username) {
    $('gate-copy').textContent = 'Create your username in the dashboard before using Texting.';
    $('signin').href = '../dashboard.html'; $('signin').textContent = 'Open dashboard'; $('signin').hidden = false;
    return;
  }
  const registered = await getKey(user.id);
  if (registered && !localStorage.getItem(keySlot())) {
    $('gate-copy').textContent = 'This account’s private key is on its original messaging device. Open Texting there to use your inbox.';
    return;
  }
  $('gate-copy').textContent = localStorage.getItem(keySlot()) ? 'Unlock the private key stored in this browser.' : 'Create a passphrase of at least 12 characters. Keep this device and passphrase to read your messages.';
  $('unlock-button').textContent = localStorage.getItem(keySlot()) ? 'Unlock' : 'Set up encryption';
  $('unlock').hidden = false;
}
$('retry').onclick = () => location.reload();
$('unlock').onsubmit = async event => {
  event.preventDefault();
  const button = $('unlock-button');
  if (button.disabled) return;
  button.disabled = true;
  $('status').textContent = '';
  try {
    let armored = localStorage.getItem(keySlot());
    if (!armored) {
      if (await getKey(user.id)) throw Error('This account already has an encryption key.');
      const generated = await openpgp.generateKey({type:'ecc',curve:'curve25519Legacy',userIDs:[{name:'Zaso Texting'}],passphrase:$('password').value});
      armored = generated.privateKey;
      localStorage.setItem(keySlot(), armored);
    }
    privateKey = await openpgp.decryptKey({privateKey:await openpgp.readPrivateKey({armoredKey:armored}),passphrase:$('password').value});
    publicKey = privateKey.toPublic();
    let registered = await getKey(user.id);
    if (!registered) {
      const result = await db.from('texting_keys').insert({owner:user.id,public_key:publicKey.armor()});
      if (result.error && result.error.code !== '23505') checked(result);
      registered = await getKey(user.id);
    }
    if (registered?.getFingerprint() !== publicKey.getFingerprint()) throw Error('The registered key belongs to another device.');
    $('password').value = '';
    $('own-fingerprint').textContent = fingerprint(publicKey);
    $('gate').hidden = true; $('inbox').hidden = $('lock').hidden = false;
    await poll();
  } catch (error) { privateKey = null; showError(error); }
  finally { button.disabled = false; }
};
$('lock').onclick = () => location.reload();

function action(label, callback) {
  const button = document.createElement('button');
  button.type = 'button'; button.textContent = label;
  button.onclick = async () => {
    if (button.disabled) return;
    button.disabled = true;
    try { $('status').textContent = ''; await callback(); }
    catch (error) { showError(error); }
    finally { button.disabled = false; }
  };
  return button;
}
async function loadRequests() {
  const next = checked(await db.from('texting_requests').select('sender,recipient,accepted').limit(200));
  const unchanged = JSON.stringify(next) === JSON.stringify(rows);
  rows = next;
  if (unchanged) return;
  const ids = [...new Set(rows.map(row => row.sender === user.id ? row.recipient : row.sender))];
  const profiles = ids.length ? checked(await db.from('profiles').select('id,username').in('id',ids)) : [];
  const names = new Map(profiles.map(profile => [profile.id,profile.username]));
  const items = rows.map(row => {
    const id = row.sender === user.id ? row.recipient : row.sender;
    const username = names.get(id);
    const div = document.createElement('div'); div.className = 'request-row';
    const label = document.createElement('strong');
    label.textContent = (username ? '@'+username : 'Profile unavailable') + (row.accepted ? '' : row.sender === user.id ? ' · Pending' : ' · Request');
    div.append(label);
    if (row.accepted && username) div.append(action('Open chat', () => openPeer({id,username})));
    if (!row.accepted && row.recipient === user.id) div.append(action('Accept', async () => {
      checked(await db.from('texting_requests').update({accepted:true}).eq('sender',row.sender).eq('recipient',row.recipient));
      await loadRequests(); if(username) await openPeer({id,username});
    }));
    div.append(action(row.accepted ? 'Disconnect' : 'Dismiss', async () => {
      checked(await db.from('texting_requests').delete().eq('sender',row.sender).eq('recipient',row.recipient));
      await loadRequests(); updateComposer();
    }));
    return div;
  });
  $('requests').replaceChildren(...items);
}
function updateComposer() {
  if (!peer) return;
  const relationship = rows.filter(row => row.sender === peer.id || row.recipient === peer.id);
  $('request').hidden = relationship.length > 0;
  $('compose').hidden = !relationship.some(row => row.accepted) || trustedThread !== peer.id;
}
async function openPeer(target) {
  const targetKey = await getKey(target.id);
  if (!targetKey) throw Error('This person has not set up Texting yet.');
  document.querySelectorAll('[data-key-check]').forEach(el => el.remove());
  peer = target; peerKey = targetKey; loadedThread = '';
  $('chat').hidden = false;
  $('peer-name').textContent = '@' + target.username;
  $('peer-fingerprint').textContent = fingerprint(peerKey);
  $('messages').replaceChildren();
  const pinned = localStorage.getItem('zaso-texting-peer:' + user.id + ':' + target.id);
  trustedThread = pinned === peerKey.getFingerprint() ? target.id : '';
  if (!trustedThread) {
    const selectedKey = peerKey.getFingerprint();
    const notice = document.createElement('p');
    notice.textContent = pinned ? 'This contact’s key changed. Compare the fingerprint again before sending.' : 'Compare this fingerprint with your contact before sending.';
    $('peer-fingerprint').after(notice);
    const confirm = action('Fingerprint matches', () => {
      localStorage.setItem('zaso-texting-peer:' + user.id + ':' + target.id, selectedKey);
      if (peer?.id === target.id && peerKey.getFingerprint() === selectedKey) {
        trustedThread = target.id; updateComposer();
      }
      notice.remove(); confirm.remove();
    });
    confirm.dataset.keyCheck = ''; notice.dataset.keyCheck = '';
    $('peer-fingerprint').after(confirm);
  }
  updateComposer();
  await loadMessages();
}
$('find').onsubmit = async event => {
  event.preventDefault();
  try {
    $('status').textContent = '';
    const name = $('username').value.trim().toLowerCase();
    const target = checked(await db.from('profiles').select('id,username').eq('username',name).maybeSingle());
    if (!target || target.id === user.id) throw Error('Enter another zaso.cc username.');
    await openPeer(target);
  } catch(error) { showError(error); }
};
$('request').onclick = async () => {
  const target = peer;
  if (!target || $('request').disabled) return;
  $('request').disabled = true;
  try {
    checked(await db.from('texting_requests').insert({sender:user.id,recipient:target.id}));
    await loadRequests(); updateComposer();
  } catch(error) { showError(error); }
  finally { $('request').disabled = false; }
};

async function loadMessages() {
  if (!peer || !privateKey) return;
  const target = peer, targetKey = peerKey;
  const result = checked(await db.from('texting_messages').select('id,sender,recipient,ciphertext,sent_at')
    .or('and(sender.eq.'+user.id+',recipient.eq.'+target.id+'),and(sender.eq.'+target.id+',recipient.eq.'+user.id+')')
    .order('sent_at',{ascending:false}).order('id',{ascending:false}).limit(100));
  const marker = target.id + ':' + result.map(row => row.id).join(',');
  if (marker === loadedThread || peer?.id !== target.id) return;
  const items = [];
  for (const row of result.reverse()) {
    const item = document.createElement('li');
    const outgoing = row.sender === user.id;
    item.className = outgoing ? 'bubble' : 'bubble incoming';
    try {
      const value = await openpgp.decrypt({
        message:await openpgp.readMessage({armoredMessage:row.ciphertext}),
        decryptionKeys:privateKey,verificationKeys:outgoing ? publicKey : targetKey,expectSigned:true
      });
      if (value.signatures.length !== 1) throw Error('Missing signature');
      await value.signatures[0].verified;
      const payload = JSON.parse(value.data);
      if (payload.id !== row.id || payload.sender !== row.sender || payload.recipient !== row.recipient || typeof payload.body !== 'string') throw Error('Message mismatch');
      item.textContent = payload.body;
    } catch { item.textContent = 'This message could not be verified.'; }
    items.push(item);
  }
  if (peer?.id !== target.id) return;
  loadedThread = marker; $('messages').replaceChildren(...items);
  $('messages').lastElementChild?.scrollIntoView({block:'nearest'});
}
$('compose').onsubmit = async event => {
  event.preventDefault();
  const body = $('message').value.trim(), target = peer, targetKey = peerKey;
  const button = $('compose').querySelector('button');
  if (!body || !target || !privateKey || button.disabled || trustedThread !== target.id) return;
  button.disabled = true;
  try {
    const row = {id:crypto.randomUUID(),sender:user.id,recipient:target.id};
    const ciphertext = await openpgp.encrypt({
      message:await openpgp.createMessage({text:JSON.stringify({...row,body})}),
      encryptionKeys:[publicKey,targetKey],signingKeys:privateKey
    });
    checked(await db.from('texting_messages').insert({...row,ciphertext}));
    if (peer?.id === target.id) $('message').value = '';
    await loadMessages();
  } catch(error) { showError(error); }
  finally { button.disabled = false; }
};
async function poll() {
  if (!privateKey || pollBusy) return;
  pollBusy = true;
  try { await loadRequests(); updateComposer(); await loadMessages(); }
  catch(error) { showError(error); }
  finally { pollBusy = false; }
}
if (launch) {
  init().catch(showError);
  setInterval(poll, 4500);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  if (typeof db !== 'undefined') db.auth.onAuthStateChange((event,session) => {
    if (user && session?.user.id !== user.id) location.reload();
  });
}
