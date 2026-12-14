/* Sincroniza os dados com o Google Drive da pessoa (arquivo próprio, visível na conta dela).
   Só entra em ação se BEBEDIARIO_CONFIG.GOOGLE_CLIENT_ID estiver preenchido em config.js.
   Sem isso (ou sem internet), o app inteiro continua funcionando 100% local. */

const Drive = (() => {
  const SCOPE = 'https://www.googleapis.com/auth/drive.file';
  const FILE_NAME = 'bebediario-dados.json';
  const FLAG_KEY = 'bebediario:driveConnected';
  const FILEID_KEY = 'bebediario:driveFileId';

  let tokenClient = null;
  let accessToken = null;
  let tokenExpiresAt = 0;
  let gisLoaded = false;
  let syncTimer = null;
  let syncing = false;

  function clientId() {
    return (window.BEBEDIARIO_CONFIG && window.BEBEDIARIO_CONFIG.GOOGLE_CLIENT_ID) || '';
  }
  function configured() { return !!clientId(); }
  function isConnected() { return localStorage.getItem(FLAG_KEY) === '1'; }

  function loadGis(cb) {
    if (gisLoaded) { cb(); return; }
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => { gisLoaded = true; cb(); };
    s.onerror = () => App.toast('Sem internet pra conectar o Google agora');
    document.head.appendChild(s);
  }

  function ensureTokenClient(cb) {
    loadGis(() => {
      if (!tokenClient) {
        tokenClient = google.accounts.oauth2.initTokenClient({
          client_id: clientId(),
          scope: SCOPE,
          callback: (resp) => {
            if (resp && resp.access_token) {
              accessToken = resp.access_token;
              tokenExpiresAt = Date.now() + (resp.expires_in ? resp.expires_in * 1000 : 3500 * 1000);
              localStorage.setItem(FLAG_KEY, '1');
              renderStatus();
              cb && cb(true);
            } else {
              cb && cb(false);
            }
          },
          error_callback: () => { cb && cb(false); }
        });
      }
      cb._ready = true;
    });
  }

  function requestToken(interactive, cb) {
    if (!configured()) { cb(false); return; }
    ensureTokenClient(() => {
      if (accessToken && Date.now() < tokenExpiresAt - 60000) { cb(true); return; }
      const prevCb = tokenClient.callback;
      tokenClient.callback = (resp) => {
        if (resp && resp.access_token) {
          accessToken = resp.access_token;
          tokenExpiresAt = Date.now() + (resp.expires_in ? resp.expires_in * 1000 : 3500 * 1000);
          localStorage.setItem(FLAG_KEY, '1');
          renderStatus();
          cb(true);
        } else {
          cb(false);
        }
      };
      tokenClient.requestAccessToken({ prompt: interactive ? 'consent' : '' });
    });
  }

  function toggleSignIn() {
    if (!configured()) {
      alert('A sincronização pelo Google Drive ainda não foi configurada. Veja o guia de instalação para colar o Client ID em config.js.');
      return;
    }
    if (isConnected()) {
      if (confirm('Desconectar do Google Drive? Os dados continuam salvos neste celular.')) {
        localStorage.removeItem(FLAG_KEY);
        accessToken = null;
        renderStatus();
        App.toast('Desconectado do Google Drive');
      }
      return;
    }
    requestToken(true, (ok) => {
      if (ok) { App.toast('Conectado! Sincronizando...'); sync(); }
      else App.toast('Não deu pra conectar. Tente de novo.');
    });
  }

  function apiFetch(url, opts) {
    opts = opts || {};
    opts.headers = Object.assign({ Authorization: 'Bearer ' + accessToken }, opts.headers || {});
    return fetch(url, opts);
  }

  function findOrCreateFile(cb) {
    const savedId = localStorage.getItem(FILEID_KEY);
    if (savedId) { cb(savedId); return; }
    const q = encodeURIComponent("name='" + FILE_NAME + "' and trashed=false");
    apiFetch('https://www.googleapis.com/drive/v3/files?q=' + q + '&spaces=drive&fields=files(id,name)')
      .then(r => r.json())
      .then(json => {
        if (json.files && json.files.length) {
          localStorage.setItem(FILEID_KEY, json.files[0].id);
          cb(json.files[0].id);
        } else {
          createFile(cb);
        }
      })
      .catch(() => cb(null));
  }

  function createFile(cb) {
    const metadata = { name: FILE_NAME, mimeType: 'application/json' };
    const boundary = '-------bebediario';
    const body =
      '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(metadata) + '\r\n' +
      '--' + boundary + '\r\nContent-Type: application/json\r\n\r\n' + JSON.stringify({ baby: null, entries: [] }) + '\r\n' +
      '--' + boundary + '--';
    apiFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
      method: 'POST',
      headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
      body
    }).then(r => r.json()).then(json => {
      if (json.id) { localStorage.setItem(FILEID_KEY, json.id); cb(json.id); }
      else cb(null);
    }).catch(() => cb(null));
  }

  function downloadRemote(fileId, cb) {
    apiFetch('https://www.googleapis.com/drive/v3/files/' + fileId + '?alt=media')
      .then(r => { if (!r.ok) throw new Error('download falhou'); return r.text(); })
      .then(txt => { try { cb(JSON.parse(txt)); } catch (e) { cb(null); } })
      .catch(() => cb(null));
  }

  function uploadRemote(fileId, payload, cb) {
    apiFetch('https://www.googleapis.com/upload/drive/v3/files/' + fileId + '?uploadType=media', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(r => cb(r.ok)).catch(() => cb(false));
  }

  function mergeData(local, remote) {
    if (!remote) return local;
    const map = new Map();
    (local.entries || []).forEach(e => map.set(e.id, e));
    (remote.entries || []).forEach(e => {
      const ex = map.get(e.id);
      if (!ex || new Date(e.updatedAt || 0) > new Date(ex.updatedAt || 0)) map.set(e.id, e);
    });
    let baby = local.baby;
    if (remote.baby && (!local.baby || new Date(remote.baby.updatedAt || 0) > new Date(local.baby.updatedAt || 0))) {
      baby = remote.baby;
    }
    return { baby, entries: Array.from(map.values()) };
  }

  function sync() {
    if (!configured() || !isConnected() || !navigator.onLine || syncing) return;
    syncing = true;
    requestToken(false, (ok) => {
      if (!ok) { syncing = false; renderStatus('Não foi possível renovar a conexão — toque pra reconectar'); return; }
      findOrCreateFile((fileId) => {
        if (!fileId) { syncing = false; renderStatus('Erro ao acessar o Drive'); return; }
        downloadRemote(fileId, (remote) => {
          const local = App._internal.data;
          const merged = mergeData(local, remote);
          App._internal.data = merged;
          localStorage.setItem('bebediario:data', JSON.stringify(merged));
          uploadRemote(fileId, merged, (ok2) => {
            syncing = false;
            if (ok2) {
              localStorage.setItem('bebediario:lastSync', new Date().toISOString());
              renderStatus();
              if (App.go) { try { App.go(document.querySelector('.screen.active').id.replace('screen-', '')); } catch (e) {} }
            } else {
              renderStatus('Falha ao enviar pro Drive');
            }
          });
        });
      });
    });
  }

  function scheduleSync() {
    if (!configured() || !isConnected()) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(sync, 2500);
  }

  function renderStatus(customMsg) {
    const title = document.getElementById('drive-status-title');
    const sub = document.getElementById('drive-status-sub');
    if (!title) return;
    if (!configured()) {
      title.textContent = 'Sincronizar com Google Drive';
      sub.textContent = 'Ainda não configurado — veja o guia de instalação';
      return;
    }
    if (!isConnected()) {
      title.textContent = 'Sincronizar com Google Drive';
      sub.textContent = 'Toque pra conectar a conta do Google';
      return;
    }
    title.textContent = 'Conectado ao Google Drive';
    if (customMsg) { sub.textContent = customMsg; return; }
    const last = localStorage.getItem('bebediario:lastSync');
    sub.textContent = last ? ('Última sincronização: ' + new Date(last).toLocaleString('pt-BR')) : 'Sincronizando...';
  }

  window.addEventListener('online', sync);
  document.addEventListener('DOMContentLoaded', () => {
    renderStatus();
    if (isConnected()) sync();
  });

  return { toggleSignIn, renderStatus, scheduleSync, sync };
})();
