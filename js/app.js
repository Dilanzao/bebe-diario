/* Diário do Bebê — lógica do app. Dados ficam só no localStorage deste celular,
   a não ser que a pessoa conecte o Google Drive (js/drive.js). */

const App = (() => {
  const STORAGE_KEY = 'bebediario:data';
  const TIMER_KEY = 'bebediario:timers';

  let data = { baby: null, entries: [] };
  let timers = { mamada: null, sono: null }; // { startedAt, side }
  let current = { tela: 'home', mamadaTipo: 'peito', mamadaLado: 'esq', mamadaMl: 90, resumoPeriodo: 'dia' };
  let tickHandle = null;

  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2);
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) data = JSON.parse(raw);
    } catch (e) { console.error('falha ao ler dados locais', e); }
    try {
      const rawT = localStorage.getItem(TIMER_KEY);
      if (rawT) timers = JSON.parse(rawT);
    } catch (e) { /* ignore */ }
  }

  function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    if (window.Drive && Drive.scheduleSync) Drive.scheduleSync();
  }

  function saveTimers() {
    localStorage.setItem(TIMER_KEY, JSON.stringify(timers));
  }

  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.remove('show'), 1800);
  }

  function go(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    const el = document.getElementById('screen-' + id);
    if (el) el.classList.add('active');
    current.tela = id;
    document.querySelectorAll('.navbtn').forEach(b => b.classList.toggle('active', b.dataset.nav === id));
    if (id === 'home') renderHome();
    if (id === 'historico') renderHistorico();
    if (id === 'resumo') renderResumo();
    if (id === 'mais') renderMais();
    if (id === 'dadosBebe') {
      document.getElementById('db-nome').value = data.baby ? data.baby.nome : '';
      document.getElementById('db-nasc').value = data.baby ? data.baby.nascimento : '';
    }
    if (id === 'medidas') {
      document.getElementById('medida-data').value = todayIso();
    }
    if (id === 'vacina') {
      document.getElementById('vac-data').value = todayIso();
    }
    if (id === 'remedio') {
      renderRemedioRecentes();
    }
    window.scrollTo(0, 0);
  }

  function todayIso() {
    const d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function pad(n) { return String(n).padStart(2, '0'); }
  function fmtClock(ms) {
    const s = Math.floor(ms / 1000);
    return pad(Math.floor(s / 60)) + ':' + pad(s % 60);
  }
  function fmtDuration(sec) {
    if (sec < 60) return sec + 's';
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
    if (h > 0) return h + 'h' + (m ? pad(m) : '');
    return m + ' min';
  }
  function fmtHora(iso) {
    const d = new Date(iso);
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function fmtData(iso) {
    const d = new Date(iso);
    return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
  }
  function dayKey(iso) {
    const d = new Date(iso);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function dayLabel(key) {
    const todayKey = dayKey(new Date().toISOString());
    const y = new Date(); y.setDate(y.getDate() - 1);
    const yKey = dayKey(y.toISOString());
    if (key === todayKey) return 'Hoje';
    if (key === yKey) return 'Ontem';
    const [yy, mm, dd] = key.split('-');
    return dd + '/' + mm + '/' + yy;
  }

  function calcIdade(nascIso) {
    if (!nascIso) return '—';
    const nasc = new Date(nascIso + 'T00:00:00');
    const hoje = new Date();
    let meses = (hoje.getFullYear() - nasc.getFullYear()) * 12 + (hoje.getMonth() - nasc.getMonth());
    let dias = hoje.getDate() - nasc.getDate();
    if (dias < 0) {
      meses -= 1;
      const prevMonth = new Date(hoje.getFullYear(), hoje.getMonth(), 0);
      dias += prevMonth.getDate();
    }
    if (meses < 0) return 'ainda não nasceu';
    const parts = [];
    if (meses > 0) parts.push(meses + (meses === 1 ? ' mês' : ' meses'));
    parts.push(dias + (dias === 1 ? ' dia' : ' dias'));
    return parts.join(' e ');
  }

  // ---------- CRUD ----------
  function addEntry(partial) {
    const now = new Date().toISOString();
    const entry = Object.assign({
      id: uid(), ts: now, createdAt: now, updatedAt: now, deleted: false
    }, partial);
    data.entries.push(entry);
    save();
    return entry;
  }

  function removeEntry(id) {
    const e = data.entries.find(x => x.id === id);
    if (!e) return;
    e.deleted = true;
    e.updatedAt = new Date().toISOString();
    save();
    renderHistorico();
    renderHome();
  }

  function activeEntries() {
    return data.entries.filter(e => !e.deleted);
  }

  // ---------- ONBOARDING ----------
  function finishOnboarding() {
    const nome = document.getElementById('ob-nome').value.trim();
    const nasc = document.getElementById('ob-nasc').value;
    if (!nome || !nasc) { toast('Preencha o nome e a data'); return; }
    data.baby = { nome, nascimento: nasc, updatedAt: new Date().toISOString() };
    save();
    go('home');
  }

  function salvarDadosBebe() {
    const nome = document.getElementById('db-nome').value.trim();
    const nasc = document.getElementById('db-nasc').value;
    if (!nome || !nasc) { toast('Preencha o nome e a data'); return; }
    data.baby = { nome, nascimento: nasc, updatedAt: new Date().toISOString() };
    save();
    toast('Dados salvos!');
    go('mais');
  }

  // ---------- HOME ----------
  function renderHome() {
    if (!data.baby) { go('onboarding'); return; }
    document.getElementById('home-greeting').textContent = data.baby.nome;
    document.getElementById('home-age').textContent = calcIdade(data.baby.nascimento);

    const todayKey = dayKey(new Date().toISOString());
    const todays = activeEntries().filter(e => dayKey(e.ts) === todayKey);
    const mamadas = todays.filter(e => e.type === 'mamada').length;
    const fraldas = todays.filter(e => e.type === 'fralda').length;
    const sonoSec = todays.filter(e => e.type === 'sono').reduce((a, e) => a + (e.durationSec || 0), 0);
    const ultimoPeso = activeEntries().filter(e => e.type === 'medida' && e.peso).sort((a, b) => new Date(b.ts) - new Date(a.ts))[0];

    const chips = document.getElementById('home-chips');
    chips.innerHTML = '';
    chips.appendChild(chipEl('Hoje', mamadas + (mamadas === 1 ? ' mamada' : ' mamadas')));
    chips.appendChild(chipEl('Hoje', fraldas + (fraldas === 1 ? ' fralda' : ' fraldas')));
    chips.appendChild(chipEl('Hoje', sonoSec ? fmtDuration(sonoSec) + ' de sono' : 'sem sono registrado'));
    chips.appendChild(chipEl('Último peso', ultimoPeso ? String(ultimoPeso.peso).replace('.', ',') + ' kg' : '—'));
  }
  function chipEl(top, bottom) {
    const d = document.createElement('div');
    d.className = 'chip';
    d.innerHTML = top + '<b>' + bottom + '</b>';
    return d;
  }

  // ---------- MAMADA ----------
  function mamadaSetTipo(tipo) {
    current.mamadaTipo = tipo;
    document.getElementById('seg-peito').classList.toggle('active', tipo === 'peito');
    document.getElementById('seg-mama').classList.toggle('active', tipo === 'mamadeira');
    document.getElementById('box-peito').style.display = tipo === 'peito' ? 'block' : 'none';
    document.getElementById('box-mama').style.display = tipo === 'mamadeira' ? 'block' : 'none';
  }
  function mamadaSetLado(lado) {
    current.mamadaLado = lado;
    document.getElementById('lado-esq').classList.toggle('active', lado === 'esq');
    document.getElementById('lado-dir').classList.toggle('active', lado === 'dir');
  }
  function mamadaSetMl(v, el) {
    current.mamadaMl = v;
    document.querySelectorAll('#ml-chips .pill').forEach(p => p.classList.remove('active'));
    el.classList.add('active');
    document.getElementById('ml-custom').value = '';
  }
  function mamadaCustomMl(v) {
    if (v) {
      current.mamadaMl = parseFloat(v);
      document.querySelectorAll('#ml-chips .pill').forEach(p => p.classList.remove('active'));
    }
  }
  function mamadaToggleTimer() {
    if (timers.mamada) {
      const startedAt = timers.mamada.startedAt;
      const durationSec = Math.round((Date.now() - new Date(startedAt).getTime()) / 1000);
      const lado = timers.mamada.side;
      timers.mamada = null;
      saveTimers();
      stopTick();
      document.getElementById('timerText').textContent = '00:00';
      document.getElementById('timerLab').textContent = 'toque pra iniciar';
      addEntry({ type: 'mamada', subtipo: 'peito', side: lado, durationSec, ts: startedAt });
      toast('Mamada no peito salva (' + fmtDuration(durationSec) + ')');
      go('home');
    } else {
      timers.mamada = { startedAt: new Date().toISOString(), side: current.mamadaLado };
      saveTimers();
      document.getElementById('timerLab').textContent = 'toque pra parar';
      startTick();
    }
  }
  function mamadaSalvar() {
    if (current.mamadaTipo === 'peito') {
      if (timers.mamada) { toast('Pare o cronômetro primeiro'); return; }
      toast('Toque no círculo pra cronometrar a mamada no peito');
      return;
    }
    addEntry({ type: 'mamada', subtipo: 'mamadeira', ml: current.mamadaMl });
    toast('Mamadeira salva (' + current.mamadaMl + ' ml)');
    go('home');
  }

  // ---------- SONO ----------
  function sonoToggle() {
    if (timers.sono) {
      const startedAt = timers.sono.startedAt;
      const durationSec = Math.round((Date.now() - new Date(startedAt).getTime()) / 1000);
      timers.sono = null;
      saveTimers();
      stopTick();
      document.getElementById('sonoText').textContent = '00:00';
      document.getElementById('sonoLab').textContent = 'toque: começou a dormir';
      addEntry({ type: 'sono', ts: startedAt, start: startedAt, end: new Date().toISOString(), durationSec });
      toast('Soneca de ' + fmtDuration(durationSec) + ' salva!');
      go('home');
    } else {
      timers.sono = { startedAt: new Date().toISOString() };
      saveTimers();
      document.getElementById('sonoLab').textContent = 'dormindo… toque: acordou';
      startTick();
    }
  }
  function sonoManualSalvar() {
    const data_ = todayIso();
    const ini = document.getElementById('sm-inicio').value;
    const fim = document.getElementById('sm-fim').value;
    if (!ini || !fim) { toast('Preencha início e fim'); return; }
    const start = new Date(data_ + 'T' + ini + ':00');
    let end = new Date(data_ + 'T' + fim + ':00');
    if (end < start) end = new Date(end.getTime() + 24 * 3600 * 1000);
    const durationSec = Math.round((end - start) / 1000);
    addEntry({ type: 'sono', ts: start.toISOString(), start: start.toISOString(), end: end.toISOString(), durationSec });
    toast('Soneca salva!');
    go('home');
  }

  function startTick() {
    stopTick();
    tickHandle = setInterval(updateTimers, 1000);
    updateTimers();
  }
  function stopTick() {
    if (tickHandle) { clearInterval(tickHandle); tickHandle = null; }
  }
  function updateTimers() {
    if (timers.mamada && current.tela === 'mamada') {
      const el = document.getElementById('timerText');
      if (el) el.textContent = fmtClock(Date.now() - new Date(timers.mamada.startedAt).getTime());
    }
    if (timers.sono && current.tela === 'sono') {
      const el = document.getElementById('sonoText');
      if (el) el.textContent = fmtClock(Date.now() - new Date(timers.sono.startedAt).getTime());
    }
    if (!timers.mamada && !timers.sono) stopTick();
  }

  function resumeTimersUi() {
    if (timers.mamada) {
      mamadaSetLado(timers.mamada.side);
      document.getElementById('timerLab').textContent = 'toque pra parar';
      startTick();
    }
    if (timers.sono) {
      document.getElementById('sonoLab').textContent = 'dormindo… toque: acordou';
      startTick();
    }
  }

  // ---------- FRALDA ----------
  function fraldaSalvar(kind) {
    addEntry({ type: 'fralda', kind });
    const label = kind === 'xixi' ? 'Xixi' : kind === 'coco' ? 'Cocô' : 'Os dois';
    toast(label + ' registrado');
    go('home');
  }

  // ---------- REMEDIO ----------
  function remediosRecentes() {
    const nomes = activeEntries().filter(e => e.type === 'remedio').map(e => e.nome);
    const vistos = [];
    nomes.reverse().forEach(n => { if (n && !vistos.includes(n)) vistos.push(n); });
    return vistos.slice(0, 5);
  }
  function renderRemedioRecentes() {
    const box = document.getElementById('remedio-recentes');
    const recentes = remediosRecentes();
    box.innerHTML = '';
    if (!recentes.length) { box.innerHTML = '<span style="color:var(--muted); font-size:13px;">nenhum ainda</span>'; return; }
    recentes.forEach(nome => {
      const p = document.createElement('div');
      p.className = 'pill';
      p.textContent = nome;
      p.onclick = () => { document.getElementById('rem-nome').value = nome; };
      box.appendChild(p);
    });
  }
  function remedioSalvar() {
    const nome = document.getElementById('rem-nome').value.trim();
    const dose = document.getElementById('rem-dose').value.trim();
    if (!nome) { toast('Digite o nome do remédio'); return; }
    addEntry({ type: 'remedio', nome, dose });
    document.getElementById('rem-nome').value = '';
    document.getElementById('rem-dose').value = '';
    toast('Remédio salvo!');
    go('home');
  }

  // ---------- MEDIDAS ----------
  let medVal = { peso: 3.5, altura: 50 };
  function medidaStep(campo, delta) {
    medVal[campo] = Math.max(0, Math.round((medVal[campo] + delta) * 10) / 10);
    document.getElementById(campo + 'Val').textContent = medVal[campo].toFixed(1).replace('.', ',');
  }
  function medidaSalvar() {
    const dataIso = document.getElementById('medida-data').value || todayIso();
    addEntry({ type: 'medida', ts: new Date(dataIso + 'T12:00:00').toISOString(), peso: medVal.peso, altura: medVal.altura });
    toast('Medidas salvas!');
    go('home');
  }

  // ---------- BANHO ----------
  function banhoSalvar() {
    addEntry({ type: 'banho' });
    toast('Banho registrado');
    go('home');
  }

  // ---------- VACINA ----------
  function vacinaSalvar() {
    const nome = document.getElementById('vac-nome').value.trim();
    const dataIso = document.getElementById('vac-data').value || todayIso();
    const obs = document.getElementById('vac-obs').value.trim();
    if (!nome) { toast('Digite o que foi'); return; }
    addEntry({ type: 'vacina', ts: new Date(dataIso + 'T12:00:00').toISOString(), nome, obs });
    document.getElementById('vac-nome').value = '';
    document.getElementById('vac-obs').value = '';
    toast('Registro salvo!');
    go('home');
  }

  // ---------- OBSERVACAO ----------
  function obsSalvar() {
    const texto = document.getElementById('obs-texto').value.trim();
    if (!texto) { toast('Escreva alguma coisa'); return; }
    addEntry({ type: 'obs', texto });
    document.getElementById('obs-texto').value = '';
    toast('Observação salva!');
    go('home');
  }

  // ---------- HISTORICO ----------
  const ICONS = {
    mamada: '🤱', fralda: '🧷', sono: '😴', remedio: '💊',
    medida: '⚖️', banho: '🛁', vacina: '💉', obs: '📝'
  };
  const BG = {
    mamada: '#ff8fab22', fralda: '#ffd16622', sono: '#9d8cff22', remedio: '#ff6b6b22',
    medida: '#4ecdc422', banho: '#5bc0eb22', vacina: '#c77dff22', obs: '#a0c4ff22'
  };
  function describeEntry(e) {
    switch (e.type) {
      case 'mamada':
        if (e.subtipo === 'peito') return { t1: 'Mamada — peito, ' + (e.side === 'dir' ? 'direito' : 'esquerdo'), t2: fmtDuration(e.durationSec || 0) };
        return { t1: 'Mamada — mamadeira', t2: (e.ml || 0) + ' ml' };
      case 'fralda':
        return { t1: 'Fralda — ' + (e.kind === 'xixi' ? 'xixi' : e.kind === 'coco' ? 'cocô' : 'os dois'), t2: '' };
      case 'sono':
        return { t1: 'Sono', t2: fmtDuration(e.durationSec || 0) + (e.start && e.end ? ' · ' + fmtHora(e.start) + '–' + fmtHora(e.end) : '') };
      case 'remedio':
        return { t1: e.nome + (e.dose ? ' — ' + e.dose : ''), t2: '' };
      case 'medida':
        return { t1: 'Medidas', t2: (e.peso ? e.peso.toFixed(1).replace('.', ',') + ' kg' : '') + (e.altura ? '  ·  ' + e.altura.toFixed(1).replace('.', ',') + ' cm' : '') };
      case 'banho':
        return { t1: 'Banho', t2: '' };
      case 'vacina':
        return { t1: e.nome, t2: e.obs || '' };
      case 'obs':
        return { t1: e.texto, t2: '' };
      default:
        return { t1: e.type, t2: '' };
    }
  }

  function renderHistorico() {
    const box = document.getElementById('historico-content');
    const list = activeEntries().slice().sort((a, b) => new Date(b.ts) - new Date(a.ts));
    if (!list.length) { box.innerHTML = '<div class="empty">Nada registrado ainda.<br>Toque num botão na tela Início pra começar.</div>'; return; }
    const groups = {};
    list.forEach(e => {
      const k = dayKey(e.ts);
      (groups[k] = groups[k] || []).push(e);
    });
    const keys = Object.keys(groups).sort().reverse();
    box.innerHTML = '';
    keys.forEach(k => {
      const g = document.createElement('div');
      g.className = 'day-group';
      const lbl = document.createElement('div');
      lbl.className = 'day-label';
      lbl.textContent = dayLabel(k);
      g.appendChild(lbl);
      groups[k].forEach(e => {
        const info = describeEntry(e);
        const row = document.createElement('div');
        row.className = 'entry';
        row.innerHTML =
          '<div class="ico" style="background:' + BG[e.type] + '">' + ICONS[e.type] + '</div>' +
          '<div class="txt"><div class="t1"></div><div class="t2"></div></div>' +
          '<div class="time">' + fmtHora(e.ts) + '</div>' +
          '<button class="del" title="apagar">✕</button>';
        row.querySelector('.t1').textContent = info.t1;
        row.querySelector('.t2').textContent = info.t2;
        row.querySelector('.del').onclick = () => {
          if (confirm('Apagar este registro?')) removeEntry(e.id);
        };
        g.appendChild(row);
      });
      box.appendChild(g);
    });
  }

  // ---------- RESUMO ----------
  function resumoSetPeriodo(p) {
    current.resumoPeriodo = p;
    document.getElementById('seg-dia').classList.toggle('active', p === 'dia');
    document.getElementById('seg-semana').classList.toggle('active', p === 'semana');
    renderResumo();
  }
  function entriesInPeriodo() {
    const now = new Date();
    let since;
    if (current.resumoPeriodo === 'dia') {
      since = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    } else {
      since = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    }
    return activeEntries().filter(e => new Date(e.ts) >= since);
  }
  function renderResumo() {
    const list = entriesInPeriodo();
    const mamadas = list.filter(e => e.type === 'mamada');
    const peito = mamadas.filter(e => e.subtipo === 'peito');
    const mama = mamadas.filter(e => e.subtipo === 'mamadeira');
    const peitoMin = Math.round(peito.reduce((a, e) => a + (e.durationSec || 0), 0) / 60);
    const mamaMl = mama.reduce((a, e) => a + (e.ml || 0), 0);
    const fraldas = list.filter(e => e.type === 'fralda');
    const xixi = fraldas.filter(e => e.kind === 'xixi').length;
    const coco = fraldas.filter(e => e.kind === 'coco').length;
    const ambos = fraldas.filter(e => e.kind === 'ambos').length;
    const sonos = list.filter(e => e.type === 'sono');
    const sonoTotalSec = sonos.reduce((a, e) => a + (e.durationSec || 0), 0);
    const maiorSonecaSec = sonos.reduce((a, e) => Math.max(a, e.durationSec || 0), 0);
    const medidas = activeEntries().filter(e => e.type === 'medida' && e.peso).sort((a, b) => new Date(b.ts) - new Date(a.ts));
    const ultimaMedida = medidas[0];
    const penultimaMedida = medidas[1];
    const remedios = list.filter(e => e.type === 'remedio');

    const cards = document.getElementById('resumo-cards');
    cards.innerHTML = '';
    cards.appendChild(card('🤱', '#ff8fab22', 'Mamadas', String(mamadas.length),
      peito.length + ' no peito (' + peitoMin + ' min) · ' + mama.length + ' na mamadeira (' + mamaMl + ' ml)'));
    cards.appendChild(card('🧷', '#ffd16622', 'Fraldas', String(fraldas.length),
      xixi + ' xixi · ' + coco + ' cocô · ' + ambos + ' os dois'));
    cards.appendChild(card('😴', '#9d8cff22', 'Sono', sonoTotalSec ? fmtDuration(sonoTotalSec) : '—',
      maiorSonecaSec ? 'maior soneca: ' + fmtDuration(maiorSonecaSec) : 'nenhuma soneca registrada'));
    cards.appendChild(card('⚖️', '#4ecdc422', 'Peso', ultimaMedida ? ultimaMedida.peso.toFixed(1).replace('.', ',') + ' kg' : '—',
      ultimaMedida && penultimaMedida ? (ultimaMedida.peso >= penultimaMedida.peso ? '+' : '') + (Math.round((ultimaMedida.peso - penultimaMedida.peso) * 100) / 100).toFixed(1).replace('.', ',') + ' kg desde a última medida' : 'ainda sem comparação'));
    if (remedios.length) {
      cards.appendChild(card('💊', '#ff6b6b22', 'Remédios', String(remedios.length),
        remedios.map(r => r.nome).join(', ')));
    }
  }
  function card(ico, bg, titulo, big, small) {
    const d = document.createElement('div');
    d.className = 'card';
    d.innerHTML = '<div class="h"><div class="ico" style="background:' + bg + '">' + ico + '</div><div class="t">' + titulo + '</div></div>' +
      '<div class="big"></div><div class="small"></div>';
    d.querySelector('.big').textContent = big;
    d.querySelector('.small').textContent = small;
    return d;
  }

  // ---------- MAIS ----------
  function renderMais() {
    document.getElementById('mais-bebe-sub').textContent = data.baby ? data.baby.nome + ' · nasceu em ' + fmtData(data.baby.nascimento + 'T12:00:00') : 'Nome e data de nascimento';
    if (window.Drive && Drive.renderStatus) Drive.renderStatus();
  }

  // ---------- EXPORTAR CSV ----------
  function exportarCsv() {
    const list = activeEntries().slice().sort((a, b) => new Date(a.ts) - new Date(b.ts));
    const cols = ['data', 'hora', 'tipo', 'detalhe1', 'detalhe2', 'detalhe3'];
    const rows = [cols];
    list.forEach(e => {
      const d = new Date(e.ts);
      const dataStr = fmtData(e.ts);
      const horaStr = fmtHora(e.ts);
      let tipo = e.type, d1 = '', d2 = '', d3 = '';
      switch (e.type) {
        case 'mamada':
          tipo = 'Mamada';
          d1 = e.subtipo === 'peito' ? 'Peito' : 'Mamadeira';
          d2 = e.subtipo === 'peito' ? (e.side === 'dir' ? 'Direito' : 'Esquerdo') : (e.ml || 0) + ' ml';
          d3 = e.subtipo === 'peito' ? fmtDuration(e.durationSec || 0) : '';
          break;
        case 'fralda':
          tipo = 'Fralda'; d1 = e.kind === 'xixi' ? 'Xixi' : e.kind === 'coco' ? 'Cocô' : 'Os dois';
          break;
        case 'sono':
          tipo = 'Sono'; d1 = fmtDuration(e.durationSec || 0);
          d2 = e.start ? fmtHora(e.start) : ''; d3 = e.end ? fmtHora(e.end) : '';
          break;
        case 'remedio':
          tipo = 'Remédio'; d1 = e.nome || ''; d2 = e.dose || '';
          break;
        case 'medida':
          tipo = 'Peso & altura'; d1 = e.peso ? String(e.peso).replace('.', ',') + ' kg' : ''; d2 = e.altura ? String(e.altura).replace('.', ',') + ' cm' : '';
          break;
        case 'banho':
          tipo = 'Banho';
          break;
        case 'vacina':
          tipo = 'Vacina/consulta'; d1 = e.nome || ''; d2 = e.obs || '';
          break;
        case 'obs':
          tipo = 'Observação'; d1 = e.texto || '';
          break;
      }
      rows.push([dataStr, horaStr, tipo, d1, d2, d3]);
    });
    const csv = rows.map(r => r.map(csvEscape).join(';')).join('\r\n');
    downloadFile('diario-do-bebe.csv', '﻿' + csv, 'text/csv;charset=utf-8');
    toast('Planilha gerada!');
  }
  function csvEscape(v) {
    v = String(v == null ? '' : v);
    if (v.includes(';') || v.includes('"') || v.includes('\n')) return '"' + v.replace(/"/g, '""') + '"';
    return v;
  }

  // ---------- BACKUP ----------
  function fazerBackup() {
    const payload = JSON.stringify(data, null, 2);
    const stamp = todayIso();
    downloadFile('backup-diario-bebe-' + stamp + '.json', payload, 'application/json');
    toast('Cópia de segurança gerada!');
  }
  function restaurarBackup(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!parsed || !Array.isArray(parsed.entries)) throw new Error('arquivo inválido');
        if (!confirm('Isso vai substituir os dados deste celular pelo conteúdo do arquivo. Continuar?')) return;
        data = parsed;
        save();
        toast('Dados restaurados!');
        go('home');
      } catch (e) {
        alert('Não consegui ler esse arquivo. Confira se é uma cópia de segurança do Diário do Bebê.');
      }
    };
    reader.readAsText(file);
  }
  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  // ---------- INIT ----------
  function init() {
    load();
    if (!data.baby) {
      go('onboarding');
    } else {
      go('home');
    }
    resumeTimersUi();
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && window.Drive && Drive.scheduleSync) Drive.scheduleSync();
    });
  }

  document.addEventListener('DOMContentLoaded', init);

  return {
    go, toast,
    finishOnboarding, salvarDadosBebe,
    mamadaSetTipo, mamadaSetLado, mamadaSetMl, mamadaCustomMl, mamadaToggleTimer, mamadaSalvar,
    sonoToggle, sonoManualSalvar,
    fraldaSalvar,
    remedioSalvar,
    medidaStep, medidaSalvar,
    banhoSalvar,
    vacinaSalvar,
    obsSalvar,
    exportarCsv, fazerBackup, restaurarBackup,
    renderRemedioRecentes,
    // for drive.js
    _internal: {
      get data() { return data; },
      set data(v) { data = v; },
      save, uid
    }
  };
})();
