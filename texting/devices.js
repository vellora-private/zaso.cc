'use strict';
const TextingDevices = (() => {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const windowMs = 10 * 60 * 1000;
  const prefix = {link:'ZASO-LINK-1:', recovery:'ZASO-RECOVERY-1:'};
  function pack(bytes) {
    let binary = '';
    for (let i=0; i<bytes.length; i+=16384) binary += String.fromCharCode(...bytes.subarray(i,i+16384));
    return btoa(binary).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  }
  const unpack = value => Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')), ch => ch.charCodeAt(0));
  const newCode = type => prefix[type] + pack(crypto.getRandomValues(new Uint8Array(32)));
  function readCode(type, code) {
    const value = code.trim();
    const token = value.slice(prefix[type].length);
    if (!value.startsWith(prefix[type]) || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw Error('Check the code and try again.');
    const payload = unpack(token);
    if (pack(payload) !== token) throw Error('Check the code and try again.');
    return payload;
  }
  async function slot(code) {
    const digest = await crypto.subtle.digest('SHA-256',readCode('link',code));
    return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
  }
  async function seal(type, code, owner, value) {
    const key = await crypto.subtle.importKey('raw',readCode(type,code),'AES-GCM',false,['encrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode('zaso-texting:'+type+':'+owner)},key,encoder.encode(JSON.stringify(value)));
    return pack(iv) + '.' + pack(new Uint8Array(ciphertext));
  }
  async function open(type, code, owner, capsule) {
    const key = await crypto.subtle.importKey('raw',readCode(type,code),'AES-GCM',false,['decrypt']);
    try {
      const [iv,ciphertext] = capsule.split('.');
      const clear = await crypto.subtle.decrypt({name:'AES-GCM',iv:unpack(iv),additionalData:encoder.encode('zaso-texting:'+type+':'+owner)},key,unpack(ciphertext));
      return JSON.parse(decoder.decode(clear));
    } catch {
      throw Error('This code did not unlock the saved key.');
    }
  }
  return {windowMs,newCode,slot,seal,open};
})();
