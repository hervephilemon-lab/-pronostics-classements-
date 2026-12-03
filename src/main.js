import './style.css';

const SUBJECTS = ['Maths', 'Physique', 'Chimie', 'Anglais', 'Français', 'Informatique'];
const initial = {
  subject: 'Maths',
  credits: 1000,
  people: {
    Maths: ['Alex', 'Camille', 'Léo'],
    Physique: ['Camille', 'Sarah'],
    Chimie: ['Léo', 'Nina'],
    Anglais: ['Alex', 'Nina'],
    Français: ['Sarah'],
    Informatique: ['Léo', 'Camille']
  },
  rankings: {},
  bets: [],
  settled: {}
};
let state = load();
let pseudo = localStorage.getItem('pc-pseudo') || '';
let tab = 'classement';
let notice = '';

function load() {
  try { return { ...initial, ...JSON.parse(localStorage.getItem('pc-state') || '{}') }; }
  catch { return structuredClone(initial); }
}
function save() { localStorage.setItem('pc-state', JSON.stringify(state)); render(); }
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function list() { return state.people[state.subject] || []; }
function ranking() { return state.rankings[state.subject] || list(); }
function odds(person) { return Number(state.odds?.[state.subject]?.[person] || 2); }
function setNotice(s) { notice=s; render(); setTimeout(()=>{ if(notice===s){notice='';render();}},3000); }
function addPerson() {
  const el=document.querySelector('#new-person'); const name=el?.value.trim();
  if(!name) return;
  if(!state.people[state.subject]) state.people[state.subject]=[];
  if(state.people[state.subject].some(x=>x.toLowerCase()===name.toLowerCase())) return setNotice('Cette personne est déjà ajoutée.');
  state.people[state.subject].push(name); save(); setNotice(name+' a été ajouté·e.');
}
function move(name,dir) {
  const a=ranking(); const i=a.indexOf(name), j=i+dir;
  if(j<0||j>=a.length)return;
  [a[i],a[j]]=[a[j],a[i]]; state.rankings[state.subject]=a; save();
}
function placeBet(person) {
  const amount=Number(document.querySelector('#stake-'+CSS.escape(person))?.value);
  if(!Number.isInteger(amount)||amount<1) return setNotice('Indique une mise entière supérieure à 0.');
  if(amount>state.credits) return setNotice('Tu ne disposes pas d’assez de crédits.');
  if(state.settled[state.subject]) return setNotice('Ce classement est déjà clôturé.');
  state.credits-=amount;
  state.bets.push({id:crypto.randomUUID(),subject:state.subject,person,amount,odds:odds(person),pseudo:pseudo||'Anonyme',status:'En cours'});
  save(); setNotice('Pronostic enregistré !');
}
function settle() {
  const winner=ranking()[0];
  if(!winner) return setNotice('Ajoute au moins une personne.');
  if(state.settled[state.subject]) return setNotice('Ce classement est déjà clôturé.');
  state.settled[state.subject]=winner;
  for(const b of state.bets) if(b.subject===state.subject && b.status==='En cours') {
    if(b.person===winner) { b.status='Gagné'; b.payout=Math.floor(b.amount*b.odds); state.credits+=b.payout; }
    else b.status='Perdu';
  }
  save(); setNotice('Classement clôturé : '+winner+' remporte la première place.');
}
function resetSubject() {
  if(!confirm('Réinitialiser les paris et le classement de cette matière ?')) return;
  state.bets=state.bets.filter(b=>b.subject!==state.subject);
  delete state.rankings[state.subject]; delete state.settled[state.subject]; save();
}
function render() {
  const people=list(), ranks=ranking(), settled=state.settled[state.subject];
  document.querySelector('#app').innerHTML = `
    <header class="topbar"><a class="brand" href="#"><span class="brand-mark">PC</span><span>PRONOSTIQUE <b>CLASSEMENTS</b></span></a><div class="user-area"><span class="credit-pill">◈ ${state.credits.toLocaleString('fr-FR')} crédits</span><button class="ghost" id="profile-btn">${pseudo?esc(pseudo):'Définir mon pseudo'}</button></div></header>
    <main>
      <section class="hero"><div class="eyebrow">LE JEU DES CLASSEMENTS</div><h1>Qui sera <span>premier&nbsp;?</span></h1><p>Choisis une matière, compose ton classement et mise tes crédits virtuels sur tes favoris.</p><div class="demo-note">MODE DÉMO · Données enregistrées uniquement sur cet appareil</div></section>
      <section class="subject-row"><div><div class="section-label">MATIÈRE</div><div class="subject-select-wrap"><select id="subject">${SUBJECTS.map(s=>`<option ${s===state.subject?'selected':''}>${s}</option>`).join('')}</select><span>⌄</span></div></div><div class="tabs">${[['classement','Classement'],['paris','Mes pronostics'],['joueurs','Participants']].map(([id,label])=>`<button data-tab="${id}" class="${tab===id?'active':''}">${label}</button>`).join('')}</div></section>
      ${notice?'<div class="notice">'+esc(notice)+'</div>':''}
      ${tab==='classement'?renderRanking(ranks,settled):tab==='paris'?renderBets():renderPeople(people)}
      <footer><span>Pronostique Classements</span><span>Crédits fictifs · Aucun argent réel</span></footer>
    </main>`;
  document.querySelector('#subject').onchange=e=>{state.subject=e.target.value;save();};
  document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;render();});
  document.querySelector('#profile-btn').onclick=()=>{const p=prompt('Choisis ton pseudo :',pseudo);if(p!==null){pseudo=p.trim().slice(0,24);localStorage.setItem('pc-pseudo',pseudo);render();}};
  document.querySelector('#add-person')?.addEventListener('click',addPerson);
  document.querySelector('#new-person')?.addEventListener('keydown',e=>{if(e.key==='Enter')addPerson();});
  document.querySelectorAll('[data-move]').forEach(b=>b.onclick=()=>move(b.dataset.move,Number(b.dataset.dir)));
  document.querySelectorAll('[data-bet]').forEach(b=>b.onclick=()=>placeBet(b.dataset.bet));
  document.querySelector('#settle')?.addEventListener('click',settle);
  document.querySelector('#reset')?.addEventListener('click',resetSubject);
}
function renderRanking(ranks,settled) {
 return `<section class="content-grid"><div class="panel ranking-panel"><div class="panel-head"><div><div class="section-label">ORDRE DU CLASSEMENT</div><h2>Les favoris</h2></div><span class="tag">${ranks.length} participant${ranks.length>1?'s':''}</span></div>
 ${ranks.length?ranks.map((p,i)=>`<div class="rank-row"><span class="rank-number">${String(i+1).padStart(2,'0')}</span><span class="avatar avatar-${i%5}">${esc(p.slice(0,1).toUpperCase())}</span><div class="person-name">${esc(p)}${i===0?'<small>Favori actuel</small>':''}</div><div class="move-actions"><button data-move="${esc(p)}" data-dir="-1" aria-label="Monter" ${i===0?'disabled':''}>↑</button><button data-move="${esc(p)}" data-dir="1" aria-label="Descendre" ${i===ranks.length-1?'disabled':''}>↓</button></div></div>`).join(''):'<div class="empty">Aucun participant pour le moment. Ajoute des personnes dans l’onglet Participants.</div>'}
 <div class="panel-foot"><span>Utilise les flèches pour modifier l’ordre.</span><button class="text-btn" id="reset">Réinitialiser</button></div></div>
 <aside class="panel bet-panel"><div class="section-label">FAIS TON PRONOSTIC</div><h2>Mise sur le n°1</h2><p class="muted">Choisis la personne qui terminera en tête et indique ta mise.</p>
 ${settled?'<div class="winner-box">🏆 Classement clôturé<br><b>'+esc(settled)+'</b> est arrivé·e premier·e.</div>':ranks.map(p=>`<div class="bet-option"><div><b>${esc(p)}</b><small>Cote démo : ${odds(p).toFixed(2).replace('.',',')}×</small></div><div class="bet-controls"><input id="stake-${esc(p)}" type="number" min="1" max="${state.credits}" placeholder="Crédits"><button data-bet="${esc(p)}">Miser</button></div></div>`).join('')}
 <div class="balance-line"><span>Solde disponible</span><b>◈ ${state.credits.toLocaleString('fr-FR')}</b></div>
 <div class="admin-area"><button id="settle" class="settle-btn" ${settled?'disabled':''}>Clôturer le classement (démo)</button><small>Action de démonstration : le premier de la liste est déclaré gagnant.</small></div>
 </aside></section>`;
}
function renderBets() {
 const bets=state.bets.filter(b=>b.pseudo=== (pseudo||'Anonyme'));
 return `<section class="panel wide-panel"><div class="panel-head"><div><div class="section-label">TON HISTORIQUE</div><h2>Mes pronostics</h2></div><span class="tag">${bets.length} pari${bets.length>1?'s':''}</span></div>
 ${bets.length?'<div class="table-wrap"><table><thead><tr><th>Matière</th><th>Personne</th><th>Mise</th><th>Cote</th><th>Résultat</th><th>Gain</th></tr></thead><tbody>'+bets.slice().reverse().map(b=>`<tr><td>${esc(b.subject)}</td><td><b>${esc(b.person)}</b></td><td>${b.amount} ◈</td><td>${b.odds.toFixed(2)}</td><td><span class="status ${b.status==='Gagné'?'won':b.status==='Perdu'?'lost':''}">${b.status}</span></td><td>${b.payout?b.payout+' ◈':'—'}</td></tr>`).join('')+'</tbody></table></div>':'<div class="empty">Tu n’as pas encore fait de pronostic. Va dans l’onglet Classement pour commencer.</div>'}</section>`;
}
function renderPeople(people) {
 return `<section class="panel wide-panel"><div class="panel-head"><div><div class="section-label">GÉRER LES PARTICIPANTS</div><h2>Qui participe ?</h2></div><span class="tag">${people.length} inscrit${people.length>1?'s':''}</span></div><p class="muted">Ajoute les personnes dont tu souhaites prédire le classement en ${esc(state.subject.toLowerCase())}.</p><div class="add-row"><input id="new-person" maxlength="35" placeholder="Nom ou pseudo de la personne"><button id="add-person">+ Ajouter</button></div><div class="people-list">${people.map((p,i)=>`<div class="person-chip"><span class="avatar avatar-${i%5}">${esc(p.slice(0,1).toUpperCase())}</span><b>${esc(p)}</b></div>`).join('')||'<div class="empty">Aucun participant ajouté.</div>'}</div></section>`;
}
render();
