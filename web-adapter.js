'use strict';

// Small compatibility layer for the static web app. Data remains on this device.
const webStore = (name) => ({
  async get(key) { const raw = localStorage.getItem(name + ':' + key); return raw ? {[key]: JSON.parse(raw)} : {}; },
  async set(values) { for (const [key, value] of Object.entries(values)) localStorage.setItem(name + ':' + key, JSON.stringify(value)); },
});

window.chrome = window.chrome || {};
const nativeExtensionRuntime=!!chrome.runtime?.id&&!!chrome.tabs?.create;
if(!nativeExtensionRuntime){
  chrome.__blogatlasWebApp = true;
  if (!chrome.storage) chrome.storage = {local: webStore('blogatlas'), session: webStore('blogatlas-session'), onChanged: {addListener() {}}};
  chrome.permissions = {request: async () => true};
  chrome.tabs = {async create({url}) { window.open(url, '_blank', 'noopener,noreferrer'); return {}; },async getCurrent() { return null; }};
}
