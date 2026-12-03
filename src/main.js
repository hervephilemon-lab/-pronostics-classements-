import './style.css';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const supabase = SUPABASE_URL && SUPABASE_KEY ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;

let user = null;
let profile = null;
let subjects = [];
let participants = [];
let bets = [];
let leaderboard = [];
let subjectId = '';
let tab = 'classement';
let notice = '';
let busy = false;
let authMode = 'login';
let realtimeChannel = null;

const $ = (selector) => document.querySelector(selector);
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));
const credits = (value) => Number(value || 0).toLocaleString('fr-FR');
const selectedSubject = () => subjects.find((s) => s.id === subjectId);
const subjectParticipants = () => participants
  .filter((p) => p.subject_id === subjectId)
  .sort((a, b) => {
    if (a.final_rank && b.final_rank) return a.final_rank - b.final_rank;
    if (a.final_rank) return -1;
    if (b.final_rank) return 1;
    return Number(b.odds) - Number(a.odds);
  });

function notify(message) {
  notice = message;
  render();
  window.clearTimeout(notify.timer);
  notify.timer = window.setTimeout(() => { notice = ''; render(); }, 4200);
}

async function loadData() {
  if (!supabase || !user) return;
  const [profileRes, subjectsRes, participantsRes, betsRes, leaderboardRes] = await Promise.all([
    supabase.from('profiles').select('id,username,credits,role,avatar_url').eq('id', user.id).single(),
    supabase.from('subjects').select('id,name,status,created_at').order('name'),
    supabase.from('participants').select('id,subject_id,name,odds,final_rank,created_at').order('created_at'),
    supabase.from('bets').select('id,user_id,subject_id,participant_id,amount,odds,status,payout,created_at,profiles(username),participants(name),subjects(name)').order('created_at', { ascending: false }),
    supabase.from('profiles').select('id,username,credits,avatar_url').order('credits', { ascending: false }).limit(50)
  ]);
  const error = profileRes.error || subjectsRes.error || participantsRes.error || betsRes.error || leaderboardRes.error;
  if (error) { notify(error.message); return; }
  profile = profileRes.data;
  subjects = subjectsRes.data || [];
  participants = participantsRes.data || [];
  bets = betsRes.data || [];
  leaderboard = leaderboardRes.data || [];
  if (!subjects.some((s) => s.id === subjectId)) subjectId = subjects[0]?.id || '';
  render();
}

function renderAuth() {
  $('#app').innerHTML = `
    <header class="topbar"><a class="brand" href="#"><span class="brand-mark">SUP-5</span><span><b>SUP-5</b></span></a><span class="credit-pill">CLASSEMENTS ENTRE ÉTUDIANTS</span></header>
    <main>
      <section class="hero"><div class="eyebrow">LE JEU DES CLASSEMENTS</div><h1>Qui sera <span>premier&nbsp;?</span></h1><p>Rejoins tes camarades et pronostique sur les classements.</p><div class="demo-note">SUP-5 · LE JEU DES CLASSEMENTS</div></section>
      ${notice ? `<div class="notice">${esc(notice)}</div>` : ''}
      <section class="panel auth-panel">
        <div class="tabs auth-tabs"><button class="active" data-auth-tab="login">Connexion</button><button data-auth-tab="signup">Créer un compte</button></div>
        <form id="auth-form">
          <div id="username-field" class="field hidden"><label for="username">Ton pseudo</label><input id="username" minlength="2" maxlength="24" placeholder="Ex. Camille" autocomplete="nickname"></div>
          <div class="field"><label for="email">Adresse e-mail</label><input id="email" type="email" required autocomplete="email" placeholder="toi@exemple.fr"></div>
          <div class="field"><label for="password">Mot de passe</label><input id="password" type="password" minlength="6" required autocomplete="current-password" placeholder="6 caractères minimum"></div>
          <button class="primary-btn block-btn" type="submit">Se connecter</button>
        </form>
        <p class="muted center">Crée ton compte pour rejoindre les pronostics de ta classe.</p>
      </section>
      <footer><span>SUP-5</span><span>Jeu entre étudiants</span></footer>
    </main>`;
  authMode = 'login';
  document.querySelectorAll('[data-auth-tab]').forEach((button) => button.addEventListener('click', () => {
    authMode = button.dataset.authTab;
    document.querySelectorAll('[data-auth-tab]').forEach((b) => b.classList.toggle('active', b === button));
    $('#username-field').classList.toggle('hidden', authMode !== 'signup');
    $('#password').autocomplete = authMode === 'signup' ? 'new-password' : 'current-password';
    $('#auth-form button[type="submit"]').textContent = authMode === 'signup' ? 'Créer mon compte' : 'Se connecter';
  }));
  $('#auth-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = $('#email').value.trim();
    const password = $('#password').value;
    const username = $('#username')?.value.trim();
    setBusy(true);
    let result;
    if (authMode === 'signup') {
      if (!username || username.length < 2) { setBusy(false); return notify('Choisis un pseudo de 2 caractères minimum.'); }
      result = await supabase.auth.signUp({ email, password, options: { data: { username }, emailRedirectTo: window.location.origin } });
      if (!result.error && !result.data.session) {
        setBusy(false);
        return notify('Compte créé. Vérifie ta boîte mail pour confirmer ton adresse, puis connecte-toi.');
      }
    } else {
      result = await supabase.auth.signInWithPassword({ email, password });
    }
    setBusy(false);
    if (result.error) notify(result.error.message);
    else if (result.data.session) {
      user = result.data.user;
      await loadData();
    }
  });
}

function setBusy(value) {
  busy = value;
  const button = $('#auth-form button[type="submit"]');
  if (button) { button.disabled = value; button.textContent = value ? 'Patiente…' : (authMode === 'signup' ? 'Créer mon compte' : 'Se connecter'); }
}

function ensureRealtime() {
  if (!user || realtimeChannel) return;
  realtimeChannel = supabase.channel('pronostique-classements-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => loadData())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'subjects' }, () => loadData())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'participants' }, () => loadData())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'bets' }, () => loadData())
    .subscribe();
}

function render() {
  if (!supabase) {
    $('#app').innerHTML = '<main><section class="hero"><h1>Configuration nécessaire</h1><p>Les variables Supabase ne sont pas encore configurées pour ce déploiement.</p></section></main>';
    return;
  }
  if (!user || !profile) { renderAuth(); return; }
  const subject = selectedSubject();
  const people = subjectParticipants();
  const isAdmin = profile.role === 'admin';
  const tabs = [['classement','Pronostics'],['paris','Mes pronostics'],['classement-general','Classement général']];
  if (isAdmin) tabs.push(['admin','Administration']);
  $('#app').innerHTML = `
    <header class="topbar"><a class="brand" href="#"><span class="brand-mark">SUP-5</span><span><b>SUP-5</b></span></a><div class="user-area"><label class="profile-avatar-upload" title="Changer ma photo de profil">${profile.avatar_url ? `<img src="${esc(profile.avatar_url)}" alt="Photo de profil">` : `<span>${esc(profile.username.slice(0,1).toUpperCase())}</span>`}<input id="avatar-upload" type="file" accept="image/png,image/jpeg,image/webp" hidden></label><button class="ghost" id="profile-btn">${esc(profile.username)}</button><button class="ghost" id="logout">Déconnexion</button></div></header>
    <main>
      <section class="hero"><div class="eyebrow">LE JEU DES CLASSEMENTS</div><h1>Qui sera <span>premier&nbsp;?</span></h1><p>Fais tes pronostics sur tes camarades et partage le pot avec les gagnants.</p><div class="demo-note">SUP-5 · LE JEU DES CLASSEMENTS</div></section>
      <section class="subject-row"><div><div class="section-label">MATIÈRE</div><div class="subject-select-wrap"><select id="subject-select">${subjects.map((s) => `<option value="${s.id}" ${s.id===subjectId?'selected':''}>${esc(s.name)}${s.status==='settled'?' · clôturé':''}</option>`).join('')}</select><span>⌄</span></div></div><div class="tabs">${tabs.map(([id,label]) => `<button data-tab="${id}" class="${tab===id?'active':''}">${label}</button>`).join('')}</div></section>
      ${notice ? `<div class="notice">${esc(notice)}</div>` : ''}
      ${tab==='classement' ? renderPredictions(subject, people) : tab==='paris' ? renderMyBets() : tab==='classement-general' ? renderLeaderboard() : renderAdmin(subject, people)}
      <footer><span>SUP-5</span><span>Jeu entre étudiants</span></footer>
    </main>`;
  $('#subject-select').addEventListener('change', (event) => { subjectId = event.target.value; render(); });
  document.querySelectorAll('[data-tab]').forEach((button) => button.addEventListener('click', () => { tab = button.dataset.tab; render(); }));
  $('#logout').addEventListener('click', async () => { await supabase.auth.signOut(); user = null; profile = null; tab = 'classement'; render(); });
  $('#profile-btn').addEventListener('click', editProfile);
  $('#avatar-upload')?.addEventListener('change', uploadAvatar);
  document.querySelectorAll('[data-bet]').forEach((button) => button.addEventListener('click', () => placeBet(button.dataset.bet)));
  $('#refresh')?.addEventListener('click', loadData);
  $('#add-subject')?.addEventListener('submit', addSubject);
  $('#add-participant')?.addEventListener('submit', addParticipant);
  document.querySelectorAll('[data-save-participant]').forEach((button) => button.addEventListener('click', () => saveParticipant(button.dataset.saveParticipant)));
  $('#settle-subject')?.addEventListener('click', settleSubject);
}

function renderPredictions(subject, people) {
  const activeBets = bets.filter((b) => b.subject_id === subjectId && b.status === 'pending');
  const currentPot = activeBets.reduce((sum, b) => sum + Number(b.amount), 0);
  if (!subject) return '<section class="panel"><div class="empty">Aucune matière pour le moment.</div></section>';
  return `<section class="content-grid">
    <div class="panel ranking-panel"><div class="panel-head"><div><div class="section-label">LES PARTICIPANTS</div><h2>${esc(subject.name)}</h2></div><span class="tag">${people.length} participant${people.length>1?'s':''}</span></div>
      ${people.length ? people.map((p,i) => `<div class="rank-row"><span class="rank-number">${p.final_rank ? String(p.final_rank).padStart(2,'0') : String(i+1).padStart(2,'0')}</span><span class="avatar avatar-${i%5}">${esc(p.name.slice(0,1).toUpperCase())}</span><div class="person-name">${esc(p.name)}${p.final_rank===1?'<small>Première place</small>':''}</div><span class="odds-pill">${Number(p.odds).toFixed(2).replace('.',',')}×</span></div>`).join('') : '<div class="empty">Les participants seront bientôt ajoutés par l’administration.</div>'}
      <div class="panel-foot"><span>${subject.status==='settled'?'Classement clôturé':'Cotes indicatives définies par l’administration'}</span><button class="text-btn" id="refresh">Actualiser</button></div>
    </div>
    <aside class="panel bet-panel"><div class="section-label">FAIS TON PRONOSTIC</div><h2>Mise sur ton favori</h2><p class="muted">Les crédits misés rejoignent un pot commun. Après clôture, le pot est partagé entre les pronostics gagnants selon leur mise et la cote enregistrée.</p>
      ${subject.status==='settled' ? '<div class="winner-box">🏆 Ce classement est clôturé.</div>' : people.map((p) => `<div class="bet-option"><div><b>${esc(p.name)}</b><small>Cote : ${Number(p.odds).toFixed(2).replace('.',',')}×</small></div><div class="bet-controls"><input id="stake-${p.id}" type="number" min="1" max="${profile.credits}" step="1" placeholder="Crédits"><button data-bet="${p.id}">Miser</button></div></div>`).join('') || '<div class="empty">Aucun participant disponible.</div>'}
      <div class="balance-line"><span>Pot commun · ${activeBets.length} pronostic(s)</span><b>◈ ${credits(currentPot)}</b></div><div class="balance-line"><span>Ton solde</span><b>◈ ${credits(profile.credits)}</b></div>
    </aside>
  </section>`;
}

function renderMyBets() {
  const mine = bets.filter((bet) => bet.user_id === user.id);
  return `<section class="panel wide-panel"><div class="panel-head"><div><div class="section-label">TON HISTORIQUE</div><h2>Mes pronostics</h2></div><span class="tag">${mine.length} pronostic${mine.length>1?'s':''}</span></div>
  ${mine.length ? `<div class="table-wrap"><table><thead><tr><th>Matière</th><th>Personne</th><th>Mise</th><th>Cote</th><th>Résultat</th><th>Gain</th></tr></thead><tbody>${mine.map((b) => `<tr><td>${esc(b.subjects?.name || '—')}</td><td><b>${esc(b.participants?.name || '—')}</b></td><td>${credits(b.amount)} ◈</td><td>${Number(b.odds).toFixed(2)}</td><td><span class="status ${b.status==='won'?'won':b.status==='lost'?'lost':''}">${({pending:'En cours',won:'Gagné',lost:'Perdu',refunded:'Remboursé'})[b.status] || b.status}</span></td><td>${b.payout ? credits(b.payout)+' ◈' : '—'}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Tu n’as pas encore fait de pronostic.</div>'}</section>`;
}

function renderLeaderboard() {
  return `<section class="panel wide-panel"><div class="panel-head"><div><div class="section-label">TOUS LES JOUEURS</div><h2>Classement général</h2></div><span class="tag">Top ${leaderboard.length}</span></div>
  ${leaderboard.length ? leaderboard.map((p,i) => `<div class="rank-row"><span class="rank-number">${String(i+1).padStart(2,'0')}</span>${p.avatar_url ? `<img class="avatar avatar-photo" src="${esc(p.avatar_url)}" alt="">` : `<span class="avatar avatar-${i%5}">${esc(p.username.slice(0,1).toUpperCase())}</span>`}<div class="person-name">${esc(p.username)}${p.id===user.id?'<small>Toi</small>':''}</div><b class="leader-credits">◈ ${credits(p.credits)}</b></div>`).join('') : '<div class="empty">Le classement apparaîtra dès les premières inscriptions.</div>'}</section>`;
}

function renderAdmin(subject, people) {
  return `<section class="admin-grid">
    <div class="panel"><div class="section-label">MATIÈRES</div><h2>Ajouter une matière</h2><form id="add-subject" class="stack-form"><input name="name" required maxlength="50" placeholder="Nom de la matière"><button class="primary-btn">Ajouter</button></form></div>
    <div class="panel"><div class="section-label">PARTICIPANTS</div><h2>Ajouter une personne</h2><form id="add-participant" class="stack-form"><input name="name" required maxlength="60" placeholder="Nom ou pseudo"><input name="odds" type="number" min="1.01" max="1000" step="0.01" value="2.00" required placeholder="Cote"><button class="primary-btn" ${!subject||subject.status==='settled'?'disabled':''}>Ajouter à ${esc(subject?.name || 'la matière')}</button></form></div>
    <div class="panel wide-admin"><div class="panel-head"><div><div class="section-label">RÉSULTATS ET COTES</div><h2>Gérer ${esc(subject?.name || 'la matière')}</h2></div><span class="tag">${subject?.status==='settled'?'Clôturé':'Ouvert'}</span></div>
      ${people.length ? people.map((p) => `<div class="admin-person"><b>${esc(p.name)}</b><label>Cote <input id="odds-${p.id}" type="number" min="1.01" max="1000" step="0.01" value="${Number(p.odds).toFixed(2)}"></label><label>Rang final <input id="rank-${p.id}" type="number" min="1" step="1" value="${p.final_rank ?? ''}" placeholder="—"></label><button class="small-btn" data-save-participant="${p.id}">Enregistrer</button></div>`).join('') : '<div class="empty">Ajoute des participants pour cette matière.</div>'}
      <div class="admin-actions"><button class="settle-btn" id="settle-subject" ${!subject||subject.status==='settled'||!people.length?'disabled':''}>Clôturer et distribuer le pot</button><small>La clôture exige un seul participant classé premier. Cette action est définitive.</small></div>
    </div>
  </section>`;
}

async function placeBet(participantId) {
  const amount = Number(document.querySelector('#stake-' + CSS.escape(participantId))?.value);
  if (!Number.isSafeInteger(amount) || amount < 1) return notify('Indique une mise entière supérieure à zéro.');
  const { error } = await supabase.rpc('place_bet', { p_participant_id: participantId, p_amount: amount });
  if (error) return notify(error.message);
  await loadData();
  notify('Pronostic enregistré ! Bonne chance.');
}

async function addSubject(event) {
  event.preventDefault();
  const name = new FormData(event.currentTarget).get('name').trim();
  const { error } = await supabase.from('subjects').insert({ name });
  if (error) return notify(error.message);
  await loadData(); notify('Matière ajoutée.');
}

async function addParticipant(event) {
  event.preventDefault();
  if (!subjectId) return notify('Sélectionne une matière.');
  const data = new FormData(event.currentTarget);
  const { error } = await supabase.from('participants').insert({
    subject_id: subjectId,
    name: String(data.get('name')).trim(),
    odds: Number(data.get('odds'))
  });
  if (error) return notify(error.message);
  await loadData(); notify('Participant ajouté.');
}

async function saveParticipant(id) {
  const odds = Number($('#odds-' + CSS.escape(id)).value);
  const rankRaw = $('#rank-' + CSS.escape(id)).value.trim();
  const final_rank = rankRaw === '' ? null : Number(rankRaw);
  if (!Number.isFinite(odds) || odds < 1.01 || odds > 1000 || (final_rank !== null && (!Number.isInteger(final_rank) || final_rank < 1))) {
    return notify('Vérifie la cote et le rang final.');
  }
  const { error } = await supabase.from('participants').update({ odds, final_rank }).eq('id', id);
  if (error) return notify(error.message);
  await loadData(); notify('Participant mis à jour.');
}

async function settleSubject() {
  if (!subjectId || !window.confirm('Clôturer définitivement ce classement et distribuer les crédits ?')) return;
  const { error } = await supabase.rpc('settle_subject', { p_subject_id: subjectId });
  if (error) return notify(error.message);
  await loadData(); notify('Classement clôturé et crédits distribués.');
}


async function uploadAvatar(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!['image/jpeg','image/png','image/webp'].includes(file.type)) {
    event.target.value = '';
    return notify('Choisis une image JPG, PNG ou WEBP.');
  }
  if (file.size > 3 * 1024 * 1024) {
    event.target.value = '';
    return notify('La photo doit faire 3 Mo maximum.');
  }
  const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${user.id}/avatar.${extension}`;
  const { error: uploadError } = await supabase.storage.from('avatars').upload(path, file, {
    upsert: true,
    contentType: file.type,
    cacheControl: '3600'
  });
  if (uploadError) { event.target.value = ''; return notify(uploadError.message); }
  const { data } = supabase.storage.from('avatars').getPublicUrl(path);
  const avatarUrl = `${data.publicUrl}?t=${Date.now()}`;
  const { error } = await supabase.from('profiles').update({ avatar_url: avatarUrl }).eq('id', user.id);
  if (error) return notify(error.message);
  await loadData();
  notify('Photo de profil mise à jour.');
  event.target.value = '';
}

async function editProfile() {
  const username = window.prompt('Ton pseudo :', profile.username);
  if (username === null) return;
  const value = username.trim();
  if (value.length < 2 || value.length > 24) return notify('Le pseudo doit contenir entre 2 et 24 caractères.');
  const { error } = await supabase.from('profiles').update({ username: value }).eq('id', user.id);
  if (error) return notify(error.message);
  await loadData(); notify('Pseudo mis à jour.');
}

async function init() {
  if (!supabase) {
    render();
    return;
  }
  supabase.auth.onAuthStateChange((_event, session) => {
    user = session?.user || null;
    profile = null;
    if (user) window.setTimeout(async () => { await loadData(); ensureRealtime(); }, 0);
    else {
      if (realtimeChannel) supabase.removeChannel(realtimeChannel);
      realtimeChannel = null;
      render();
    }
  });
  const { data } = await supabase.auth.getSession();
  user = data.session?.user || null;
  if (user) { await loadData(); ensureRealtime(); }
  else render();
}
init();
