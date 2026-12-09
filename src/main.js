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
let challengeLikes = [];
let subjectId = '';
let tab = 'defis';
let adminSection = 'defis';
let notice = '';
let busy = false;
let authMode = 'login';
let passwordRecovery = false;
let realtimeChannel = null;
let refreshing = false;
let pullStartY = 0;
let pullDistance = 0;
let pullTracking = false;
let pullTriggered = false;
let myChallengeSort = 'recent';
let allChallengeSort = 'recent';

let activityOpen = false;
let activitySeenAt = 0;
function activityStorageKey() { return user?.id ? `sup5-activity-seen-${user.id}` : ''; }
function readActivitySeenAt() {
  try { activitySeenAt = Number(localStorage.getItem(activityStorageKey()) || 0); }
  catch (_) { activitySeenAt = 0; }
}
function markActivitiesSeen() {
  activitySeenAt = Date.now();
  try { localStorage.setItem(activityStorageKey(), String(activitySeenAt)); } catch (_) {}
}
function getActivityEvents() {
  const events = [];
  challenges.forEach((c) => {
    const challenger = c.challenger?.username || 'Un joueur';
    const opponent = c.opponent?.username || 'Un joueur';
    const subject = c.subjects?.name || 'Matière';
    const base = { challengeId: c.id, subject, title: c.title || 'Défi', stake: c.stake_item || '' };
    if (c.created_at) events.push({
      ...base, id: c.id + ':created', at: c.created_at, type: 'created',
      titleText: 'Nouveau défi lancé', detail: `${challenger} a défié ${opponent}`, dot: 'red', icon: '⚔️'
    });
    if (c.accepted_at) events.push({
      ...base, id: c.id + ':accepted', at: c.accepted_at, type: 'accepted',
      titleText: 'Défi accepté', detail: `${opponent} a accepté le défi de ${challenger}`, dot: 'green', icon: '🤝'
    });
    if (c.settled_at) {
      const winner = c.winner?.username || 'Un joueur';
      const loser = c.winner_id === c.challenger_id ? opponent : challenger;
      events.push({
        ...base, id: c.id + ':settled', at: c.settled_at, type: 'settled',
        titleText: 'Résultat validé', detail: `${winner} a remporté le défi face à ${loser}`, dot: 'green', icon: '🏆'
      });
    }
  });
  return events.sort((a,b) => new Date(b.at) - new Date(a.at)).slice(0, 30);
}
function formatActivityDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (seconds < 60) return 'À l’instant';
  if (seconds < 3600) return `Il y a ${Math.floor(seconds / 60)} min`;
  if (seconds < 86400) return `Il y a ${Math.floor(seconds / 3600)} h`;
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
}
function renderActivityMenu() {
  const events = getActivityEvents();
  const unread = events.filter((event) => new Date(event.at).getTime() > activitySeenAt).length;
  return `
    <div class="activity-wrap">
      <button class="activity-bell" id="activity-toggle" type="button" aria-label="Ouvrir les notifications" aria-expanded="${activityOpen}">
        <span aria-hidden="true">♟</span><span class="activity-bell-icon">🔔</span>
        ${unread ? `<span class="activity-count">${unread > 9 ? '9+' : unread}</span>` : ''}
      </button>
      ${activityOpen ? `
        <section class="activity-popover" aria-label="Dernières activités">
          <div class="activity-heading"><div><b>Notifications</b><small>Les dernières actions sur SUP-5</small></div><button id="activity-close" type="button" aria-label="Fermer">×</button></div>
          <div class="activity-list">
            ${events.length ? events.map((event) => {
              const isUnread = new Date(event.at).getTime() > activitySeenAt;
              return `<button class="activity-item" type="button" data-activity-challenge="${esc(event.challengeId)}">
                <span class="activity-dot ${isUnread ? 'unread' : 'read'}"></span>
                <span class="activity-icon">${event.icon}</span>
                <span class="activity-copy"><b>${esc(event.titleText)}</b><span>${esc(event.detail)}</span><small>${esc(event.subject)} · ${esc(formatActivityDate(event.at))}</small></span>
              </button>`;
            }).join('') : '<div class="activity-empty">Aucune activité pour le moment.</div>'}
          </div>
          <button class="activity-history" id="activity-history" type="button">Voir tous les défis →</button>
        </section>` : ''}
    </div>`;
}



const VAPID_PUBLIC_KEY = 'BDg5BS30pH_GBXvu7_pIxmOR3GucGKj5cfVVmqw70j7Vo8ZuSgP_WOvuMLGpNIZ1DAGLIUrVC5stYD3Xv0cC8mE';
async function enablePushNotifications() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return notify('Les notifications push ne sont pas compatibles avec ce navigateur.');
  }
  if (location.protocol !== 'https:' && location.hostname !== 'localhost') {
    return notify('Les notifications nécessitent une connexion sécurisée HTTPS.');
  }
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return notify('Autorise les notifications dans les réglages de ton téléphone.');
    const registration = await navigator.serviceWorker.register('/sw.js');
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
      });
    }
    const { error } = await supabase.functions.invoke('push-notifications', {
      body: { action: 'subscribe', subscription: subscription.toJSON() }
    });
    if (error) throw error;
    notify('🔔 Notifications activées sur cet appareil !');
  } catch (error) {
    console.error('Activation notifications :', error);
    notify('Impossible d’activer les notifications : ' + (error.message || 'erreur inconnue'));
  }
}
function urlBase64ToUint8Array(value) {
  const padding = '='.repeat((4 - value.length % 4) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  return Uint8Array.from([...raw].map(char => char.charCodeAt(0)));
}
async function sendPushNotification(userId, challengeId, event) {
  try {
    const { error } = await supabase.functions.invoke('push-notifications', {
      body: { action: 'send', user_id: userId, challenge_id: challengeId, event }
    });
    if (error) console.warn('Notification non envoyée :', error.message);
  } catch (error) {
    console.warn('Notification non envoyée :', error);
  }
}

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
  if (!supabase || !user) return false;
  const profileRes = await supabase.from('profiles').select('id,username,role,avatar_url,verified').eq('id', user.id).single();
  if (profileRes.error) { notify(profileRes.error.message); return false; }
  profile = profileRes.data;
  if (!profile.verified && !['admin','superadmin'].includes(profile.role)) {
    subjects = []; members = []; challenges = [];
    render();
    return true;
  }
  const [subjectsRes, membersRes, challengesRes, likesRes] = await Promise.all([
    supabase.from('subjects').select('id,name,created_at').order('name'),
    supabase.from('profiles').select('id,username,avatar_url,role,verified,created_at').order('username'),
    supabase.from('challenges').select('id,subject_id,challenger_id,opponent_id,title,stake_item,status,winner_id,created_at,accepted_at,settled_at,subjects(name),challenger:profiles!challenges_challenger_id_fkey(username,avatar_url,verified),opponent:profiles!challenges_opponent_id_fkey(username,avatar_url,verified),winner:profiles!challenges_winner_id_fkey(username,verified)').order('created_at', { ascending: false }),
    supabase.from('challenge_likes').select('challenge_id,user_id')
  ]);
  const error = subjectsRes.error || membersRes.error || challengesRes.error || likesRes.error;
  if (error) { notify(error.message); return false; }
  subjects = subjectsRes.data || [];
  members = membersRes.data || [];
  challenges = challengesRes.data || [];
  challengeLikes = likesRes.data || [];
  if (!subjects.some((s) => s.id === subjectId)) subjectId = subjects[0]?.id || '';
  render();
  return true;
}

function setRefreshButtons(isRefreshing) {
  document.querySelectorAll('[data-refresh-page]').forEach((button) => {
    button.disabled = isRefreshing;
    button.classList.toggle('is-refreshing', isRefreshing);
    button.innerHTML = `<span class="refresh-symbol" aria-hidden="true">↻</span><span>${isRefreshing ? 'Actualisation…' : 'Actualiser'}</span>`;
  });
}

async function refreshPage() {
  if (refreshing || !supabase) return;
  refreshing = true;
  setRefreshButtons(true);
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    if (!data.session) {
      user = null;
      profile = null;
      if (realtimeChannel) await supabase.removeChannel(realtimeChannel);
      realtimeChannel = null;
      render();
      notify('Ta session a expiré. Reconnecte-toi pour continuer.');
      return;
    }
    user = data.session.user;
    const updated = await loadData();
    if (!updated) return;
    ensureRealtime();
    notify('✅ Les données sont à jour.');
  } catch (error) {
    console.error('Erreur lors de l’actualisation de SUP-5 :', error);
    notify('Impossible d’actualiser pour le moment. Vérifie ta connexion puis réessaie.');
  } finally {
    refreshing = false;
    setRefreshButtons(false);
  }
}

function setupMobilePullToRefresh() {
  if (window.__sup5PullRefreshReady) return;
  window.__sup5PullRefreshReady = true;

  const indicator = document.createElement('div');
  indicator.id = 'sup5-pull-indicator';
  indicator.setAttribute('role', 'status');
  indicator.setAttribute('aria-live', 'polite');
  indicator.innerHTML = '<span class="pull-refresh-icon" aria-hidden="true">↻</span><span class="pull-refresh-label">Tirer pour actualiser</span>';
  document.body.appendChild(indicator);

  const label = indicator.querySelector('.pull-refresh-label');
  const icon = indicator.querySelector('.pull-refresh-icon');
  const threshold = 76;
  const reset = () => {
    pullTracking = false;
    pullDistance = 0;
    pullTriggered = false;
    indicator.classList.remove('pull-visible', 'pull-loading');
    indicator.style.setProperty('--pull-offset', '-58px');
    label.textContent = 'Tirer pour actualiser';
  };

  document.addEventListener('touchstart', (event) => {
    if (event.touches.length !== 1 || refreshing || window.scrollY > 0) return;
    const target = event.target;
    if (target.closest('input, textarea, select, button, a, [contenteditable="true"]')) return;
    pullStartY = event.touches[0].clientY;
    pullDistance = 0;
    pullTracking = true;
    pullTriggered = false;
  }, { passive: true });

  document.addEventListener('touchmove', (event) => {
    if (!pullTracking || event.touches.length !== 1 || window.scrollY > 0) return;
    const distance = event.touches[0].clientY - pullStartY;
    if (distance <= 0) {
      pullDistance = 0;
      indicator.classList.remove('pull-visible');
      return;
    }
    pullDistance = Math.min(distance * 0.58, 96);
    if (distance > 6) {
      event.preventDefault();
      indicator.classList.add('pull-visible');
      indicator.style.setProperty('--pull-offset', `${Math.max(-8, -58 + pullDistance)}px`);
      const ready = distance >= threshold;
      label.textContent = ready ? 'Relâcher pour actualiser' : 'Tirer pour actualiser';
      icon.textContent = ready ? '↓' : '↻';
      indicator.classList.toggle('pull-ready', ready);
    }
  }, { passive: false });

  const finish = () => {
    if (!pullTracking) return;
    const shouldRefresh = pullDistance >= threshold && !pullTriggered && !refreshing;
    pullTracking = false;
    if (!shouldRefresh) {
      reset();
      return;
    }
    pullTriggered = true;
    indicator.classList.add('pull-visible', 'pull-loading');
    indicator.classList.remove('pull-ready');
    indicator.style.setProperty('--pull-offset', '12px');
    label.textContent = 'Actualisation…';
    icon.textContent = '↻';
    refreshPage().finally(reset);
  };
  document.addEventListener('touchend', finish, { passive: true });
  document.addEventListener('touchcancel', reset, { passive: true });
}

function sortChallenges(list, mode) {
  return [...list].sort((a, b) => {
    if (mode === 'subject') {
      const bySubject = (a.subjects?.name || '').localeCompare(b.subjects?.name || '', 'fr', { sensitivity: 'base' });
      if (bySubject !== 0) return bySubject;
    }
    return new Date(b.created_at || 0) - new Date(a.created_at || 0);
  });
}

function sortControl(id, value) {
  return `<label class="challenge-sort-control"><span class="sort-icon" aria-hidden="true">⇅</span><span class="sort-label">Trier</span><select id="${id}" aria-label="Trier les défis"><option value="recent" ${value === 'recent' ? 'selected' : ''}>Plus récents</option><option value="subject" ${value === 'subject' ? 'selected' : ''}>Par matière</option></select></label>`;
}

function renderChallengeCollection(list, mode) {
  if (!list.length) return '<div class="empty">Aucun défi à afficher.</div>';
  if (mode !== 'subject') return list.map((c) => challengeCard(c)).join('');
  const groups = new Map();
  list.forEach((challenge) => {
    const subject = challenge.subjects?.name || 'Matière non définie';
    if (!groups.has(subject)) groups.set(subject, []);
    groups.get(subject).push(challenge);
  });
  return [...groups.entries()].map(([subject, items]) => `
    <section class="subject-challenge-group">
      <div class="subject-group-heading"><div><span class="subject-group-mark">▦</span><h3>${esc(subject)}</h3></div><span class="subject-group-count">${items.length} défi${items.length > 1 ? 's' : ''}</span></div>
      <div class="challenge-list subject-group-list">${items.map((c) => challengeCard(c)).join('')}</div>
    </section>`).join('');
}

function verifiedBadge(person) {
  return person?.verified ? '<span class="verified-badge" title="Identité vérifiée" aria-label="Identité vérifiée">✓</span>' : '';
}

function renderPending() {
  const name = esc(profile?.username || 'Membre');
  $('#app').innerHTML = `
    <header class="topbar"><a class="brand" href="#"><span class="brand-mark">SUP-5</span><span><b>SUP-5</b></span></a><div class="topbar-actions"><button class="ghost" id="pending-logout">Déconnexion</button></div></header>
    <main>
      <section class="hero"><div class="eyebrow">BIENVENUE SUR SUP-5</div><h1>Encore un peu de <span>patience&nbsp;!</span></h1><p>Ton compte a bien été créé, ${name}. Un administrateur doit vérifier ton identité avant de t'ouvrir l'accès au site.</p></section>
      <section class="panel pending-panel">
        <div class="pending-icon">⌛</div><div class="section-label">VÉRIFICATION EN ATTENTE</div>
        <h2>Un administrateur examine ton inscription</h2>
        <p class="muted">Dès que ton compte sera validé, tu pourras accéder aux défis, au classement et à toutes les fonctionnalités de SUP-5. Cette page se mettra à jour automatiquement.</p>
        <div class="pending-divider"></div><div class="section-label">AJOUTER SUP-5 À TON TÉLÉPHONE</div>
        <h3>Sur iPhone (Safari)</h3>
        <ol><li>Ouvre SUP-5 dans Safari.</li><li>Appuie sur <b>Partager</b> (le carré avec la flèche vers le haut).</li><li>Choisis <b>Sur l’écran d’accueil</b>, puis <b>Ajouter</b>.</li></ol>
        <h3>Sur Android (Chrome)</h3>
        <ol><li>Ouvre SUP-5 dans Chrome.</li><li>Appuie sur les trois points <b>⋮</b> en haut à droite.</li><li>Choisis <b>Installer l’application</b> ou <b>Ajouter à l’écran d’accueil</b>.</li></ol>
        <p class="muted">Tu retrouveras ensuite SUP-5 directement depuis l’écran d’accueil de ton téléphone.</p>
      </section>
      <footer><span>SUP-5</span><span>Validation des nouveaux membres</span></footer>
    </main>`;
  $('#pending-logout').addEventListener('click', async () => { await supabase.auth.signOut(); user = null; profile = null; render(); });
}

function renderForgotPassword() {
  $('#app').innerHTML = `
    <header class="topbar"><a class="brand" href="#"><span class="brand-mark">SUP-5</span><span><b>SUP-5</b></span></a><span class="credit-pill">RÉCUPÉRATION DU COMPTE</span></header>
    <main>
      <section class="hero"><div class="eyebrow">ACCÈS AU COMPTE</div><h1>Mot de passe <span>oublié&nbsp;?</span></h1><p>Indique l’adresse e-mail associée à ton compte. Tu recevras un lien pour choisir un nouveau mot de passe.</p></section>
      <section class="panel auth-panel">
        <form id="forgot-form">
          <div class="field"><label for="forgot-email">Adresse e-mail</label><input id="forgot-email" type="email" required autocomplete="email" placeholder="toi@exemple.fr"></div>
          <button class="primary-btn block-btn" type="submit">Envoyer le lien de réinitialisation</button>
          <p id="forgot-feedback" class="muted center" role="status" aria-live="polite"></p>
        </form>
        <button class="text-btn auth-back-btn" id="back-to-login" type="button">← Retour à la connexion</button>
      </section>
      <footer><span>SUP-5</span><span>Récupération sécurisée</span></footer>
    </main>`;
  $('#back-to-login').addEventListener('click', () => { authMode = 'login'; renderAuth(); });
  $('#forgot-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = $('#forgot-email').value.trim();
    const button = $('#forgot-form button[type="submit"]');
    const feedback = $('#forgot-feedback');
    button.disabled = true;
    button.textContent = 'Envoi en cours…';
    feedback.textContent = '';
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
    button.disabled = false;
    button.textContent = 'Envoyer le lien de réinitialisation';
    feedback.textContent = error
      ? 'Impossible d’envoyer le lien pour le moment. Vérifie ton adresse et réessaie.'
      : 'Si un compte correspond à cette adresse, un e-mail contenant un lien de réinitialisation vient d’être envoyé.';
  });
}

function renderPasswordRecovery() {
  $('#app').innerHTML = `
    <header class="topbar"><a class="brand" href="#"><span class="brand-mark">SUP-5</span><span><b>SUP-5</b></span></a><span class="credit-pill">NOUVEAU MOT DE PASSE</span></header>
    <main>
      <section class="hero"><div class="eyebrow">DERNIÈRE ÉTAPE</div><h1>Choisis ton <span>nouveau mot de passe</span></h1><p>Définis un mot de passe sécurisé pour retrouver l’accès à SUP-5.</p></section>
      <section class="panel auth-panel">
        <form id="recovery-form">
          <div class="field"><label for="new-password">Nouveau mot de passe</label><input id="new-password" type="password" minlength="6" required autocomplete="new-password" placeholder="6 caractères minimum"></div>
          <div class="field"><label for="confirm-password">Confirmer le mot de passe</label><input id="confirm-password" type="password" minlength="6" required autocomplete="new-password" placeholder="Répète ton mot de passe"></div>
          <button class="primary-btn block-btn" type="submit">Enregistrer mon nouveau mot de passe</button>
          <p id="recovery-feedback" class="muted center" role="status" aria-live="polite"></p>
        </form>
      </section>
      <footer><span>SUP-5</span><span>Mot de passe sécurisé</span></footer>
    </main>`;
  $('#recovery-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const password = $('#new-password').value;
    const confirmation = $('#confirm-password').value;
    const feedback = $('#recovery-feedback');
    const button = $('#recovery-form button[type="submit"]');
    if (password.length < 6) { feedback.textContent = 'Le mot de passe doit contenir au moins 6 caractères.'; return; }
    if (password !== confirmation) { feedback.textContent = 'Les deux mots de passe ne correspondent pas.'; return; }
    button.disabled = true;
    button.textContent = 'Enregistrement…';
    const { error } = await supabase.auth.updateUser({ password });
    button.disabled = false;
    button.textContent = 'Enregistrer mon nouveau mot de passe';
    if (error) {
      feedback.textContent = 'Le lien est peut-être expiré. Demande un nouveau lien de réinitialisation.';
      return;
    }
    passwordRecovery = false;
    user = (await supabase.auth.getUser()).data.user;
    profile = null;
    await loadData();
    notify('Ton mot de passe a été modifié avec succès.');
  });
}

function renderAuth() {
  if (authMode === 'forgot') { renderForgotPassword(); return; }
  $('#app').innerHTML = `
    <header class="topbar"><a class="brand" href="#"><span class="brand-mark">SUP-5</span><span><b>SUP-5</b></span></a><span class="credit-pill">DÉFIS ENTRE ÉTUDIANTS</span></header>
    <main>
      <section class="hero"><div class="eyebrow">LE JEU DES DÉFIS</div><h1>Qui relèvera <span>le défi&nbsp;?</span></h1><p>La prépa te prend tes nuits. SUP-5 peut au moins te faire gagner un compas.</p><div class="demo-note">SUP-5 · ICI, LES COMPAS VALENT PLUS QUE LES ECTS</div></section>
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
        <button class="text-btn forgot-link" id="forgot-password" type="button">Mot de passe oublié ?</button>
        <p class="muted center">Crée ton compte pour défier tes camarades sur une matière.</p>
      </section>
      <footer><span>SUP-5</span><span>Jeu entre étudiants</span></footer>
    </main>`;
  authMode = 'login';
  $('#forgot-password').addEventListener('click', () => { authMode = 'forgot'; renderForgotPassword(); });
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
    .on('postgres_changes', { event: '*', schema: 'public', table: 'challenge_likes' }, () => loadData())
    .subscribe();
}

function render() {
  if (!supabase) {
    $('#app').innerHTML = '<main><section class="hero"><h1>Configuration nécessaire</h1><p>Les variables Supabase ne sont pas encore configurées pour ce déploiement.</p></section></main>';
    return;
  }
  if (passwordRecovery) { renderPasswordRecovery(); return; }
  if (!user || !profile) { renderAuth(); return; }
  if (!profile.verified && !['admin','superadmin'].includes(profile.role)) { renderPending(); return; }
  if (!activityOpen) readActivitySeenAt();
  const isAdmin = ['admin','superadmin'].includes(profile.role);
  const tabs = [['defis','Défis'],['historique','Tous les défis'],['resultats','Résultats'],['classement-general','Classement']];
  if (isAdmin) tabs.push(['admin','Administration']);
  $('#app').innerHTML = `
    <header class="topbar"><a class="brand" href="#"><span class="brand-mark">SUP-5</span><span><b>SUP-5</b></span></a><div class="user-area"><button class="profile-avatar-upload" id="avatar-trigger" type="button" title="Ajouter ou changer ma photo de profil" aria-label="Ajouter ou changer ma photo de profil">${profile.avatar_url ? `<img src="${esc(profile.avatar_url)}" alt="Photo de profil">` : `<span class="avatar-placeholder">📷</span>`}<span class="avatar-camera">📷</span></button><input id="avatar-upload" type="file" accept="image/png,image/jpeg,image/webp" hidden><button class="ghost" id="push-enable" title="Activer les notifications push">Activer push</button>${renderActivityMenu()}<button class="ghost" id="profile-btn">${esc(profile.username)}${verifiedBadge(profile)}</button><button class="ghost" id="logout">Déconnexion</button></div></header>
    <main>
      <section class="hero"><div class="eyebrow">LE JEU DES DÉFIS ENTRE FUTURS POLYTECHNICIENS</div><h1>À toi de <span>jouer&nbsp;!</span></h1><p>Deux cerveaux (plus ou moins frais), une matière et un objet en jeu. Que le meilleur survive au prochain DS.</p><div class="demo-note">SUP-5 · UN DÉFI, DEUX JOUEURS</div></section>
      <section class="subject-row"><div class="tabs">${tabs.map(([id,label]) => `<button data-tab="${id}" class="${tab===id?'active':''}">${label}</button>`).join('')}</div></section>
      ${notice ? `<div class="notice">${esc(notice)}</div>` : ''}
      ${tab==='defis' ? renderChallenges() : tab==='historique' ? renderMyChallenges() : tab==='resultats' ? renderResults() : tab==='classement-general' ? renderLeaderboard() : renderAdmin()}
      <footer><span>SUP-5</span><span>2026-2027</span></footer>
    </main>`;
  document.querySelectorAll('[data-tab]').forEach((button) => button.addEventListener('click', () => { tab = button.dataset.tab; render(); }));
  $('#my-challenge-sort')?.addEventListener('change', (event) => { myChallengeSort = event.target.value; render(); });
  $('#all-challenge-sort')?.addEventListener('change', (event) => { allChallengeSort = event.target.value; render(); });
  $('#logout').addEventListener('click', async () => { await supabase.auth.signOut(); user = null; profile = null; tab = 'defis'; render(); });
  $('#profile-btn').addEventListener('click', editProfile);
  $('#push-enable')?.addEventListener('click', enablePushNotifications);
  $('#activity-toggle')?.addEventListener('click', () => {
    activityOpen = !activityOpen;
    if (activityOpen) markActivitiesSeen();
    render();
  });
  $('#activity-close')?.addEventListener('click', () => { activityOpen = false; render(); });
  $('#activity-history')?.addEventListener('click', () => { activityOpen = false; tab = 'historique'; render(); });
  document.querySelectorAll('[data-activity-challenge]').forEach((button) => button.addEventListener('click', () => {
    activityOpen = false; tab = 'historique'; render();
  }));
  $('#avatar-trigger')?.addEventListener('click', () => $('#avatar-upload')?.click());
  $('#avatar-upload')?.addEventListener('change', uploadAvatar);
  $('#create-challenge')?.addEventListener('submit', createChallenge);
  document.querySelectorAll('[data-like-challenge]').forEach((button) => button.addEventListener('click', () => toggleChallengeLike(button.dataset.likeChallenge, button)));
  document.querySelectorAll('[data-accept-challenge]').forEach((button) => button.addEventListener('click', () => acceptChallenge(button.dataset.acceptChallenge)));
  document.querySelectorAll('[data-winner]').forEach((button) => button.addEventListener('click', () => settleChallenge(button.dataset.winner, button.dataset.challenge)));
  document.querySelectorAll('[data-delete-challenge]').forEach((button) => button.addEventListener('click', () => deleteChallenge(button.dataset.deleteChallenge, button)));
  $('#add-subject')?.addEventListener('submit', addSubject);
  document.querySelectorAll('[data-admin-section]').forEach((button) => button.addEventListener('click', () => { adminSection = button.dataset.adminSection; render(); }));
  document.querySelectorAll('[data-save-member]').forEach((form) => form.addEventListener('submit', saveMember));
  document.querySelectorAll('[data-verify-member]').forEach((input) => input.addEventListener('change', () => setMemberVerified(input.dataset.verifyMember, input.checked, input)));
  document.querySelectorAll('[data-delete-member]').forEach((button) => button.addEventListener('click', () => deleteMember(button.dataset.deleteMember, button.dataset.memberName, button)));
  document.querySelectorAll('[data-change-avatar]').forEach((button) => button.addEventListener('click', () => document.querySelector(`[data-member-avatar-file="${button.dataset.changeAvatar}"]`)?.click()));
  document.querySelectorAll('[data-member-avatar-file]').forEach((input) => input.addEventListener('change', uploadMemberAvatar));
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
    ? `<div class="challenge-result">🏆 ${esc(c.winner?.username || 'Gagnant')}${verifiedBadge(c.winner)} remporte le défi. ${esc(c.stake_item)} est à remettre par le perdant.</div>`
    : '';
  const accept = c.status === 'pending' && c.opponent_id === user.id
    ? `<button class="primary-btn" data-accept-challenge="${c.id}">Accepter le défi</button>`
    : c.status === 'pending' && c.challenger_id === user.id
      ? '<small class="muted">En attente que ton adversaire accepte.</small>' : '';
  const admin = adminMode && c.status === 'accepted'
    ? `<div class="admin-winner"><span>Choisir le gagnant :</span><button class="small-btn" data-winner="${c.challenger_id}" data-challenge="${c.id}">${esc(challenger)}</button><button class="small-btn" data-winner="${c.opponent_id}" data-challenge="${c.id}">${esc(opponent)}</button></div>`
    : '';
  const deleteAction = adminMode && ['admin','superadmin'].includes(profile.role)
    ? `<button class="danger-btn" type="button" data-delete-challenge="${c.id}">Supprimer ce défi</button>`
    : '';
  const likes = challengeLikes.filter((like) => like.challenge_id === c.id);
  const likedByMe = likes.some((like) => like.user_id === user.id);
  const likeAction = `<button class="challenge-like ${likedByMe ? 'liked' : ''}" type="button" data-like-challenge="${c.id}" aria-pressed="${likedByMe}" aria-label="${likedByMe ? 'Retirer mon j’aime' : 'Aimer ce défi'}"><span aria-hidden="true">${likedByMe ? '♥' : '♡'}</span><b>${likes.length}</b><small>${likes.length > 1 ? 'J’aime' : 'J’aime'}</small></button>`;
  const createdDate = c.created_at && !Number.isNaN(new Date(c.created_at).getTime())
    ? new Date(c.created_at).toLocaleString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : 'Date inconnue';
  return `<article class="challenge-card">
    <div class="challenge-top"><span class="tag">${esc(c.subjects?.name || 'Matière')}</span><span class="challenge-status ${c.status}">${statusText}</span></div>
    <div class="challenge-date"><span aria-hidden="true">◷</span> Créé le ${createdDate}</div>
    <h3>${esc(c.title)}</h3>
    <div class="challenge-players"><div>${avatar(c.challenger)}<b>${esc(challenger)}${verifiedBadge(c.challenger)}</b><small>Propose le défi</small></div><span class="versus">VS</span><div>${avatar(c.opponent)}<b>${esc(opponent)}${verifiedBadge(c.opponent)}</b><small>Adversaire</small></div></div>
    <div class="stake-line"><span>Objet mis en jeu par chacun</span><b>🎁 ${esc(c.stake_item)}</b></div>
    <div class="challenge-card-actions">${likeAction}</div>
    ${accept}${result}${admin}${deleteAction}
  </article>`;
}

function renderChallenges() {
  const open = sortChallenges(challenges.filter((c) => ['pending','accepted'].includes(c.status) && (c.challenger_id === user.id || c.opponent_id === user.id)), myChallengeSort);
  const opponents = members.filter((m) => m.id !== user.id && (m.verified || ['admin','superadmin'].includes(m.role)));
  return `<section class="content-grid challenge-layout">
    <div class="panel"><div class="panel-head"><div><div class="section-label">MES DÉFIS EN COURS</div><h2>Mes paris</h2></div><div class="challenge-list-tools">${sortControl('my-challenge-sort', myChallengeSort)}<span class="tag">${open.length} défi(s)</span></div></div>
      <div class="challenge-list">${open.length ? renderChallengeCollection(open, myChallengeSort) : '<div class="empty">Tu n’as aucun pari en cours. Lance un défi ou attends qu’un camarade te défie.</div>'}</div>
    </div>
    <aside class="panel bet-panel"><div class="section-label">LANCER UN DÉFI</div><h2>Défie un camarade</h2><p class="muted">Choisis d’abord la matière, puis ton adversaire, une question et un objet. Ton adversaire devra miser exactement le même objet pour accepter.</p>
      ${opponents.length && subjects.length ? `<form id="create-challenge" class="stack-form">
        <label class="form-label">Matière</label><select name="subject_id" required>${subjects.map((s) => `<option value="${s.id}" ${s.id===subjectId?'selected':''}>${esc(s.name)}</option>`).join('')}</select>
        <label class="form-label">Ton adversaire</label><div class="opponent-picker">${opponents.map((m, i) => `<label class="opponent-choice"><input type="radio" name="opponent_id" value="${m.id}" ${i === 0 ? 'checked' : ''} required><span class="opponent-choice-avatar">${avatar(m)}</span><span class="opponent-choice-name">${esc(m.username)}${verifiedBadge(m)}</span><span class="opponent-choice-check">✓</span></label>`).join('')}</div>
        <label class="form-label">Le défi</label><input name="title" required minlength="4" maxlength="180" placeholder="Ex. Qui survivra le mieux au prochain DS ?">
        <label class="form-label">Objet misé par chacun</label><input name="stake_item" required minlength="2" maxlength="100" placeholder="Ex. un compas">
        <button class="primary-btn block-btn" type="submit">Envoyer le défi</button>
      </form>` : subjects.length ? '<div class="empty">Il faut au moins un autre utilisateur inscrit pour lancer un défi.</div>' : '<div class="empty">Ajoute d’abord une matière depuis l’administration.</div>'}
    </aside>
  </section>`;
}

function renderMyChallenges() {
  const all = sortChallenges(challenges.filter((c) => ['pending','accepted'].includes(c.status)), allChallengeSort);
  return `<section class="panel wide-panel"><div class="panel-head"><div><div class="section-label">HISTORIQUE GLOBAL</div><h2>Tous les défis</h2></div><div class="challenge-list-tools">${sortControl('all-challenge-sort', allChallengeSort)}<span class="tag">${all.length} défi(s)</span></div></div>
    <div class="challenge-list">${all.length ? renderChallengeCollection(all, allChallengeSort) : '<div class="empty">Aucun défi n’a encore été créé.</div>'}</div>
  </section>`;
}

function renderResults() {
  const settled = challenges
    .filter((c) => c.status === 'settled')
    .sort((a, b) => new Date(b.settled_at || b.created_at || 0) - new Date(a.settled_at || a.created_at || 0));
  const wins = settled.filter((c) => c.winner_id === user.id).length;
  const losses = settled.filter((c) => c.winner_id && c.winner_id !== user.id && (c.challenger_id === user.id || c.opponent_id === user.id)).length;
  return `<section class="panel wide-panel results-panel">
    <div class="panel-head"><div><div class="section-label">BILAN DES DÉFIS</div><h2>Résultats</h2></div><span class="tag">${settled.length} résultat(s)</span></div>
    <div class="results-summary">
      <div class="results-stat"><span>🏆</span><b>${wins}</b><small>Mes victoires</small></div>
      <div class="results-stat"><span>📉</span><b>${losses}</b><small>Mes défaites</small></div>
      <div class="results-stat"><span>⚔️</span><b>${settled.length}</b><small>Défis terminés</small></div>
    </div>
    <div class="results-list">
      ${settled.length ? settled.map((c) => {
        const winner = c.winner_id === c.challenger_id ? c.challenger : c.opponent;
        const loser = c.winner_id === c.challenger_id ? c.opponent : c.challenger;
        const winnerName = winner?.username || (c.winner_id === c.challenger_id ? 'Challenger' : 'Adversaire');
        const loserName = loser?.username || (c.winner_id === c.challenger_id ? 'Adversaire' : 'Challenger');
        const dateValue = c.settled_at || c.created_at;
        const resultDate = dateValue && !Number.isNaN(new Date(dateValue).getTime())
          ? new Date(dateValue).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })
          : 'Date inconnue';
        const myResult = c.winner_id === user.id ? 'win' : (c.challenger_id === user.id || c.opponent_id === user.id) ? 'loss' : '';
        return `<article class="result-card">
          <div class="result-card-top"><span class="tag">${esc(c.subjects?.name || 'Matière')}</span><small>${esc(resultDate)}</small></div>
          <h3>${esc(c.title || 'Défi')}</h3>
          <div class="result-versus">
            <div class="result-player winner">${avatar(winner)}<span><b>${esc(winnerName)}${verifiedBadge(winner)}</b><small>🏆 Gagnant</small></span></div>
            <span class="result-separator">VS</span>
            <div class="result-player">${avatar(loser)}<span><b>${esc(loserName)}${verifiedBadge(loser)}</b><small>Perdant</small></span></div>
          </div>
          <div class="result-stake">🎁 Mise : <b>${esc(c.stake_item || 'Non précisée')}</b></div>
          ${myResult ? `<div class="my-result ${myResult}">${myResult === 'win' ? 'Tu as remporté ce défi !' : 'Défi perdu'}</div>` : ''}
        </article>`;
      }).join('') : '<div class="empty">Aucun résultat pour le moment. Les défis apparaîtront ici une fois clôturés.</div>'}
    </div>
  </section>`;
}

function renderLeaderboard() {
  const visibleMembers = members.filter((m) => m.verified || ['admin','superadmin'].includes(m.role));
  const stats = visibleMembers.map((m) => ({...m, wins: challenges.filter((c) => c.status === 'settled' && c.winner_id === m.id).length}))
    .sort((a,b) => b.wins-a.wins || a.username.localeCompare(b.username));
  return `<section class="panel wide-panel"><div class="panel-head"><div><div class="section-label">LES JOUEURS</div><h2>Classement des victoires</h2></div><span class="tag">${stats.length} joueur(s)</span></div>
    ${stats.length ? stats.map((p,i) => `<div class="rank-row"><span class="rank-number">${String(i+1).padStart(2,'0')}</span>${avatar(p)}<div class="person-name">${esc(p.username)}${verifiedBadge(p)}${p.id===user.id?'<small>Toi</small>':''}</div><b class="leader-credits">${p.wins} victoire(s)</b></div>`).join('') : '<div class="empty">Aucun joueur pour le moment.</div>'}
  </section>`;
}

function renderAdmin() {
  const active = challenges.filter((c) => c.status === 'accepted');
  const pending = challenges.filter((c) => c.status === 'pending');
  const pendingMembers = members.filter((m) => m.role === 'user' && !m.verified)
    .sort((a,b) => new Date(a.created_at || 0) - new Date(b.created_at || 0));
  const visibleMembers = members.filter((m) => m.verified || ['admin','superadmin'].includes(m.role));
  const verificationPanel = `
    <section class="panel wide-admin verification-panel">
      <div class="panel-head"><div><div class="section-label">ACCÈS AU SITE</div><h2>Demandes de vérification</h2></div><span class="tag pending-count">${pendingMembers.length} en attente</span></div>
      <p class="muted">Ces membres ont créé un compte, mais n’ont pas encore accès à SUP-5. Vérifie leur identité puis coche la case pour leur ouvrir l’accès.</p>
      <div class="pending-member-list">
        ${pendingMembers.map((m) => `<div class="pending-member-row">
          <div class="member-manage-person">${avatar(m)}<div><b>${esc(m.username)}</b><small>Inscrit le ${m.created_at ? new Date(m.created_at).toLocaleDateString('fr-FR') : 'Date inconnue'}</small></div></div>
          <label class="verify-toggle"><input type="checkbox" data-verify-member="${m.id}"><span>Valider l’identité et autoriser l’accès</span></label>
        </div>`).join('') || '<div class="empty verification-empty"><span>✓</span><b>Aucun membre en attente</b><small>Tous les comptes sont vérifiés. Rien à faire pour le moment.</small></div>'}
      </div>
    </section>`;
  const memberPanel = `
    <section class="panel wide-admin">
      <div class="panel-head"><div><div class="section-label">GESTION DES COMPTES</div><h2>Les membres de SUP-5</h2></div><span class="tag">${visibleMembers.length} membre(s)</span></div>
      <p class="muted">Modifie les pseudos et les rôles. Seul le superadministrateur peut supprimer un compte.</p>
      <div class="member-management">
        ${visibleMembers.map((m) => `<form class="member-manage-row" data-save-member="${m.id}">
          <div class="member-manage-person">${avatar(m)}<div><b>${esc(m.username)}${verifiedBadge(m)}</b><small>${m.id === user.id ? 'Ton compte' : (m.role === 'superadmin' ? 'Superadministrateur' : m.role === 'admin' ? 'Administrateur' : 'Membre')}</small>${profile.role === 'superadmin' ? `<button class="small-btn" type="button" data-change-avatar="${m.id}">Changer la photo</button><input type="file" accept="image/png,image/jpeg,image/webp" data-member-avatar-file="${m.id}" hidden>` : ''}</div></div>
          <label><span>Pseudo</span><input name="username" value="${esc(m.username)}" minlength="2" maxlength="24" ${profile.role !== 'superadmin' ? 'disabled title="Seul le superadministrateur peut modifier les pseudos"' : ''} required></label>
          ${m.role === 'superadmin' && m.id === user.id ? '<div class="member-role-fixed"><span>Rôle</span><b>👑 Superadministrateur</b></div>' : `<label><span>Rôle</span><select name="role"><option value="user" ${m.role === 'user' ? 'selected' : ''}>Membre</option><option value="admin" ${m.role === 'admin' ? 'selected' : ''}>Administrateur</option>${profile.role === 'superadmin' ? `<option value="superadmin" ${m.role === 'superadmin' ? 'selected' : ''}>Superadministrateur</option>` : ''}</select></label>`}
          ${m.role === 'user' ? (profile.role === 'admin' && m.verified ? '<div class="verify-toggle fixed"><span>✓ Compte vérifié · retrait réservé au superadministrateur</span></div>' : `<label class="verify-toggle"><input type="checkbox" data-verify-member="${m.id}" ${m.verified ? 'checked' : ''}><span>Compte vérifié</span></label>`) : '<div class="verify-toggle fixed"><span>Compte administrateur</span></div>'}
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
      <button class="${adminSection === 'defis' ? 'active' : ''}" data-admin-section="defis">Défis</button>
      <button class="${adminSection === 'verification' ? 'active' : ''}" data-admin-section="verification">À vérifier (${pendingMembers.length})</button>
      <button class="${adminSection === 'membres' ? 'active' : ''}" data-admin-section="membres">Membres (${visibleMembers.length})</button>
    </div>
    ${adminSection === 'membres' ? memberPanel : adminSection === 'verification' ? verificationPanel : moderationPanel}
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

async function setMemberVerified(memberId, isVerified, input) {
  input.disabled = true;
  const { error } = await supabase.rpc('admin_set_member_verified', { p_user_id: memberId, p_verified: isVerified });
  input.disabled = false;
  if (error) { input.checked = !isVerified; return notify(error.message || 'Impossible de modifier la vérification.'); }
  adminSection = 'membres';
  await loadData();
  notify(isVerified ? 'Compte vérifié : le membre a maintenant accès à SUP-5.' : 'Vérification retirée : accès suspendu.');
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


async function toggleChallengeLike(challengeId, button) {
  if (!user || button.disabled) return;
  button.disabled = true;
  const existing = challengeLikes.find((like) => like.challenge_id === challengeId && like.user_id === user.id);
  try {
    if (existing) {
      const { error } = await supabase.from('challenge_likes')
        .delete().eq('challenge_id', challengeId).eq('user_id', user.id);
      if (error) throw error;
    } else {
      const { error } = await supabase.from('challenge_likes')
        .insert({ challenge_id: challengeId, user_id: user.id });
      if (error && error.code !== '23505') throw error;
    }
    await loadData();
  } catch (error) {
    console.error('Erreur like défi :', error);
    notify("Impossible d’enregistrer ton J’aime. Réessaie.");
    button.disabled = false;
  }
}

async function createChallenge(event) {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  const opponentId = String(data.get('opponent_id'));
  const opponentName = members.find((m) => m.id === opponentId)?.username || 'ton adversaire';
  const { data: created, error } = await supabase.from('challenges').insert({
    subject_id: String(data.get('subject_id')),
    challenger_id: user.id,
    opponent_id: opponentId,
    title: String(data.get('title')).trim(),
    stake_item: String(data.get('stake_item')).trim()
  }).select('id').single();
  if (error) return notify('❌ Le défi n’a pas pu être envoyé : ' + error.message);
  await sendPushNotification(opponentId, created.id, 'new_challenge');
  await loadData();
  notify(`✅ Défi envoyé à ${opponentName} ! Il apparaît dans ses défis en attente sur SUP-5.`);
}

async function acceptChallenge(id) {
  const { error } = await supabase.rpc('accept_challenge', {p_challenge_id:id});
  if (error) return notify(error.message);
  const challenge = challenges.find((item) => item.id === id);
  if (challenge) await sendPushNotification(challenge.challenger_id, id, 'challenge_accepted');
  await loadData();
  notify('✅ Défi accepté ! Vous êtes maintenant tous les deux engagés. Bonne chance !');
}

async function settleChallenge(winnerId, challengeId) {
  const challenge = challenges.find((c) => c.id === challengeId);
  if (!challenge) return notify('❌ Impossible de retrouver ce défi. Actualise la page et réessaie.');
  const winnerName = winnerId === challenge.challenger_id
    ? (challenge.challenger?.username || 'Le challenger')
    : (challenge.opponent?.username || 'L’adversaire');
  const loserName = winnerId === challenge.challenger_id
    ? (challenge.opponent?.username || 'L’adversaire')
    : (challenge.challenger?.username || 'Le challenger');
  if (!window.confirm(`Confirmer le résultat ?\n\n🏆 Gagnant : ${winnerName}\n😬 Perdant : ${loserName}\n🎁 Objet à remettre : ${challenge.stake_item}\n\nLe défi sera définitivement clôturé.`)) return;
  const { error } = await supabase.rpc('settle_challenge', {p_challenge_id:challengeId,p_winner_id:winnerId});
  if (error) return notify('❌ Le résultat n’a pas pu être enregistré : ' + error.message);
  await Promise.all([
    sendPushNotification(challenge.challenger_id, challengeId, 'challenge_result'),
    sendPushNotification(challenge.opponent_id, challengeId, 'challenge_result')
  ]);
  await loadData();
  if (winnerId === user.id) {
    notify(`🏆 Bravo, tu as gagné ! ${loserName} doit te remettre : ${challenge.stake_item}.`);
  } else if (challenge.challenger_id === user.id || challenge.opponent_id === user.id) {
    notify(`😬 Dommage, tu as perdu ! Tu dois remettre ${challenge.stake_item} à ${winnerName}.`);
  } else {
    notify(`✅ Résultat enregistré ! ${winnerName} remporte le défi. ${loserName} doit lui remettre : ${challenge.stake_item}.`);
  }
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

async function uploadMemberAvatar(event) {
  const input = event.currentTarget;
  const memberId = input.dataset.memberAvatarFile;
  const file = input.files?.[0];
  if (!file) return;
  if (profile?.role !== 'superadmin') {
    input.value = '';
    return notify('Seul le superadministrateur peut modifier les photos des membres.');
  }
  if (!['image/jpeg','image/png','image/webp'].includes(file.type)) {
    input.value = '';
    return notify('Choisis une image JPG, PNG ou WEBP.');
  }
  if (file.size > 3 * 1024 * 1024) {
    input.value = '';
    return notify('La photo doit faire 3 Mo maximum.');
  }
  const button = document.querySelector(`[data-change-avatar="${memberId}"]`);
  if (button) { button.disabled = true; button.textContent = 'Envoi…'; }
  try {
    const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `${memberId}/avatar.${extension}`;
    const { error: uploadError } = await supabase.storage.from('avatars').upload(path, file, {
      upsert: true,
      contentType: file.type,
      cacheControl: '3600'
    });
    if (uploadError) throw uploadError;
    const { data } = supabase.storage.from('avatars').getPublicUrl(path);
    const avatarUrl = `${data.publicUrl}?t=${Date.now()}`;
    const { error } = await supabase.rpc('superadmin_set_member_avatar', {
      p_user_id: memberId,
      p_avatar_url: avatarUrl
    });
    if (error) throw error;
    await loadData();
    notify('Photo du membre mise à jour.');
  } catch (error) {
    console.error('Erreur photo membre :', error);
    notify(`Impossible de modifier la photo : ${error.message || 'erreur inconnue'}`);
  } finally {
    if (button) { button.disabled = false; button.textContent = 'Changer la photo'; }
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

async function init() {
  if (!supabase) {
    render();
    return;
  }
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') {
      passwordRecovery = true;
      user = session?.user || null;
      profile = null;
      renderPasswordRecovery();
      return;
    }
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
setupMobilePullToRefresh();
init();
