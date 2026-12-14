/* Sincroniza os dados com o Google Drive. Dois celulares, duas contas Google diferentes:
   um cria o diário (vira dono do arquivo no Drive dele) e compartilha com a conta do outro;
   o outro conecta "a um diário existente" e escolhe esse arquivo compartilhado pelo seletor do Google.
   Só entra em ação se BEBEDIARIO_CONFIG.GOOGLE_CLIENT_ID e GOOGLE_API_KEY estiverem preenchidos
   em config.js. Sem isso (ou sem internet), o app inteiro continua funcionando 100% local. */

const Drive = (() => {
  const SCOPE = 'https://www.googleapis.com/auth/drive.file';
  const FILE_NAME = 'bebediario-dados.json';
  const FLAG_KEY = 'bebediario:driveConnected';
  const FILEID_KEY = 'bebediario:driveFileId';
  const OWNER_KEY = 'bebediario:driveOwner'; // '1' se este celular criou o arquivo

  let tokenClient = null;
  let accessToken = null;
  let tokenExpiresAt = 0;
  let gisLoaded = false;
  let pickerLoaded = false;
  let syncTimer = null;
  let syncing = false;

  function clientId() { return (window.BEBEDIARIO_CONFIG && window.BEBEDIARIO_CONFIG.GOOGLE_CLIENT_ID) || ''; }
  function apiKey() { return (window.BEBEDIARIO_CONFIG && window.BEBEDIARIO_CONFIG.GOOGLE_API_KEY) || ''; }
  function configured() { return !!clientId(); }
  function isConnected() { return localStorage.getItem(FLAG_KEY) === '1'; }

  function loadScript(src, cb) {
    const s = document.createElement('script');
    s.src = src; s.async = true;
    s.onload = cb;
    s.onerror = () => App.toast('Sem internet pra falar com o Google agora');
    document.head.appendChild(s);
  }
  function loadGis(cb) {
    if (gisLoaded) { cb(); return; }
    loadScript('https://accounts.google.com/gsi/client', () => { gisLoaded = true; cb(); });
  }
  function loadPicker(cb) {
    if (pickerLoaded) { cb(); return; }
    loadScript('https://apis.google.com/js/api.js', () => {
      gapi.load('picker', () => { pickerLoaded = true; cb(); });
    });
  }

  function ensureTokenClient(cb) {
    loadGis(() => {
      if (!tokenClient) {
        tokenClient = google.accounts.oauth2.initTokenClient({
          client_id: clientId(), scope: SCOPE, callback: () => {}, error_callback: () => {}
        });
      }
      cb();
    });
  }

  function requestToken(interactive, cb) {
    if (!configured()) { cb(false); return; }
    ensureTokenClient(() => {
      if (accessToken && Date.now() < tokenExpiresAt - 60000) { cb(true); return; }
      tokenClient.callback = (resp) => {
        if (resp && resp.access_token) {
          accessToken = resp.access_token;
          tokenExpiresAt = Date.now() + (resp.expires_in ? resp.expires_in * 1000 : 3500 * 1000);
          cb(true);
        } else cb(false);
      };
      tokenClient.error_callback = () => cb(false);
      tokenClient.requestAccessToken({ prompt: interactive ? 'consent' : '' });
    });
  }

  function apiFetch(url, opts) {
    opts = opts || {};
    opts.headers = Object.assign({ Authorization: 'Bearer ' + accessToken }, opts.headers || {});
    return fetch(url, opts);
  }

  // ---------- conectar (dois caminhos) ----------
  function connectNew() {
    if (!configured()) { alertNaoConfigurado(); return; }
    requestToken(true, (ok) => {
      if (!ok) { App.toast('Não deu pra conectar. Tente de novo.'); return; }
      App.toast('Criando o diário no Drive...');
      createFile((fileId) => {
        if (!fileId) { App.toast('Não consegui criar o arquivo no Drive.'); return; }
        localStorage.setItem(FILEID_KEY, fileId);
        localStorage.setItem(FLAG_KEY, '1');
        localStorage.setItem(OWNER_KEY, '1');
        renderStatus();
        sync();
        setTimeout(() => {
          alert('Diário criado no seu Google Drive!\n\nAgora compartilhe esse arquivo com a outra pessoa: abra o app do Google Drive (ou drive.google.com), procure "bebediario-dados.json", toque em Compartilhar e dê permissão de Editor para o e-mail do Google dela.\n\nNo celular dela, use a opção "Já existe um diário" e escolha esse arquivo.');
        }, 400);
      });
    });
  }

  function connectExisting() {
    if (!configured()) { alertNaoConfigurado(); return; }
    if (!apiKey()) { alert('Falta a chave do Google (GOOGLE_API_KEY) em config.js pra abrir o seletor de arquivos. Veja o guia de instalação.'); return; }
    requestToken(true, (ok) => {
      if (!ok) { App.toast('Não deu pra conectar. Tente de novo.'); return; }
      openPicker((fileId) => {
        if (!fileId) { App.toast('Nenhum arquivo escolhido.'); return; }
        localStorage.setItem(FILEID_KEY, fileId);
        localStorage.setItem(FLAG_KEY, '1');
        localStorage.setItem(OWNER_KEY, '0');
        renderStatus();
        App.toast('Conectado! Sincronizando...');
        sync();
      });
    });
  }

  function openPicker(cb) {
    loadPicker(() => {
      const view = new google.picker.DocsView(google.picker.ViewId.DOCS)
        .setMimeTypes('application/json')
        .setIncludeFolders(false)
        .setOwnedByMe(false);
      const picker = new google.picker.PickerBuilder()
        .addView(view)
        .setOAuthToken(accessToken)
        .setDeveloperKey(apiKey())
        .setTitle('Escolha o arquivo bebediario-dados.json compartilhado')
        .setCallback((data) => {
          if (data.action === google.picker.Action.PICKED && data.docs && data.docs[0]) {
            cb(data.docs[0].id);
          } else if (data.action === google.picker.Action.CANCEL) {
            cb(null);
          }
        })
        .build();
      picker.setVisible(true);
    });
  }

  function disconnect() {
    if (confirm('Desconectar do Google Drive? Os dados continuam salvos neste celular.')) {
      localStorage.removeItem(FLAG_KEY);
      localStorage.removeItem(FILEID_KEY);
      localStorage.removeItem(OWNER_KEY);
      localStorage.removeItem('bebediario:lastSync');
      accessToken = null;
      renderStatus();
      App.toast('Desconectado do Google Drive');
    }
  }

  function alertNaoConfigurado() {
    alert('A sincronização pelo Google Drive ainda não foi configurada. Veja o guia de instalação para colar o Client ID e a chave da API em config.js.');
  }

  function createFile(cb) {
    const metadata = { name: FILE_NAME, mimeType: 'application/json' };
    const boundary = '-------bebediario';
    const body =
      '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(metadata) + '\r\n' +
      '--' + boundary + '\r\nContent-Type: application/json\r\n\r\n' + JSON.stringify(App._internal.data) + '\r\n' +
      '--' + boundary + '--';
    apiFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
      method: 'POST',
      headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
      body
    }).then(r => r.json()).then(json => {
      if (json.id) cb(json.id); else cb(null);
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
    const fileId = localStorage.getItem(FILEID_KEY);
    if (!fileId) return;
    syncing = true;
    requestToken(false, (ok) => {
      if (!ok) { syncing = false; renderStatus('Não foi possível renovar a conexão — toque pra reconectar'); return; }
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
            try { App.go(document.querySelector('.screen.active').id.replace('screen-', '')); } catch (e) {}
          } else {
            renderStatus('Falha ao enviar pro Drive — toque pra tentar de novo');
          }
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
    const connectedRow = document.getElementById('drive-connected-row');
    const disconnectedBlock = document.getElementById('drive-disconnected-block');
    const naoConfig = document.getElementById('drive-not-configured');
    if (!connectedRow) return;

    if (!configured()) {
      naoConfig.style.display = 'flex';
      connectedRow.style.display = 'none';
      disconnectedBlock.style.display = 'none';
      return;
    }
    naoConfig.style.display = 'none';

    if (!isConnected()) {
      connectedRow.style.display = 'none';
      disconnectedBlock.style.display = 'block';
      return;
    }
    disconnectedBlock.style.display = 'none';
    connectedRow.style.display = 'flex';
    const title = document.getElementById('drive-status-title');
    const sub = document.getElementById('drive-status-sub');
    const owner = localStorage.getItem(OWNER_KEY) === '1';
    title.textContent = owner ? 'Conectado — dono do diário' : 'Conectado — diário compartilhado';
    if (customMsg) { sub.textContent = customMsg; return; }
    const last = localStorage.getItem('bebediario:lastSync');
    sub.textContent = last ? ('Última sincronização: ' + new Date(last).toLocaleString('pt-BR')) : 'Sincronizando...';
  }

  window.addEventListener('online', sync);
  document.addEventListener('DOMContentLoaded', () => {
    renderStatus();
    if (isConnected()) sync();
  });

  return { connectNew, connectExisting, disconnect, renderStatus, scheduleSync, sync };
})();
