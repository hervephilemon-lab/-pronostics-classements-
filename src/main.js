import './style.css';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const supabase = SUPABASE_URL && SUPABASE_KEY ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;

let user = null;
let profile = null;
let subjects = [];
let members = [];
let challenges = [];
let subjectId = '';
let tab = 'defis';
let adminSection = 'defis';
let notice = '';
let busy = false;
let authMode = 'login';
let realtimeChannel = null;

const $ = (selector) => document.querySelector(selector);
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));
function notify(message) {
  notice = message;
  render();
  window.clearTimeout(notify.timer);
  notify.timer = window.setTimeout(() => { notice = ''; render(); }, 4200);
}

async function loadData() {
  if (!supabase || !user) return;
  const [profileRes, subjectsRes, membersRes, challengesRes] = await Promise.all([
    supabase.from('profiles').select('id,username,role,avatar_url').eq('id', user.id).single(),
    supabase.from('subjects').select('id,name,created_at').order('name'),
    supabase.from('profiles').select('id,username,avatar_url,role,created_at').order('username'),
    supabase.from('challenges').select('id,subject_id,challenger_id,opponent_id,title,stake_item,status,winner_id,created_at,accepted_at,settled_at,subjects(name),challenger:profiles!challenges_challenger_id_fkey(username,avatar_url),opponent:profiles!challenges_opponent_id_fkey(username,avatar_url),winner:profiles!challenges_winner_id_fkey(username)').order('created_at', { ascending: false })
  ]);
  const error = profileRes.error || subjectsRes.error || membersRes.error || challengesRes.error;
  if (error) { notify(error.message); return; }
  profile = profileRes.data;
  subjects = subjectsRes.data || [];
  members = membersRes.data || [];
  challenges = challengesRes.data || [];
  if (!subjects.some((s) => s.id === subjectId)) subjectId = subjects[0]?.id || '';
  render();
}

function renderAuth() {
  $('#app').innerHTML = `
    <header class="topbar"><a class="brand" href="#"><span class="brand-mark">SUP-5</span><span><b>SUP-5</b></span></a><span class="credit-pill">DÉFIS ENTRE ÉTUDIANTS</span></header>
    <main>
      <section class="hero"><div class="eyebrow">LE JEU DES DÉFIS</div><h1>Qui relèvera <span>le défi&nbsp;?</span></h1><p>La prépa te prend tes nuits. SUP-5 peut au moins te faire gagner un gode.</p><div class="demo-note">SUP-5 · ICI, LES GODES VALENT PLUS QUE LES ECTS</div></section>
      ${notice ? `<div class="notice">${esc(notice)}</div>` : ''}
      <section class="panel auth-panel">
        <div class="tabs auth-tabs"><button class="active" data-auth-tab="login">Connexion</button><button data-auth-tab="signup">Créer un compte</button></div>
        <form id="auth-form">
          <div id="username-field" class="field hidden"><label for="username">Ton pseudo</label><input id="username" minlength="2" maxlength="24" placeholder="Ex. Camille" autocomplete="nickname"></div>
          <div id="class-answer-field" class="field hidden"><label for="class-answer">Pour vérifier que tu es dans la classe : quel est le nom de famille de notre prof de maths ? Écris uniquement son nom de famille (sans « M. »).</label><input id="class-answer" type="text" autocomplete="off" placeholder="Ta réponse"></div>
          <div class="field"><label for="email">Adresse e-mail</label><input id="email" type="email" required autocomplete="email" placeholder="toi@exemple.fr"></div>
          <div class="field"><label for="password">Mot de passe</label><input id="password" type="password" minlength="6" required autocomplete="current-password" placeholder="6 caractères minimum"></div>
          <button class="primary-btn block-btn" type="submit">Se connecter</button>
        </form>
        <p class="muted center">Crée ton compte pour défier tes camarades sur une matière.</p>
      </section>
      <footer><span>SUP-5</span><span>Jeu entre étudiants</span></footer>
    </main>`;
  authMode = 'login';
  document.querySelectorAll('[data-auth-tab]').forEach((button) => button.addEventListener('click', () => {
    authMode = button.dataset.authTab;
    document.querySelectorAll('[data-auth-tab]').forEach((b) => b.classList.toggle('active', b === button));
    $('#username-field').classList.toggle('hidden', authMode !== 'signup');
    $('#class-answer-field').classList.toggle('hidden', authMode !== 'signup');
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
      const classAnswer = ($('#class-answer')?.value || '').trim().toLocaleLowerCase('fr');
      if (classAnswer !== 'vicente') { setBusy(false); return notify('Mauvaise réponse à la question réservée aux membres de la classe.'); }
      result = await supabase.auth.signUp({ email, password, options: { data: { username, class_answer: $('#class-answer').value }, emailRedirectTo: window.location.origin } });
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
    .on('postgres_changes', { event: '*', schema: 'public', table: 'challenges' }, () => loadData())
    .subscribe();
}

function render() {
  if (!supabase) {
    $('#app').innerHTML = '<main><section class="hero"><h1>Configuration nécessaire</h1><p>Les variables Supabase ne sont pas encore configurées pour ce déploiement.</p></section></main>';
    return;
  }
  if (!user || !profile) { renderAuth(); return; }
  const isAdmin = ['admin','superadmin'].includes(profile.role);
  const tabs = [['defis','Défis'],['historique','Tous les défis'],['classement-general','Classement']];
  if (isAdmin) tabs.push(['admin','Administration']);
  $('#app').innerHTML = `
    <header class="topbar"><a class="brand" href="#"><span class="brand-mark">SUP-5</span><span><b>SUP-5</b></span></a><div class="user-area"><button class="profile-avatar-upload" id="avatar-trigger" type="button" title="Ajouter ou changer ma photo de profil" aria-label="Ajouter ou changer ma photo de profil">${profile.avatar_url ? `<img src="${esc(profile.avatar_url)}" alt="Photo de profil">` : `<span class="avatar-placeholder">📷</span>`}<span class="avatar-camera">📷</span></button><input id="avatar-upload" type="file" accept="image/png,image/jpeg,image/webp" hidden><button class="ghost" id="profile-btn">${esc(profile.username)}</button><button class="ghost" id="logout">Déconnexion</button></div></header>
    <main>
      <section class="hero"><div class="eyebrow">LE JEU DES DÉFIS ENTRE FUTURS POLYTECHNICIENS</div><h1>À toi de <span>jouer&nbsp;!</span></h1><p>Deux cerveaux (plus ou moins frais), une matière et un objet en jeu. Que le meilleur survive au prochain DS.</p><div class="demo-note">SUP-5 · UN DÉFI, DEUX JOUEURS</div></section>
      <section class="subject-row"><div class="tabs">${tabs.map(([id,label]) => `<button data-tab="${id}" class="${tab===id?'active':''}">${label}</button>`).join('')}</div></section>
      ${notice ? `<div class="notice">${esc(notice)}</div>` : ''}
      ${tab==='defis' ? renderChallenges() : tab==='historique' ? renderMyChallenges() : tab==='classement-general' ? renderLeaderboard() : renderAdmin()}
      <footer><span>SUP-5</span><span>j’vous baise</span></footer>
    </main>`;
  document.querySelectorAll('[data-tab]').forEach((button) => button.addEventListener('click', () => { tab = button.dataset.tab; render(); }));
  $('#logout').addEventListener('click', async () => { await supabase.auth.signOut(); user = null; profile = null; tab = 'defis'; render(); });
  $('#profile-btn').addEventListener('click', editProfile);
  $('#avatar-trigger')?.addEventListener('click', () => $('#avatar-upload')?.click());
  $('#avatar-upload')?.addEventListener('change', uploadAvatar);
  $('#create-challenge')?.addEventListener('submit', createChallenge);
  document.querySelectorAll('[data-accept-challenge]').forEach((button) => button.addEventListener('click', () => acceptChallenge(button.dataset.acceptChallenge)));
  document.querySelectorAll('[data-winner]').forEach((button) => button.addEventListener('click', () => settleChallenge(button.dataset.winner, button.dataset.challenge)));
  document.querySelectorAll('[data-delete-challenge]').forEach((button) => button.addEventListener('click', () => deleteChallenge(button.dataset.deleteChallenge, button)));
  $('#add-subject')?.addEventListener('submit', addSubject);
  document.querySelectorAll('[data-admin-section]').forEach((button) => button.addEventListener('click', () => { adminSection = button.dataset.adminSection; render(); }));
  document.querySelectorAll('[data-save-member]').forEach((form) => form.addEventListener('submit', saveMember));
  document.querySelectorAll('[data-delete-member]').forEach((button) => button.addEventListener('click', () => deleteMember(button.dataset.deleteMember, button.dataset.memberName, button)));
}

function avatar(userData, sizeClass='') {
  const name = userData?.username || '?';
  return userData?.avatar_url
    ? `<img class="avatar avatar-photo ${sizeClass}" src="${esc(userData.avatar_url)}" alt=""> `
    : `<span class="avatar ${sizeClass}">${esc(name.slice(0,1).toUpperCase())}</span>`;
}

function challengeCard(c, adminMode=false) {
  const challenger = c.challenger?.username || 'Joueur';
  const opponent = c.opponent?.username || 'Joueur';
  const statusText = ({pending:'En attente de réponse',accepted:'Défi accepté · en cours',settled:'Terminé',cancelled:'Annulé'})[c.status] || c.status;
  const result = c.status === 'settled'
    ? `<div class="challenge-result">🏆 ${esc(c.winner?.username || 'Gagnant')} remporte le défi. ${esc(c.stake_item)} est à remettre par le perdant.</div>`
    : '';
  const accept = c.status === 'pending' && c.opponent_id === user.id
    ? `<button class="primary-btn" data-accept-challenge="${c.id}">Accepter le défi</button>`
    : c.status === 'pending' && c.challenger_id === user.id
      ? '<small class="muted">En attente que ton adversaire accepte.</small>' : '';
  const admin = adminMode && c.status === 'accepted'
    ? `<div class="admin-winner"><span>Choisir le gagnant :</span><button class="small-btn" data-winner="${c.challenger_id}" data-challenge="${c.id}">${esc(challenger)}</button><button class="small-btn" data-winner="${c.opponent_id}" data-challenge="${c.id}">${esc(opponent)}</button></div>`
    : '';
  const deleteAction = adminMode && profile.role === 'superadmin'
    ? `<button class="danger-btn" type="button" data-delete-challenge="${c.id}">Supprimer ce défi</button>`
    : '';
  return `<article class="challenge-card">
    <div class="challenge-top"><span class="tag">${esc(c.subjects?.name || 'Matière')}</span><span class="challenge-status ${c.status}">${statusText}</span></div>
    <h3>${esc(c.title)}</h3>
    <div class="challenge-players"><div>${avatar(c.challenger)}<b>${esc(challenger)}</b><small>Propose le défi</small></div><span class="versus">VS</span><div>${avatar(c.opponent)}<b>${esc(opponent)}</b><small>Adversaire</small></div></div>
    <div class="stake-line"><span>Objet mis en jeu par chacun</span><b>🎁 ${esc(c.stake_item)}</b></div>
    ${accept}${result}${admin}${deleteAction}
  </article>`;
}

function renderChallenges() {
  const open = challenges.filter((c) => ['pending','accepted'].includes(c.status) && (c.challenger_id === user.id || c.opponent_id === user.id));
  const opponents = members.filter((m) => m.id !== user.id);
  return `<section class="content-grid challenge-layout">
    <div class="panel"><div class="panel-head"><div><div class="section-label">MES DÉFIS EN COURS</div><h2>Mes paris</h2></div><span class="tag">${open.length} défi(s)</span></div>
      <div class="challenge-list">${open.length ? open.map((c) => challengeCard(c)).join('') : '<div class="empty">Tu n’as aucun pari en cours. Lance un défi ou attends qu’un camarade te défie.</div>'}</div>
    </div>
    <aside class="panel bet-panel"><div class="section-label">LANCER UN DÉFI</div><h2>Défie un camarade</h2><p class="muted">Choisis d’abord la matière, puis ton adversaire, une question et un objet. Ton adversaire devra miser exactement le même objet pour accepter.</p>
      ${opponents.length && subjects.length ? `<form id="create-challenge" class="stack-form">
        <label class="form-label">Matière</label><select name="subject_id" required>${subjects.map((s) => `<option value="${s.id}" ${s.id===subjectId?'selected':''}>${esc(s.name)}</option>`).join('')}</select>
        <label class="form-label">Ton adversaire</label><div class="opponent-picker">${opponents.map((m, i) => `<label class="opponent-choice"><input type="radio" name="opponent_id" value="${m.id}" ${i === 0 ? 'checked' : ''} required><span class="opponent-choice-avatar">${avatar(m)}</span><span class="opponent-choice-name">${esc(m.username)}</span><span class="opponent-choice-check">✓</span></label>`).join('')}</div>
        <label class="form-label">Le défi</label><input name="title" required minlength="4" maxlength="180" placeholder="Ex. Qui survivra le mieux au prochain DS ?">
        <label class="form-label">Objet misé par chacun</label><input name="stake_item" required minlength="2" maxlength="100" placeholder="Ex. un gode">
        <button class="primary-btn block-btn" type="submit">Envoyer le défi</button>
      </form>` : subjects.length ? '<div class="empty">Il faut au moins un autre utilisateur inscrit pour lancer un défi.</div>' : '<div class="empty">Ajoute d’abord une matière depuis l’administration.</div>'}
    </aside>
  </section>`;
}

function renderMyChallenges() {
  const all = challenges;
  return `<section class="panel wide-panel"><div class="panel-head"><div><div class="section-label">HISTORIQUE GLOBAL</div><h2>Tous les défis</h2></div><span class="tag">${all.length} défi(s)</span></div>
    <div class="challenge-list">${all.length ? all.map((c) => challengeCard(c)).join('') : '<div class="empty">Aucun défi n’a encore été créé.</div>'}</div>
  </section>`;
}

function renderLeaderboard() {
  const stats = members.map((m) => ({...m, wins: challenges.filter((c) => c.status === 'settled' && c.winner_id === m.id).length}))
    .sort((a,b) => b.wins-a.wins || a.username.localeCompare(b.username));
  return `<section class="panel wide-panel"><div class="panel-head"><div><div class="section-label">LES JOUEURS</div><h2>Classement des victoires</h2></div><span class="tag">${stats.length} joueur(s)</span></div>
    ${stats.length ? stats.map((p,i) => `<div class="rank-row"><span class="rank-number">${String(i+1).padStart(2,'0')}</span>${avatar(p)}<div class="person-name">${esc(p.username)}${p.id===user.id?'<small>Toi</small>':''}</div><b class="leader-credits">${p.wins} victoire(s)</b></div>`).join('') : '<div class="empty">Aucun joueur pour le moment.</div>'}
  </section>`;
}

function renderAdmin() {
  const active = challenges.filter((c) => c.status === 'accepted');
  const pending = challenges.filter((c) => c.status === 'pending');
  const memberPanel = `
    <section class="panel wide-admin">
      <div class="panel-head"><div><div class="section-label">GESTION DES COMPTES</div><h2>Les membres de SUP-5</h2></div><span class="tag">${members.length} membre(s)</span></div>
      <p class="muted">Modifie les pseudos et les rôles. Seul le superadministrateur peut supprimer un compte.</p>
      <div class="member-management">
        ${members.map((m) => `<form class="member-manage-row" data-save-member="${m.id}">
          <div class="member-manage-person">${avatar(m)}<div><b>${esc(m.username)}</b><small>${m.id === user.id ? 'Ton compte' : (m.role === 'superadmin' ? 'Superadministrateur' : m.role === 'admin' ? 'Administrateur' : 'Membre')}</small></div></div>
          <label><span>Pseudo</span><input name="username" value="${esc(m.username)}" minlength="2" maxlength="24" ${profile.role !== 'superadmin' ? 'disabled title="Seul le superadministrateur peut modifier les pseudos"' : ''} required></label>
          ${m.role === 'superadmin' && m.id === user.id ? '<div class="member-role-fixed"><span>Rôle</span><b>👑 Superadministrateur</b></div>' : `<label><span>Rôle</span><select name="role"><option value="user" ${m.role === 'user' ? 'selected' : ''}>Membre</option><option value="admin" ${m.role === 'admin' ? 'selected' : ''}>Administrateur</option>${profile.role === 'superadmin' ? `<option value="superadmin" ${m.role === 'superadmin' ? 'selected' : ''}>Superadministrateur</option>` : ''}</select></label>`}
          <button class="small-btn" type="submit">Enregistrer</button>
          ${profile.role === 'superadmin' && m.id !== user.id && m.role !== 'superadmin' ? `<button class="danger-btn" type="button" data-delete-member="${m.id}" data-member-name="${esc(m.username)}">Supprimer le compte</button>` : ''}
        </form>`).join('') || '<div class="empty">Aucun membre.</div>'}
      </div>
    </section>`;
  const moderationPanel = `
    <div class="admin-grid">
      <div class="panel"><div class="section-label">MATIÈRES</div><h2>Ajouter une matière</h2><form id="add-subject" class="stack-form"><input name="name" required maxlength="50" placeholder="Ex. Mathématiques"><button class="primary-btn">Ajouter</button></form></div>
      <div class="panel"><div class="section-label">SUIVI</div><h2>Défis en attente</h2><p class="muted">${pending.length} défi(s) attendent que l’adversaire accepte. ${active.length} défi(s) accepté(s) attendent un résultat.</p></div>
      <div class="panel wide-admin"><div class="panel-head"><div><div class="section-label">VALIDATION DES RÉSULTATS</div><h2>Défis à clôturer</h2></div><span class="tag">${active.length} à valider</span></div>
        <p class="muted">Après le résultat, sélectionne le gagnant. Le défi sera retiré des défis ouverts et conservé dans l’historique.</p>
        <div class="challenge-list">${active.length ? active.map((c) => challengeCard(c,true)).join('') : '<div class="empty">Rien à clôturer. Profite du calme, le prochain DS arrive.</div>'}</div>
      </div>
      <div class="panel wide-admin"><div class="panel-head"><div><div class="section-label">TOUS LES DÉFIS</div><h2>Historique de modération</h2></div></div>
        <div class="challenge-list">${challenges.slice(0,20).map((c) => challengeCard(c,true)).join('') || '<div class="empty">Aucun défi pour le moment.</div>'}</div>
      </div>
    </div>`;
  return `<section class="admin-area-page">
    <div class="admin-subtabs">
      <button class="${adminSection === 'defis' ? 'active' : ''}" data-admin-section="defis">Modération des défis</button>
      <button class="${adminSection === 'membres' ? 'active' : ''}" data-admin-section="membres">Membres (${members.length})</button>
    </div>
    ${adminSection === 'membres' ? memberPanel : moderationPanel}
  </section>`;
}

async function deleteChallenge(challengeId, button) {
  const confirmed = window.confirm('Supprimer définitivement ce défi ? Il disparaîtra aussi de l’historique. Cette action est irréversible.');
  if (!confirmed) return;
  button.disabled = true;
  button.textContent = 'Suppression…';
  const { error } = await supabase.rpc('delete_challenge', { p_challenge_id: challengeId });
  if (error) {
    button.disabled = false;
    button.textContent = 'Supprimer ce défi';
    return notify(error.message || 'Impossible de supprimer ce défi.');
  }
  await loadData();
  notify('Défi supprimé.');
}

async function deleteMember(memberId, username, button) {
  const confirmed = window.confirm('Supprimer définitivement le compte de « ' + username + ' » ? Son profil et ses mises seront supprimés. Les défis passés seront conservés, mais le joueur apparaîtra comme compte supprimé. Cette action est irréversible.');
  if (!confirmed) return;
  button.disabled = true;
  button.textContent = 'Suppression…';
  const { data, error } = await supabase.functions.invoke('delete-member', { body: { user_id: memberId } });
  if (error || data?.error) {
    button.disabled = false;
    button.textContent = 'Supprimer le compte';
    return notify(data?.error || error.message || 'Impossible de supprimer ce compte.');
  }
  adminSection = 'membres';
  await loadData();
  notify('Le compte de ' + username + ' a été supprimé.');
}

async function saveMember(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const memberId = form.dataset.saveMember;
  const username = String(form.querySelector('[name="username"]')?.value || '').trim();
  const currentMember = members.find((m) => m.id === memberId);
  const role = String(form.querySelector('[name="role"]')?.value || currentMember?.role || 'user');
  const button = form.querySelector('button[type="submit"]');
  if (username.length < 2 || username.length > 24) return notify('Le pseudo doit contenir entre 2 et 24 caractères.');
  if (role === 'superadmin' && profile.role !== 'superadmin') return notify('Seul le superadministrateur peut attribuer ce rôle.');
  if (button) { button.disabled = true; button.textContent = 'Enregistrement…'; }
  const { error } = await supabase.rpc('admin_update_member', {p_user_id:memberId,p_username:username,p_role:role});
  if (error) {
    if (button) { button.disabled = false; button.textContent = 'Enregistrer'; }
    return notify(error.message);
  }
  adminSection = 'membres';
  await loadData();
  notify('Membre mis à jour.');
}

async function createChallenge(event) {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  const { data: created, error } = await supabase.from('challenges').insert({
    subject_id: String(data.get('subject_id')),
    challenger_id: user.id,
    opponent_id: String(data.get('opponent_id')),
    title: String(data.get('title')).trim(),
    stake_item: String(data.get('stake_item')).trim()
  }).select('id').single();
  if (error) return notify(error.message);
  const { data: mailResult, error: mailError } = await supabase.functions.invoke('send-challenge-email', { body: { challenge_id: created.id } });
  await loadData();
  if (mailError || mailResult?.email_sent === false) {
    notify('Défi envoyé, mais l’e-mail n’a pas pu partir : configure la clé Resend et l’adresse expéditeur dans Supabase.');
  } else {
    notify('Défi envoyé ! Un e-mail a été envoyé à ton adversaire.');
  }
}

async function acceptChallenge(id) {
  const { error } = await supabase.rpc('accept_challenge', {p_challenge_id:id});
  if (error) return notify(error.message);
  await loadData();
  notify('Défi accepté ! Prépare tes neurones… et ton gode.');
}

async function settleChallenge(winnerId, challengeId) {
  if (!window.confirm('Confirmer ce gagnant ? Le défi sera clôturé.')) return;
  const { error } = await supabase.rpc('settle_challenge', {p_challenge_id:challengeId,p_winner_id:winnerId});
  if (error) return notify(error.message);
  await loadData();
  notify('Résultat validé ! Un gagnant, un perdant, et bientôt un paquet qui change de propriétaire.');
}

async function addSubject(event) {
  event.preventDefault();
  const name = String(new FormData(event.currentTarget).get('name')).trim();
  const { error } = await supabase.from('subjects').insert({name});
  if (error) return notify(error.message);
  await loadData();
  notify('Matière ajoutée.');
}

async function uploadAvatar(event) {
  const input = event.target;
  const file = input.files?.[0];
  if (!file) return;
  if (!['image/jpeg','image/png','image/webp'].includes(file.type)) {
    input.value = '';
    return notify('Choisis une image JPG, PNG ou WEBP.');
  }
  if (file.size > 3 * 1024 * 1024) {
    input.value = '';
    return notify('La photo doit faire 3 Mo maximum.');
  }
  const button = $('#avatar-trigger');
  if (button) { button.disabled = true; button.classList.add('uploading'); }
  try {
    const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `${user.id}/avatar.${extension}`;
    const { error: uploadError } = await supabase.storage.from('avatars').upload(path, file, {
      upsert: true,
      contentType: file.type,
      cacheControl: '3600'
    });
    if (uploadError) throw uploadError;
    const { data } = supabase.storage.from('avatars').getPublicUrl(path);
    const avatarUrl = `${data.publicUrl}?t=${Date.now()}`;
    const { error } = await supabase.from('profiles').update({ avatar_url: avatarUrl }).eq('id', user.id);
    if (error) throw error;
    await loadData();
    notify('Photo mise à jour ! Même en prépa, on a le droit d’avoir du style.');
  } catch (error) {
    console.error('Erreur photo de profil :', error);
    notify(`Impossible d’enregistrer la photo : ${error.message || 'erreur inconnue'}`);
  } finally {
    if (button) { button.disabled = false; button.classList.remove('uploading'); }
    input.value = '';
  }
}

async function editProfile() {
  const username = window.prompt('Ton pseudo (sans matricule de prépa) :', profile.username);
  if (username === null) return;
  const value = username.trim();
  if (value.length < 2 || value.length > 24) return notify('Le pseudo doit contenir entre 2 et 24 caractères.');
  const { error } = await supabase.from('profiles').update({ username: value }).eq('id', user.id);
  if (error) return notify(error.message);
  await loadData(); notify('Pseudo mis à jour.');
}

async 
let pullStartY = 0;
let pullDistance = 0;
let pullTracking = false;
let pullRefreshing = false;
let pullIndicator = null;

function setupPullToRefresh() {
  if (pullIndicator) return;
  pullIndicator = document.createElement('div');
  pullIndicator.className = 'pull-refresh-indicator';
  pullIndicator.innerHTML = '<span class="pull-refresh-spinner"></span><span class="pull-refresh-label">Tirer pour actualiser</span>';
  document.body.appendChild(pullIndicator);

  document.addEventListener('touchstart', (event) => {
    if (pullRefreshing || window.scrollY > 2 || event.touches.length !== 1) return;
    if (event.target.closest('input,textarea,select,button,[contenteditable="true"]')) return;
    pullStartY = event.touches[0].clientY;
    pullDistance = 0;
    pullTracking = true;
  }, { passive: true });

  document.addEventListener('touchmove', (event) => {
    if (!pullTracking || pullRefreshing || event.touches.length !== 1) return;
    const delta = event.touches[0].clientY - pullStartY;
    if (delta <= 0 || window.scrollY > 2) {
      pullTracking = false;
      pullIndicator.style.transform = '';
      return;
    }
    pullDistance = Math.min(delta * 0.55, 92);
    pullIndicator.style.transform = `translate(-50%, ${Math.max(-54, pullDistance - 54)}px)`;
    pullIndicator.classList.toggle('pull-ready', pullDistance >= 68);
    if (pullDistance > 8) event.preventDefault();
  }, { passive: false });

  document.addEventListener('touchend', async () => {
    if (!pullTracking) return;
    pullTracking = false;
    if (pullDistance < 68 || pullRefreshing) {
      pullIndicator.style.transform = '';
      pullIndicator.classList.remove('pull-ready');
      return;
    }
    pullRefreshing = true;
    pullIndicator.classList.add('is-refreshing');
    pullIndicator.querySelector('.pull-refresh-label').textContent = 'Actualisation…';
    pullIndicator.style.transform = 'translate(-50%, 12px)';
    try {
      if (user) await loadData();
      else {
        const { data } = await supabase.auth.getSession();
        user = data.session?.user || null;
        if (user) { await loadData(); ensureRealtime(); }
        else render();
      }
    } finally {
      window.setTimeout(() => {
        pullRefreshing = false;
        pullDistance = 0;
        pullIndicator.classList.remove('is-refreshing', 'pull-ready');
        pullIndicator.style.transform = '';
        pullIndicator.querySelector('.pull-refresh-label').textContent = 'Tirer pour actualiser';
      }, 450);
    }
  }, { passive: true });

  document.addEventListener('touchcancel', () => {
    pullTracking = false;
    pullDistance = 0;
    pullIndicator.style.transform = '';
    pullIndicator.classList.remove('pull-ready');
  }, { passive: true });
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
setupPullToRefresh();
init();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch((error) => console.warn('Service worker non enregistré :', error)));
}
