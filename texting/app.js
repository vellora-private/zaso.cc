'use strict';
const $ = id => document.getElementById(id);
const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const screenIds = ['login','inbox','conversation','settings','setting-detail'];
const validHandle = value => /^[a-z0-9_]{3,20}$/.test(value);
let activeScreen = 'login';
let installPrompt;
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
if (!mobile) $('install-message').textContent = 'Open zaso.cc/texting/ on your phone to install Texting.';
addEventListener('beforeinstallprompt', event => {
  if (!mobile || standalone) return;
  event.preventDefault();
  installPrompt = event;
  $('install-button').hidden = false;
});
$('install-button').onclick = async () => {
  if (installPrompt) await installPrompt.prompt();
  installPrompt = null;
  $('install-button').hidden = true;
};

let account, profile, privateKey, publicKey, peer, peerKey;
let pollBusy = false, opening = 0, photo, previousInbox = '';
let relationships = [], summaries = new Map(), profiles = new Map();
let currentFilter = 'all', seen = {}, prefs = {}, lastThread = '';
let threadRows = [], threadLimit = 60, threadBusy = false, inboxInitialized = false;
const contactKeys = new Map();
const decrypted = new Map();
const deployed = () => typeof db !== 'undefined' && !!globalThis.openpgp;
const visibleThread = () => activeScreen === 'conversation' && peer;
const checked = result => {
  if (result.error) throw Error(result.error.message);
  return result.data;
};
const message = (id, text = '') => { $(id).textContent = text; };
const fingerprint = key => key.getFingerprint().toUpperCase().match(/.{1,4}/g).join(' ');
const time = value => new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'}).format(new Date(value));
const day = value => new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',year:'numeric'}).format(new Date(value));
function readLocal(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}
const keyFor = label => 'zaso-texting:' + label + ':' + account.id;
function storeLocal(label, value) { localStorage.setItem(keyFor(label),JSON.stringify(value)); }
function pin(id) { return readLocal(keyFor('pins'),{})[id]; }
function trusted(id, key) { return !!key && pin(id) === key.getFingerprint(); }

function show(screen, record = true) {
  if (!privateKey && screen !== 'login') return;
  activeScreen = screen;
  for (const name of screenIds) $(name).hidden = name !== screen;
  if (screen !== 'conversation') closeThreadMenu();
  if (screen !== 'setting-detail') stopCamera();
  if (record && screen !== 'login' && history.state?.textingScreen !== screen) history.pushState({textingScreen:screen}, '');
  if (screen === 'inbox') renderInbox();
  if (screen === 'conversation') loadThread().catch(error => message('chat-status',error.message));
}
addEventListener('popstate', event => {
  if (privateKey) show(event.state?.textingScreen === 'conversation' && peer ? 'conversation' : 'inbox',false);
});
function button(label, run, className) {
  const node = document.createElement('button');
  node.type = 'button'; node.textContent = label;
  if (className) node.className = className;
  node.onclick = async () => {
    if (node.disabled) return;
    node.disabled = true;
    try { await run(); }
    catch(error) { message(visibleThread() ? 'chat-status' : activeScreen === 'settings' ? 'settings-status' : 'inbox-status',error.message); }
    finally { node.disabled = false; }
  };
  return node;
}
async function getKey(id, fresh = false) {
  if (!fresh && contactKeys.has(id)) return contactKeys.get(id);
  const row = checked(await db.from('texting_keys').select('public_key').eq('owner',id).maybeSingle());
  if (!row) return null;
  const key = await openpgp.readKey({armoredKey:row.public_key});
  contactKeys.set(id,key);
  return key;
}
function display(p) { return p?.display_name || p?.username || 'Unknown contact'; }
function avatar(node,p) {
  node.dataset.photo = '';
  node.replaceChildren(document.createTextNode(display(p).charAt(0).toUpperCase()));
  node.setAttribute('aria-hidden','true');
  if (typeof p?.avatar_url !== 'string' || !p.avatar_url.startsWith('https://')) return;
  const img = document.createElement('img');
  img.alt = ''; img.referrerPolicy = 'no-referrer';
  img.addEventListener('load',() => { if (node.dataset.photo === p.avatar_url) node.replaceChildren(img); });
  node.dataset.photo = p.avatar_url; img.src = p.avatar_url;
}

async function enter(user, passphrase) {
  account = user;
  profile = checked(await db.from('profiles').select('id,username,display_name,avatar_url').eq('id',user.id).maybeSingle());
  if (!profile?.username) throw Error('Set a username in your zaso.cc dashboard to use Texting.');
  const setup = async () => {
    let registered = await getKey(user.id,true);
    const key = await TextingKeys.get(user.id,registered,passphrase);
    if (key === 'missing' || key === 'legacy') return key;
    const pub = key.toPublic();
    if (!registered) {
      const result = await db.from('texting_keys').insert({owner:user.id,public_key:pub.armor()});
      if (result.error?.code !== '23505') checked(result);
      registered = await getKey(user.id,true);
    }
    if (registered?.getFingerprint() !== pub.getFingerprint()) throw Error('This device does not hold the active private key for your account.');
    return {key,pub};
  };
  const device = navigator.locks ? await navigator.locks.request('zaso-texting-key-'+user.id,setup) : await setup();
  if (device === 'missing') { deviceOptions(); return; }
  if (device === 'legacy') {
    $('signin-form').hidden = true;
    $('legacy-form').hidden = $('switch-account').hidden = false;
    message('auth-status','Enter the passphrase from the earlier Texting app once to bring its key over.');
    return;
  }
  privateKey = device.key; publicKey = device.pub;
  seen = readLocal(keyFor('seen'),{});
  prefs = readLocal(keyFor('prefs'),{});
  applyAppearance();
  avatar($('account-avatar'),profile);
  message('account-name',display(profile));
  message('account-handle','@'+profile.username);
  history.replaceState({textingScreen:'inbox'},'');
  show('inbox',false);
  await refreshInbox();
}
$('signin-form').onsubmit = async event => {
  event.preventDefault();
  const submit = event.currentTarget.querySelector('button');
  if (submit.disabled) return;
  const username = $('signin-name').value.trim().replace(/^@/,'').toLowerCase();
  const password = $('signin-password').value;
  if (!validHandle(username)) { message('auth-status','Enter your zaso.cc username.'); return; }
  if (!deployed()) { message('auth-status','Texting could not load its sign-in service.'); return; }
  submit.disabled = true;
  message('auth-status','Signing in…');
  try {
    const response = await fetch(SUPABASE_URL+'/functions/v1/texting-sign-in',{
      method:'POST',headers:{'Content-Type':'application/json',apikey:SUPABASE_KEY},
      body:JSON.stringify({username,password})
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.access_token || !data.refresh_token) throw Error(data.error || 'Sign-in is unavailable. Try again in a moment.');
    const session = checked(await db.auth.setSession({access_token:data.access_token,refresh_token:data.refresh_token}));
    $('signin-password').value = '';
    message('auth-status','Opening your encrypted inbox…');
    await enter(session.user,password);
  } catch (error) {
    message('auth-status',error.message);
    if (account) $('switch-account').hidden = false;
  } finally { submit.disabled = false; }
};
$('legacy-form').onsubmit = async event => {
  event.preventDefault();
  const submit = event.currentTarget.querySelector('button');
  if (!account || submit.disabled) return;
  submit.disabled = true;
  try { await enter(account,$('legacy-password').value); $('legacy-password').value = ''; }
  catch(error) { message('auth-status',error.message); }
  finally { submit.disabled = false; }
};
async function signout() {
  try {
    stopCamera();
    await stopLink();
    await TextingPush.disable().catch(() => {});
    if (prefs.pushEnabled) updatePref('pushEnabled',false);
    checked(await db.auth.signOut({scope:'local'}));
    location.reload();
  } catch(error) { message(activeScreen === 'login' ? 'auth-status' : 'settings-status',error.message); }
}
$('signout').onclick = $('switch-account').onclick = signout;

function other(row) { return row.sender === account.id ? row.recipient : row.sender; }
function relationshipFor(id) { return relationships.filter(row => other(row) === id); }
function connected(id) { return relationshipFor(id).some(row => row.accepted); }
function rawMessage(row) {
  return row.sender + ':' + row.recipient + ':' + row.id;
}
function imageOK(value) {
  return typeof value === 'string' && value.length <= 150000 && /^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/=]+$/.test(value);
}
async function decrypt(row, key) {
  if (!key || !trusted(other(row),key)) return {state:'unverified'};
  const mark = rawMessage(row) + ':' + key.getFingerprint();
  if (decrypted.has(mark)) return decrypted.get(mark);
  let result;
  try {
    const clear = await openpgp.decrypt({
      message:await openpgp.readMessage({armoredMessage:row.ciphertext}),
      decryptionKeys:privateKey,
      verificationKeys:row.sender === account.id ? publicKey : key,
      expectSigned:true
    });
    if (clear.signatures.length !== 1) throw Error('Signature missing');
    await clear.signatures[0].verified;
    const data = JSON.parse(clear.data);
    if (data.id !== row.id || data.sender !== row.sender || data.recipient !== row.recipient ||
        typeof data.body !== 'string' || data.body.length > 2000 || (data.photo && !imageOK(data.photo))) throw Error('Invalid message');
    result = {state:'ready',body:data.body,photo:data.photo};
  } catch { result = {state:'invalid'}; }
  if (decrypted.size >= 220) decrypted.delete(decrypted.keys().next().value);
  decrypted.set(mark,result); return result;
}

async function refreshInbox() {
  if (!privateKey || pollBusy) return;
  pollBusy = true;
  try {
    const [requestResult, messageResult] = await Promise.all([
      db.from('texting_requests').select('sender,recipient,accepted').limit(200),
      db.from('texting_messages').select('id,sender,recipient,sent_at')
        .order('sent_at',{ascending:false}).order('id',{ascending:false}).limit(400)
    ]);
    relationships = checked(requestResult);
    const recent = checked(messageResult);
    const ids = [...new Set([...relationships.map(other),...recent.map(other)])];
    const unknown = ids.filter(id => !profiles.has(id));
    if (unknown.length) {
      for (const entry of checked(await db.from('profiles').select('id,username,display_name,avatar_url').in('id',unknown))) profiles.set(entry.id,entry);
    }
    const next = new Map(ids.map(id => [id,{last:null,unread:0,preview:''}]));
    for (const row of recent) {
      const id = other(row);
      const item = next.get(id);
      if (!item.last) item.last = row;
      if (row.recipient === account.id && row.sent_at > (seen[id] || '') && visibleThread()?.id !== id) item.unread++;
    }
    const previewRows = [];
    for (const [id,item] of next) {
      if (!item.last) continue;
      const old = summaries.get(id);
      if (!pin(id)) item.preview = 'Encrypted message';
      else if (old?.last?.id === item.last.id && old.preview !== 'Encrypted message') item.preview = old.preview;
      else if (previewRows.length < 20) previewRows.push(item.last.id);
    }
    summaries = next;
    if (previewRows.length) {
      const previews = checked(await db.from('texting_messages').select('id,sender,recipient,sent_at,ciphertext').in('id',previewRows));
      for (const row of previews) {
        const id = other(row), record = summaries.get(id);
        const currentKey = await getKey(id);
        const preview = await decrypt(row,currentKey);
        if (record?.last?.id === row.id) record.preview = preview.state === 'ready'
          ? preview.body || 'Photo' : preview.state === 'invalid' ? 'Unverified message' : 'Encrypted message';
      }
    }
    const marker = recent[0]?.id || '';
    if (inboxInitialized && marker && marker !== previousInbox && recent[0]?.sender !== account.id && prefs.vibrate && !document.hidden) navigator.vibrate?.(30);
    inboxInitialized = true; previousInbox = marker;
    if (activeScreen === 'inbox') renderInbox();
    if (visibleThread() && !document.hidden) {
      updateThreadControls();
      if (!lastThread || next.get(peer.id)?.last?.id !== threadRows[0]?.id) await loadThread();
    }
  } catch(error) { message(visibleThread() ? 'chat-status' : 'inbox-status',error.message); }
  finally { pollBusy = false; }
}
function renderInbox() {
  const input = $('search').value.trim().replace(/^@/,'').toLowerCase();
  const unread = [...summaries.values()].reduce((total,item) => total + item.unread,0);
  message('unread-count', unread > 99 ? '99+' : String(unread));
  $('unread-count').hidden = !unread;
  document.querySelectorAll('.filters [data-filter]').forEach(node => node.setAttribute('aria-pressed',String(node.dataset.filter === currentFilter)));
  document.querySelectorAll('.bottom-bar [data-filter]').forEach(node => {
    if (node.dataset.filter === (currentFilter === 'groups' ? 'groups' : 'all')) node.setAttribute('aria-current','page');
    else node.removeAttribute('aria-current');
  });
  const scroller = $('chats'); scroller.replaceChildren();
  if (currentFilter === 'groups' || currentFilter === 'channels') {
    message('empty',currentFilter === 'groups' ? 'Group messaging is not available in this release.' : 'Channels are not available in this release.');
    $('empty').hidden = false; return;
  }
  const contacts = [...summaries.entries()].sort(([,a],[,b]) => (b.last?.sent_at || '').localeCompare(a.last?.sent_at || ''));
  for (const [id,item] of contacts) {
    const p = profiles.get(id);
    if (!p || (currentFilter === 'unread' && !item.unread)) continue;
    if (input && ![p.username,display(p),item.preview].some(value => String(value || '').toLowerCase().includes(input))) continue;
    const row = button('',() => openPeer(p),'chat-row'+(item.unread ? ' has-unread' : ''));
    row.setAttribute('aria-label','Open chat with ' + display(p));
    const image = document.createElement('span'); image.className='avatar'; avatar(image,p);
    const copy = document.createElement('span'); copy.className='chat-copy';
    const name = document.createElement('strong'); name.textContent=display(p);
    const summary = document.createElement('small');
    const incoming = relationshipFor(id).some(entry => entry.recipient === account.id && !entry.accepted);
    summary.textContent = item.preview || (connected(id) ? 'Start a conversation' : incoming ? 'Message request' : 'Request pending');
    copy.append(name,summary);
    const meta = document.createElement('span'); meta.className='chat-meta';
    if(item.last) {
      const stamp = document.createElement('time');
      stamp.dateTime=item.last.sent_at; stamp.textContent=day(item.last.sent_at) === day(Date.now()) ? time(item.last.sent_at) : new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric'}).format(new Date(item.last.sent_at));
      meta.append(stamp);
    }
    if(item.unread) {
      const count=document.createElement('span'); count.className='count'; count.textContent=item.unread>99?'99+':String(item.unread); meta.append(count);
    }
    row.append(image,copy,meta); scroller.append(row);
  }
  $('empty').hidden = scroller.childElementCount > 0;
  message('empty',input ? 'No matching chats. Tap Find to look up a username.' : currentFilter === 'unread' ? 'You’re caught up.' : 'Find someone by their zaso.cc username to start a chat.');
}
$('search').addEventListener('input',renderInbox);
$('find-form').onsubmit = async event => {
  event.preventDefault();
  const name=$('search').value.trim().replace(/^@/,'').toLowerCase();
  if (!validHandle(name)) { message('inbox-status','Enter a complete zaso.cc username.'); return; }
  message('inbox-status','');
  try {
    const target=checked(await db.from('profiles').select('id,username,display_name,avatar_url').eq('username',name).maybeSingle());
    if (!target || target.id === account.id) throw Error('Enter another zaso.cc username.');
    profiles.set(target.id,target);
    await openPeer(target);
  } catch(error) { message('inbox-status',error.message); }
};

async function openPeer(target) {
  const run = ++opening;
  const key = await getKey(target.id,true);
  if (run !== opening) return;
  if (!key) throw Error('@'+target.username+' hasn’t set up Texting yet.');
  peer=target; peerKey=key; lastThread=''; threadLimit=60; threadRows=[];
  $('messages').replaceChildren();
  $('message').value=''; $('emoji-panel').hidden=true;
  clearAttachment();
  avatar($('peer-avatar'),peer);
  message('peer-name',display(peer)); message('chat-status');
  message('peer-fingerprint',fingerprint(peerKey));
  $('verification').hidden=true;
  $('verify-key').hidden=trusted(peer.id,peerKey);
  show('conversation');
  updateThreadControls();
}
function closeThreadMenu() {
  $('thread-menu').hidden=true;
  $('thread-menu-button').setAttribute('aria-expanded','false');
}
$('thread-menu-button').onclick = () => {
  const open=$('thread-menu').hidden;
  $('thread-menu').hidden=!open;
  $('thread-menu-button').setAttribute('aria-expanded',String(open));
};
$('thread-security').onclick = () => {
  $('verification').hidden=!$('verification').hidden;
  closeThreadMenu();
};
async function changeRelationship(row, operation) {
  await operation(db.from('texting_requests'),row);
  relationships=checked(await db.from('texting_requests').select('sender,recipient,accepted').limit(200));
  updateThreadControls();
}
function updateThreadControls() {
  if (!peer) return;
  const target=peer;
  const connections=relationshipFor(target.id);
  const active=connections.some(row => row.accepted);
  const incoming=connections.find(row => row.recipient===account.id && !row.accepted);
  const verified=trusted(target.id,peerKey);
  $('compose').hidden=!active || !verified;
  $('disconnect').hidden=connections.length===0;
  $('verify-key').hidden=verified;
  message('peer-note',active && verified ? 'End-to-end encrypted' : '@'+target.username);
  const area=$('thread-actions');
  const mode=[target.id,active,verified,!!incoming,connections.length].join(':');
  if (area.dataset.mode===mode) return;
  area.dataset.mode=mode;
  area.replaceChildren();
  const description=document.createElement('p');
  if (active && !verified) {
    description.textContent='Verify this contact’s encryption fingerprint to send and read messages.';
    area.append(description,button('Verify contact',() => { $('verification').hidden=false; }));
  } else if (incoming && !active) {
    description.textContent='This person wants to message you.';
    area.append(description,button('Accept',() => changeRelationship(incoming,async (table,row) => checked(await table.update({accepted:true}).eq('sender',row.sender).eq('recipient',row.recipient)))));
  } else if (!active && connections.length) {
    description.textContent='Waiting for your contact to accept.';
    area.append(description);
  } else if (!active) {
    description.textContent='Send a message request to start chatting.';
    area.append(description,button('Send request',() => changeRelationship(null,async table => checked(await table.insert({sender:account.id,recipient:target.id})))));
  }
  area.hidden=!area.childElementCount;
}
$('verify-key').onclick = () => {
  if (!peer || !peerKey) return;
  try {
    storeLocal('pins',{...readLocal(keyFor('pins'),{}),[peer.id]:peerKey.getFingerprint()});
    $('verification').hidden=true;
    lastThread=''; updateThreadControls();
    loadThread().catch(error => message('chat-status',error.message));
    refreshInbox();
  } catch { message('chat-status','This device could not save your verification.'); }
};
$('disconnect').onclick = async () => {
  if (!peer || !confirm('Disconnect this chat? Your existing messages will remain in history.')) return;
  const rows=relationshipFor(peer.id);
  closeThreadMenu();
  try {
    for(const row of rows) checked(await db.from('texting_requests').delete().eq('sender',row.sender).eq('recipient',row.recipient));
    relationships=relationships.filter(row => !rows.includes(row)); updateThreadControls(); renderInbox();
  } catch(error) { message('chat-status',error.message); }
};
async function loadThread(older = false) {
  if (!visibleThread() || !privateKey || threadBusy) return;
  const target=peer, key=peerKey, token=opening;
  threadBusy=true;
  try {
    const query=db.from('texting_messages').select('id,sender,recipient,ciphertext,sent_at')
      .or('and(sender.eq.'+account.id+',recipient.eq.'+target.id+'),and(sender.eq.'+target.id+',recipient.eq.'+account.id+')')
      .order('sent_at',{ascending:false}).order('id',{ascending:false});
    const rows=checked(await query.limit(threadLimit));
    if (token!==opening || !visibleThread()) return;
    const signature=target.id+':'+trusted(target.id,key)+':'+rows.map(row=>row.id).join(',');
    if (signature===lastThread) return;
    const list=$('messages');
    const oldFirst=threadRows.at(-1)?.id;
    const nodes=[];
    if(rows.length===threadLimit) {
      const load=document.createElement('li'); load.className='day';
      load.append(button('Load earlier messages',async()=>{threadLimit+=60;await loadThread(true);}));
      nodes.push(load);
    }
    let lastDay='';
    for(const row of [...rows].reverse()) {
      const date=day(row.sent_at);
      if(date!==lastDay) {
        lastDay=date;
        const divider=document.createElement('li'); divider.className='day';
        divider.textContent=date===day(Date.now())?'Today':date; nodes.push(divider);
      }
      const clear=await decrypt(row,key);
      const item=document.createElement('li'); item.className='message'+(row.sender===account.id?' out':''); item.dataset.messageId=row.id;
      if(clear.state==='ready' && clear.photo) {
        const image=document.createElement('img'); image.src=clear.photo; image.alt='Photo from chat'; item.append(image);
      }
      const body=document.createElement('span'); body.className='caption';
      body.textContent=clear.state==='ready'?clear.body:clear.state==='unverified'?'Encrypted message':'Message could not be verified';
      if(body.textContent) item.append(body);
      const stamp=document.createElement('time'); stamp.dateTime=row.sent_at;
      stamp.textContent=prefs.timestamps===false?'':time(row.sent_at)+(row.sender===account.id?' ✓':'');
      item.append(stamp); nodes.push(item);
    }
    if(!rows.length) {
      const empty=document.createElement('li');empty.className='message-empty';empty.textContent='Your messages appear here.';nodes.push(empty);
    }
    if(token!==opening || !visibleThread()) return;
    threadRows=rows; lastThread=signature; list.replaceChildren(...nodes);
    const previous=older && oldFirst && list.querySelector('[data-message-id="'+oldFirst+'"]');
    if(previous) previous.scrollIntoView({block:'start'});
    else list.lastElementChild?.scrollIntoView({block:'nearest'});
    if(rows[0] && trusted(target.id,key)) {
      seen[target.id]=rows[0].sent_at; storeLocal('seen',seen);
      if(summaries.has(target.id)) summaries.get(target.id).unread=0;
    }
  } finally {
    threadBusy=false;
    if (visibleThread() && token!==opening) loadThread().catch(error=>message('chat-status',error.message));
  }
}
function clearAttachment() {
  photo=null; $('photo').value=''; $('attachment').hidden=true;
}
$('remove-attachment').onclick=clearAttachment;
$('attach').onclick=()=>$('photo').click();
$('photo').onchange=async () => {
  const target=peer?.id;
  const file=$('photo').files?.[0];
  if(!file) return;
  try {
    if(!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size>8_000_000) throw Error('Choose a JPG, PNG, or WebP under 8 MB.');
    const url=URL.createObjectURL(file);
    const image=new Image();
    try { image.src=url; await image.decode(); }
    finally { URL.revokeObjectURL(url); }
    const scale=Math.min(1,740/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    let data=canvas.toDataURL('image/jpeg',.76);
    if(!imageOK(data)) data=canvas.toDataURL('image/jpeg',.53);
    if(!imageOK(data)) throw Error('This photo is too large after compression.');
    if(peer?.id!==target || !visibleThread()) return;
    photo=data; message('attachment-name',file.name); $('attachment').hidden=false;
    message('chat-status');
  } catch(error) { message('chat-status',error.message); }
};
$('emoji').onclick=()=>{ $('emoji-panel').hidden=!$('emoji-panel').hidden; };
for(const symbol of ['😀','😂','❤️','🔥','👍','👀','😭','🤝']) {
  $('emoji-panel').append(button(symbol,() => {
    const field=$('message');
    if(field.value.length+symbol.length<=field.maxLength) field.setRangeText(symbol,field.selectionStart,field.selectionEnd,'end');
    $('emoji-panel').hidden=true;
    field.focus();
  }));
}
$('message').addEventListener('keydown',event => {
  if(prefs.enterToSend && event.key==='Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault(); $('compose').requestSubmit();
  }
});
$('compose').onsubmit=async event => {
  event.preventDefault();
  const target=peer, targetKey=peerKey, body=$('message').value.trim(), image=photo;
  const send=event.currentTarget.querySelector('[type=submit]');
  if(!target || !trusted(target.id,targetKey) || !connected(target.id) || (!body && !image) || !privateKey || send.disabled) return;
  send.disabled=true; message('chat-status');
  try {
    const row={id:crypto.randomUUID(),sender:account.id,recipient:target.id};
    const payload=image?{...row,body,photo:image}:{...row,body};
    const ciphertext=await openpgp.encrypt({
      message:await openpgp.createMessage({text:JSON.stringify(payload)}),
      encryptionKeys:[publicKey,targetKey],signingKeys:privateKey
    });
    checked(await db.from('texting_messages').insert({...row,ciphertext}));
    if(peer?.id===target.id) { $('message').value=''; clearAttachment(); await loadThread(); }
    refreshInbox();
  } catch(error) { message('chat-status',error.message); }
  finally{send.disabled=false;}
};

let pendingLink, camera;

function deviceOptions() {
  $('signin-form').hidden = $('legacy-form').hidden = true;
  $('device-unlock').hidden = $('switch-account').hidden = false;
  message('auth-status','Approve this phone from a signed-in device, or use your saved recovery code.');
}

function keySnapshot() {
  return {armor:privateKey.armor(),pins:readLocal(keyFor('pins'),{})};
}

async function finishDeviceRestore(snapshot) {
  const user = account;
  if (typeof snapshot?.armor !== 'string') throw Error('The saved key is invalid.');
  const pins = Object.fromEntries(Object.entries(snapshot.pins || {}).filter(([id,value]) =>
    /^[0-9a-f-]{36}$/i.test(id) && typeof value === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(value)));
  await TextingKeys.restore(user.id,snapshot.armor,await getKey(user.id,true));
  storeLocal('pins',{...pins,...readLocal(keyFor('pins'),{})});
  $('device-unlock').hidden = $('switch-account').hidden = true;
  try { await enter(user); }
  catch (error) {
    if (!privateKey) throw error;
    message('inbox-status',error.message);
  }
}

async function stopLink() {
  const link = pendingLink;
  pendingLink = null;
  $('link-offer').hidden = true;
  $('start-link').hidden = false;
  message('link-code');
  if (link) {
    clearTimeout(link.timer);
    await db.from('texting_device_links').delete().eq('owner',link.owner).eq('slot',link.slot);
  }
}
async function checkLink(link) {
  if (pendingLink !== link) return;
  if (Date.now() >= link.expires) {
    await stopLink();
    message('auth-status','Link code expired. Start a new link.');
    return;
  }
  try {
    const row = checked(await db.from('texting_device_links').select('capsule').eq('owner',link.owner).eq('slot',link.slot).maybeSingle());
    if (pendingLink !== link) return;
    if (row?.capsule) {
      const snapshot = await TextingDevices.open('link',link.code,link.owner,row.capsule);
      if (pendingLink !== link) return;
      await finishDeviceRestore(snapshot);
      await stopLink();
      return;
    }
  } catch (error) {
    if (pendingLink !== link) return;
    message('auth-status',error.message);
  }
  link.timer = setTimeout(()=>checkLink(link),2400);
}
$('start-link').onclick = async () => {
  const trigger = $('start-link');
  trigger.disabled = true;
  try {
    const owner = account.id;
    const code = TextingDevices.newCode('link');
    const slot = await TextingDevices.slot(code);
    checked(await db.from('texting_device_links').insert({owner,slot}));
    pendingLink = {owner,code,slot,expires:Date.now()+TextingDevices.windowMs};
    $('recovery-form').hidden = true;
    $('link-offer').hidden = false;
    message('link-code',code);
    const qr = $('link-qr');
    qr.hidden = true;
    try {
      await TextingQR.draw(qr,code,{width:214,margin:2,errorCorrectionLevel:'M'});
      qr.hidden = false;
    } catch { /* The link code is also available as text. */ }
    trigger.hidden = true;
    message('auth-status','Waiting for approval. This code expires in 10 minutes.');
    checkLink(pendingLink);
  } catch (error) { message('auth-status',error.message); }
  finally { trigger.disabled = false; }
};
$('copy-link').onclick = async () => {
  if (!pendingLink) return;
  try { await navigator.clipboard.writeText(pendingLink.code); message('auth-status','Link code copied.'); }
  catch { message('auth-status','Select the link code to copy it.'); }
};
$('cancel-link').onclick = async () => {
  await stopLink();
  deviceOptions();
};
$('show-recovery').onclick = async () => {
  $('recovery-form').hidden = false;
  await stopLink();
  $('recovery-code').focus();
};
$('recovery-form').onsubmit = async event => {
  event.preventDefault();
  const submit = event.currentTarget.querySelector('button');
  submit.disabled = true;
  try {
    const row = checked(await db.from('texting_key_backups').select('capsule').eq('owner',account.id).maybeSingle());
    if (!row) throw Error('There is no recovery backup saved for this account.');
    await finishDeviceRestore(await TextingDevices.open('recovery',$('recovery-code').value,account.id,row.capsule));
    $('recovery-code').value = '';
  } catch (error) { message('auth-status',error.message); }
  finally { submit.disabled = false; }
};

function stopCamera() {
  if (!camera) return;
  camera.cancelled = true;
  camera.stream?.getTracks().forEach(track=>track.stop());
  camera.video.srcObject = null;
  camera.video.hidden = true;
  camera = null;
}
async function scanLink(video, input, status) {
  if (!navigator.mediaDevices?.getUserMedia || !globalThis.TextingQR) throw Error('Camera unavailable. Paste the link code instead.');
  stopCamera();
  const scan = {video,cancelled:false};
  camera = scan;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
    if (scan.cancelled) { stream.getTracks().forEach(track=>track.stop()); return; }
    scan.stream = stream;
    video.srcObject = stream;
    video.hidden = false;
    await video.play();
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d',{willReadFrequently:true});
    if (!context) throw Error();
    let lastScan = 0;
    function frame(now) {
      if (scan.cancelled) return;
      if (video.readyState >= 2 && now-lastScan > 200) {
        lastScan = now;
        const scale = Math.min(1,480/video.videoWidth);
        canvas.width = Math.round(video.videoWidth*scale);
        canvas.height = Math.round(video.videoHeight*scale);
        context.drawImage(video,0,0,canvas.width,canvas.height);
        const pixels = context.getImageData(0,0,canvas.width,canvas.height);
        const found = TextingQR.scan(pixels.data,canvas.width,canvas.height,{inversionAttempts:'dontInvert'});
        if (found?.data.startsWith('ZASO-LINK-1:')) {
          input.value = found.data;
          status.textContent = 'Code scanned. Tap Approve device to continue.';
          stopCamera();
          return;
        }
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  } catch {
    if (camera === scan) stopCamera();
    if (scan.cancelled && !video.isConnected) return;
    throw Error('Could not open the camera. Paste the link code instead.');
  }
}

function settingAction(label, run, region, style = 'primary') {
  const node = document.createElement('button');
  node.type = 'button';
  node.className = style;
  node.textContent = label;
  node.onclick = async () => {
    node.disabled = true;
    try { await run(); }
    catch(error) { region.textContent = error.message; }
    finally { node.disabled = false; }
  };
  return node;
}
function statusRegion() {
  const region = document.createElement('div');
  region.className = 'status';
  region.setAttribute('role','status');
  return region;
}

function renderDeviceSettings(content) {
  const link = settingCard('Approve a phone you have in front of you. Scan its QR code or enter the code shown on its screen.');
  const title = document.createElement('h2');
  title.textContent = 'Link a device';
  link.prepend(title);
  const label = document.createElement('label');
  const field = document.createElement('input');
  field.id = 'approve-link-code';
  field.placeholder = 'ZASO-LINK-1:…';
  field.autocomplete = 'off';
  field.autocapitalize = 'none';
  field.spellcheck = false;
  label.htmlFor = field.id;
  label.textContent = 'Device link code';
  const video = document.createElement('video');
  video.className = 'device-scan';
  video.hidden = true;
  video.playsInline = video.muted = true;
  const linkStatus = statusRegion();
  link.classList.add('device-form');
  link.append(video,settingAction('Scan QR code',()=>scanLink(video,field,linkStatus),linkStatus,'text-button'),label,field,
    settingAction('Approve device',async () => {
      stopCamera();
      const code = field.value.trim();
      const slot = await TextingDevices.slot(code);
      const capsule = await TextingDevices.seal('link',code,account.id,keySnapshot());
      const approval = checked(await db.from('texting_device_links').update({capsule}).eq('owner',account.id).eq('slot',slot).is('capsule',null).select('slot').maybeSingle());
      if (!approval) throw Error('That link code expired, was already used, or belongs to another account.');
      field.value = '';
      linkStatus.textContent = 'Device approved. Your other phone can now open Chats.';
    },linkStatus),linkStatus);
  const backup = settingCard('Keep a recovery code in your password manager. You can restore your encrypted chats with it if you lose every linked phone.');
  const backupTitle = document.createElement('h2');
  backupTitle.textContent = 'Recovery backup';
  backup.prepend(backupTitle);
  const backupStatus = statusRegion();
  const controls = document.createElement('div');
  const prepare = settingAction('Create recovery code',() => {
    const code = TextingDevices.newCode('recovery');
    const value = document.createElement('code');
    value.className = 'backup-code';
    value.textContent = code;
    const copy = settingAction('Copy recovery code',async () => {
      await navigator.clipboard.writeText(code);
      backupStatus.textContent = 'Code copied. Store it somewhere safe, then save the backup.';
    },backupStatus,'text-button');
    const save = settingAction('Save encrypted backup',async () => {
      const capsule = await TextingDevices.seal('recovery',code,account.id,keySnapshot());
      checked(await db.from('texting_key_backups').upsert({owner:account.id,capsule}));
      controls.replaceChildren();
      backupStatus.textContent = 'Backup saved. This recovery code replaces any previous one.';
    },backupStatus);
    controls.replaceChildren(value,copy,save);
    backupStatus.textContent = 'Save this code somewhere safe before saving the backup.';
  },backupStatus);
  backup.append(prepare,controls,backupStatus);
  content.append(link,backup);
}

function applyAppearance() {
  document.body.classList.toggle('dim',prefs.appearance==='dim');
  message('appearance-label',prefs.appearance==='dim'?'Dim':'Dark');
}
function settingCard(text) {
  const card=document.createElement('div'); card.className='detail-card';
  const p=document.createElement('p'); p.textContent=text; card.append(p);
  return card;
}
const settingTitles={account:'Account',security:'Privacy & Security',notifications:'Notifications',appearance:'Appearance',storage:'Data & Storage',chat:'Chat Settings',help:'Help',about:'About'};
function updatePref(id,value) { prefs[id]=value;storeLocal('prefs',prefs); }
function toggleSetting(card,label,id,defaultValue=false) {
  const row=document.createElement('label'); row.textContent=label;
  const check=document.createElement('input'); check.type='checkbox'; check.checked=prefs[id]??defaultValue;
  check.onchange=()=>updatePref(id,check.checked);row.append(check);card.append(row);
}
function renderPushSettings(content) {
  const card = settingCard('Get an alert for new messages even when Texting is closed. Alerts show “New message” on this phone.');
  const status = statusRegion();
  const action = document.createElement('button');
  action.type = 'button';
  action.className = 'primary';
  action.disabled = true;
  let prepared;
  let connecting = false;
  function render() {
    const enabled = prepared?.subscription && prefs.pushEnabled && Notification.permission !== 'denied';
    action.textContent = connecting ? 'Connecting…' : !prepared ? 'Retry connection' : enabled ? 'Turn off push alerts' : 'Enable push alerts';
    action.disabled = connecting || Notification.permission === 'denied';
  }
  async function connect() {
    connecting = true;
    status.textContent = 'Connecting to the push service…';
    render();
    try {
      prepared = await TextingPush.prepare();
      status.textContent = '';
    } catch(error) {
      status.textContent = error.message;
    } finally {
      connecting = false;
      render();
    }
  }
  card.append(action,status);
  content.prepend(card);
  if (!TextingPush.supported()) {
    action.hidden = true;
    status.textContent = 'Push alerts need a supported phone. On iPhone, open Texting from the Home Screen in iOS 16.4 or later.';
    return;
  }
  if (Notification.permission === 'denied') {
    render();
    status.textContent = 'Enable Zaso Texting notifications in your phone’s settings, then reopen Texting.';
    return;
  }
  connect();
  action.onclick = async () => {
    if (!prepared) {
      await connect();
      return;
    }
    action.disabled = true;
    const turningOff = !!(prepared.subscription && prefs.pushEnabled);
    try {
      if (turningOff) {
        await TextingPush.disable(prepared);
        updatePref('pushEnabled',false);
        status.textContent = 'Push alerts are off on this phone.';
      } else {
        await TextingPush.enable(prepared);
        updatePref('pushEnabled',true);
        status.textContent = 'Push alerts are on for this phone.';
      }
    } catch(error) {
      status.textContent = Notification.permission === 'denied'
        ? 'Allow Zaso Texting notifications in your phone’s settings, then reopen Texting.'
        : error.message;
    } finally {
      render();
    }
  };
}

function openSetting(id) {
  stopCamera();
  message('detail-title',settingTitles[id]);
  const content=$('detail-content');content.replaceChildren();
  let card;
  if(id==='account') {
    card=settingCard(display(profile)+' · @'+profile.username);
    const a=document.createElement('a');a.href='../dashboard.html';a.textContent='Open zaso.cc dashboard';a.target='_blank';a.rel='noopener';card.append(a);
  } else if(id==='security') {
    card=settingCard('Your account fingerprint. Compare it with contacts over a trusted channel.');
    const value=document.createElement('code');value.textContent=fingerprint(publicKey);card.append(value);
    card.append(document.createElement('br'),button('Copy fingerprint',async()=>navigator.clipboard.writeText(value.textContent),'primary'));
  } else if(id==='notifications') {
    card=settingCard('Unread badges update while Texting is open.');toggleSetting(card,'Vibrate in the app','vibrate');
  } else if(id==='appearance') {
    card=settingCard('Choose your chat appearance.');
    const select=document.createElement('select'); select.setAttribute('aria-label','Chat appearance');
    for(const [value,label] of [['dark','Dark'],['dim','Dim']]) select.add(new Option(label,value));
    select.value=prefs.appearance || 'dark';select.onchange=()=>{updatePref('appearance',select.value);applyAppearance();};card.append(select);
  } else if(id==='storage') {
    card=settingCard('This browser stores your private key. Keep its site data to retain access to your account’s encrypted history.');
  } else if(id==='chat') {
    card=settingCard('Choose how the message composer behaves.');toggleSetting(card,'Enter sends a message','enterToSend');toggleSetting(card,'Show timestamps','timestamps',true);
  } else if(id==='help') {
    card=settingCard('Find a username, accept a request, and compare fingerprints to start chatting.');
    const link=document.createElement('a');link.href='mailto:llogalboant@gmail.com';link.textContent='Contact support';card.append(link);
  } else {
    card=settingCard('Zaso Texting · Direct messages and photos use signed OpenPGP encryption.');
  }
  content.append(card);
  if (id === 'security') renderDeviceSettings(content);
  if (id === 'notifications') renderPushSettings(content);
  show('setting-detail');
}
document.addEventListener('click',event=>{
  const link=event.target.closest('button[data-screen], button[data-filter], button[data-setting]');
  if(!link||!privateKey)return;
  if(link.dataset.screen) { lastThread='';show(link.dataset.screen); }
  if(link.dataset.filter) { currentFilter=link.dataset.filter;show('inbox'); }
  if(link.dataset.setting) openSetting(link.dataset.setting);
});

async function boot() {
  if(!mobile || !standalone) return;
  $('install-page').hidden=true; $('app').hidden=false;
  if(!deployed() || !globalThis.crypto?.subtle || !globalThis.indexedDB) {
    message('auth-status','Texting needs a connection and secure browser storage to start.');return;
  }
  const result=await db.auth.getUser();
  if(result.data.user) {
    $('signin-form').hidden=true;
    message('auth-status','Opening your encrypted inbox…');
    try { await enter(result.data.user); }
    catch(error) { message('auth-status',error.message);$('switch-account').hidden=false; }
  }
  db.auth.onAuthStateChange((_event,session) => {
    if(account && session?.user.id!==account.id) location.reload();
  });
  navigator.serviceWorker?.addEventListener('message', event => {
    if (event.data?.type === 'texting-open-inbox' && privateKey) {
      show('inbox');
      refreshInbox();
    }
  });
  setInterval(()=>{if(!document.hidden) refreshInbox();},5000);
  addEventListener('visibilitychange',()=>{
    if(document.hidden) stopCamera();
    else refreshInbox();
  });
}
boot().catch(error=>message('auth-status',error.message));
