const { contextBridge, ipcRenderer: r } = require('electron');
contextBridge.exposeInMainWorld('api', {
  get: () => r.invoke('get'),
  set: s => r.invoke('set', s),
  select: id => r.invoke('select', id),
  remove: id => r.invoke('remove', id),
  pick: () => r.invoke('pick'),
  inject: () => r.invoke('inject'),
  copy: t => r.invoke('copy', t),
  reload: (id, url) => r.invoke('reload', id, url),
  version: () => r.invoke('ver'),
  updCheck: () => r.invoke('upd:check'),
  updDownload: () => r.invoke('upd:download'),
  updInstall: () => r.invoke('upd:install'),
  onUpd: fn => r.on('upd', (e, d) => fn(d))
});
