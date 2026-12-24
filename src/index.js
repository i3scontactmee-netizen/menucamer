import { env } from 'cloudflare:workers';
import { httpServerHandler } from 'cloudflare:node';
import express from 'express';
import cookieSession from 'cookie-session';
import crypto from 'node:crypto';
const norm = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const stmt = (s, a) => env.DB.prepare(s).bind(...a);
const all = async (s, ...a) => (await stmt(s, a).all()).results;
const one = (s, ...a) => stmt(s, a).first();
const run = async (s, ...a) => (await stmt(s, a).run()).meta.last_row_id;
const hash = (p, sel = crypto.randomBytes(16).toString('hex')) => sel + ':' + crypto.scryptSync(p, sel, 32).toString('hex');
const verify = (p, h) => hash(p, h.split(':')[0]) === h;

const elementsDe = async id => await all('SELECT e.nom, e.categorie, x.groupe FROM offre_element x JOIN element e ON e.id=x.element_id WHERE x.offre_id=? ORDER BY e.categorie DESC, e.nom', id);
// « Ndolè + Plantain ou Miondo » : les éléments au choix sont reliés par « ou »
const titrePlat = els => [...els.filter(e => !e.groupe).map(e => e.nom), els.filter(e => e.groupe).map(e => e.nom).join(' ou ')].filter(Boolean).join(' + ');
const composition = async id => { const els = await elementsDe(id), inclus = els.filter(e => !e.groupe).map(e => e.nom), choix = els.filter(e => e.groupe).map(e => e.nom);
  return [inclus.length ? 'Inclus : ' + inclus.join(', ') : '', choix.length > 1 ? 'Au choix : ' + choix.join(' ou ') : choix.join('')].filter(Boolean).join('. '); };
// html`` échappe toutes les valeurs, sauf le HTML déjà construit
class H { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = v => Array.isArray(v) ? v.map(esc).join('') : v instanceof H ? v.s : String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const html = (t, ...v) => new H(t.reduce((a, s, i) => a + esc(v[i - 1]) + s));
const opt = (value, label, sel) => html`<option value="${value}" ${String(value) === String(sel) ? 'selected' : ''}>${label}</option>`;
const csrf = req => html`<input type="hidden" name="csrf" value="${req.session.csrf}">`;

const CSS = `*{box-sizing:border-box}body{font:16px/1.45 system-ui,sans-serif;max-width:32rem;margin:auto;padding:0 0 5.5rem;background:#fff;color:#0b1f4d}main{padding:0 1rem}a{color:#0b3bbd;text-decoration:none}
header{display:flex;align-items:center;gap:.6rem;padding:.6rem 1rem}header img{height:56px}header b{font-size:1.9rem;line-height:1}header b span{color:#c8920c}header small{display:block;font-style:italic;font-weight:600}
label{display:block;margin:.6rem 0;font-weight:600}input:not([type=checkbox]),select,textarea{display:block;width:100%;padding:.75rem;font:inherit;color:inherit;border:1px solid #d5d9e4;border-radius:12px;background:#fff}
button,.cta{display:block;width:100%;text-align:center;margin:.5rem 0;padding:.75rem;font:inherit;font-weight:700;background:#ffc226;color:#0b1f4d;border:0;border-radius:14px}article{border:1px solid #e3e6ee;border-radius:14px;padding:.8rem;margin:.7rem 0}
.hero{margin:0 -1rem;padding:1.5rem 1rem 3.5rem;color:#fff;background:linear-gradient(90deg,#2b1305 40%,#2b130533),url(/images/hero.jpg) right center/auto 100% no-repeat,#2b1305}.hero h1{margin:0;max-width:17rem;font-size:1.8rem;line-height:1.15}.hero em{color:#ffc226;font-style:normal}
.card{position:relative;margin-top:-2.5rem;background:#fff;border-radius:20px;box-shadow:0 6px 24px #0b1f4d26;padding:.5rem .8rem}
.atouts{display:grid;grid-template-columns:repeat(4,1fr);gap:.5rem;margin:1rem 0;text-align:center;font-size:.78rem;font-weight:700}.atouts div{padding:.7rem .2rem;border-radius:14px;background:#eef4fe}.atouts i{display:block;font-style:normal;font-size:1.6rem}
.titre{display:flex;justify-content:space-between;align-items:center}.liste{display:grid;grid-auto-flow:column;grid-auto-columns:11rem;gap:.7rem;overflow-x:auto}.liste article{padding:0;overflow:hidden}.liste img{width:100%;height:7rem;object-fit:cover}.liste div{padding:0 .6rem}
.bas{position:fixed;bottom:0;left:0;right:0;max-width:32rem;margin:auto;display:flex;justify-content:space-around;background:#fff;border-top:1px solid #e3e6ee;padding:.4rem;font-size:.8rem;font-weight:600;text-align:center}.bas a{color:#0b1f4d;min-width:4rem}.bas .on{color:#0b3bbd;border-bottom:3px solid #0b3bbd}.bas i{display:block;font-style:normal;font-size:1.4rem}`;
const page = (req, res, body) => { const r = req.session.role;
  const lien = (url, ico, t) => html`<a href="${url}" class="${req.path === url ? 'on' : ''}"><i aria-hidden="true">${ico}</i>${t}</a>`;
  res.send(String(html`<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MenuCamer</title><link rel="manifest" href="/manifest.webmanifest"><meta name="theme-color" content="#0b1f4d"><link rel="apple-touch-icon" href="/images/icone-192.png"><style>${new H(CSS)}</style>
<header><img src="/images/logo.jpg" alt=""><div><b>Menu<span>Camer</span></b><small>Trouvez. Comparez. Régalez-vous !</small></div></header>
<main>${req.query.msg ? html`<p role="status"><strong>${req.query.msg}</strong></p>` : ''}${body}</main>
<nav class="bas">${lien('/', '🏠', 'Accueil')}${lien('/recherche', '🔍', 'Recherche')}${r === 'resto' ? lien('/mes-offres', '📋', 'Mes offres') : r === 'admin' ? lien('/admin', '🛠️', 'Gestion') : ''}${r ? lien('/deconnexion', '🚪', 'Quitter') : lien('/connexion', '👤', 'Restaurateur')}</nav><script>navigator.serviceWorker?.register('/sw.js')</script>`)); };

const lieux = async (sel, tous) => { const q = await all('SELECT * FROM quartier ORDER BY ville,nom'), v = q.find(x => String(x.id) === String(sel.quartier))?.ville || sel.ville || 'Yaoundé';
  return html`<label>Ville<select id="v" name="ville">${[...new Set(q.map(x => x.ville))].map(x => opt(x, x, v))}</select></label>
<label>Quartier<select id="qu" name="quartier">${tous ? html`<option value="">Tous les quartiers</option>` : ''}${q.map(x => html`<option value="${x.id}" data-v="${x.ville}" ${String(x.id) === String(sel.quartier) ? 'selected' : ''}>${x.nom}</option>`)}</select></label>
<script>(()=>{const v=document.getElementById('v'),s=document.getElementById('qu'),o=[...s.options];const f=()=>{const c=s.value;s.replaceChildren(...o.filter(x=>!x.dataset.v||x.dataset.v===v.value));s.value=c;if(s.selectedIndex<0)s.selectedIndex=0};v.onchange=f;f()})()</script>`; };

const app = express();
app.use(express.urlencoded({ extended: false }), cookieSession({ name: 'mc', keys: [env.SESSION_SECRET], maxAge: 7 * 864e5, sameSite: 'lax' }));
app.use((req, res, next) => { req.session.csrf ||= crypto.randomBytes(16).toString('hex'); req.body ||= {};
  if (req.method === 'POST' && req.body.csrf !== req.session.csrf) return res.status(400).send('Formulaire expiré, rechargez la page.'); next(); });

app.get('/', async (req, res) => { const restos = await all("SELECT r.id, r.nom, z.nom quartier, z.ville FROM restaurant r JOIN quartier z ON z.id=r.quartier_id WHERE r.statut='valide' ORDER BY r.id LIMIT 6");
  page(req, res, html`<section class="hero"><h1>Découvrez les <em>meilleurs menus</em> près de chez vous !</h1><p>Restaurants, plats, quartiers…<br>Tout en un seul endroit !</p></section>
<form class="card" action="/recherche"><label>Menu<input name="menu" placeholder="Rechercher un menu…"></label>${await lieux({}, true)}<button>🔍 Rechercher</button></form>
<a class="cta" href="/recherche">Où manger</a>
<div class="atouts">${[['🍽️','Restaurants par quartier'],['🍴','Menus variés'],['🏷️','Prix affichés'],['📞','Appel direct']].map(([i, t]) => html`<div><i aria-hidden="true">${i}</i>${t}</div>`)}</div>
<div class="titre"><h2>Restaurants à découvrir</h2><a href="/recherche">Voir plus</a></div>
${restos.length ? '' : html`<p>Les premiers restaurants arrivent bientôt.</p>`}<div class="liste">${restos.map((r, i) => html`<article><img src="/images/r${i % 3 + 1}.jpg" alt=""><div><h3>${r.nom}</h3><p>📍 ${r.ville}, ${r.quartier}</p><a class="cta" href="/restaurant/${r.id}">Voir les menus</a></div></article>`)}</div>
<p><a href="/inscription">Vous êtes restaurateur ? Créez votre compte</a></p>`); });

app.get('/recherche', async (req, res) => { const a = req.query; let found = null;
  if (a.ville) { const p = [a.ville];
    let sql = `SELECT o.*, (SELECT group_concat(e.nom, ' ') FROM offre_element x JOIN element e ON e.id=x.element_id WHERE x.offre_id=o.id) noms, r.id rid, r.nom resto, z.nom quartier, z.ville FROM offre o JOIN restaurant r ON r.id=o.restaurant_id JOIN quartier z ON z.id=r.quartier_id
    WHERE r.statut='valide' AND o.disponible=1 AND z.ville=?`;
    for (const [k, c] of [['quartier',' AND z.id=?'],['type',' AND o.type=?'],['max',' AND o.prix<=?']]) if (a[k]) { sql += c; p.push(k === 'type' ? a[k] : Number(a[k])); }
    found = (await all(sql + ' ORDER BY o.type, o.prix', ...p)).filter(o => norm(o.titre + ' ' + o.noms).includes(norm(a.menu))); }
  const menus = (await all("SELECT nom FROM element WHERE statut='valide' UNION SELECT o.titre FROM offre o JOIN restaurant r ON r.id=o.restaurant_id WHERE r.statut='valide' AND o.disponible=1 ORDER BY 1")).map(x => x.nom);
  page(req, res, html`<h1>Où manger ?</h1><form><label>Saisir un menu<input id="m" name="menu" list="menus" value="${a.menu}" placeholder="Ex. ndole"></label><datalist id="menus">${menus.map(m => html`<option value="${m}">`)}</datalist>
  <label>Ou le choisir dans la liste<select onchange="document.getElementById('m').value=this.value"><option value="">Tous les menus</option>${menus.map(m => opt(m, m, a.menu))}</select></label>
  ${await lieux(a, true)}<label>Type<select name="type">${opt('', 'Plats et formules', a.type)}${opt('plat', 'Plats', a.type)}${opt('formule', 'Formules', a.type)}</select></label>
  <label>Budget maximum (FCFA)<input type="number" name="max" value="${a.max}"></label><button>Rechercher</button></form>
  ${found ? html`<h2>${found.length} résultat(s)</h2>${found.length ? found.map(o => html`<article><strong>${o.titre}</strong> (${o.type}) : ${o.prix} FCFA<br><a href="/restaurant/${o.rid}">${o.resto}</a>, ${o.quartier}, ${o.ville}<br><small>Prix mis à jour le ${o.maj}</small></article>`) : html`<p>Aucune offre. Essayez un autre quartier ou un budget plus élevé.</p>`}` : ''}`); });

app.get('/restaurant/:id', async (req, res) => { const r = await one("SELECT r.*, z.nom quartier, z.ville, u.tel FROM restaurant r JOIN quartier z ON z.id=r.quartier_id JOIN utilisateur u ON u.id=r.user_id WHERE r.id=? AND r.statut='valide'", req.params.id);
  if (!r) return res.sendStatus(404);
  const offres = await all('SELECT * FROM offre WHERE restaurant_id=? AND disponible=1', r.id); for (const o of offres) o.compo = await composition(o.id);
  page(req, res, html`<h1>${r.nom}</h1><p>${r.quartier}, ${r.ville}<br>${r.repere}<br><a href="tel:${r.tel}">Appeler le ${r.tel}</a></p>${offres.map(o => html`<article><strong>${o.titre}</strong> : ${o.prix} FCFA<br>${o.compo}<br>${o.description} ${o.jours}</article>`)}`); });

const login = (req, res, u) => { req.session = { uid: u.id, role: u.role }; res.redirect(u.role === 'admin' ? '/admin' : '/mes-offres'); };
const retour = (res, url, msg) => res.redirect(url + '?msg=' + encodeURIComponent(msg));
app.get('/inscription', async (req, res) => page(req, res, html`<h1>Créer un compte</h1><form method="post">${csrf(req)}<label>Votre nom<input name="nom" required></label><label>Nom du restaurant<input name="resto" required></label><label>Téléphone<input name="tel" type="tel" required></label>${await lieux({}, false)}<label>Repère<input name="repere" placeholder="Face à la pharmacie"></label><label>Mot de passe (8 caractères minimum)<input name="mdp" type="password" minlength="8" required></label><button>Créer mon compte</button></form>`));
app.post('/inscription', async (req, res) => { const f = req.body;
  if (!f.nom || !f.resto || !f.tel || !(f.mdp?.length >= 8)) return retour(res, '/inscription', 'Remplissez tous les champs (mot de passe : 8 caractères minimum).');
  if (f.tel === env.ADMIN_TEL || await one('SELECT 1 FROM utilisateur WHERE tel=?', f.tel)) return retour(res, '/inscription', 'Ce numéro a déjà un compte.');
  const id = Number(await run("INSERT INTO utilisateur(nom,tel,mdp,role) VALUES(?,?,?,'resto')", f.nom, f.tel, hash(f.mdp)));
  await run('INSERT INTO restaurant(user_id,quartier_id,nom,repere) VALUES(?,?,?,?)', id, Number(f.quartier), f.resto, f.repere ?? '');
  login(req, res, { id, role: 'resto' }); });
app.get('/connexion', async (req, res) => page(req, res, html`<h1>Espace restaurateur</h1><form method="post">${csrf(req)}<label>Téléphone<input name="tel" type="tel" required></label><label>Mot de passe<input name="mdp" type="password" required></label><button>Se connecter</button></form>`));
app.post('/connexion', async (req, res) => { const tel = String(req.body.tel ?? '').slice(0, 30), mdp = String(req.body.mdp ?? '');
  const n = await one("INSERT INTO tentative(tel,n,debut) VALUES(?,1,unixepoch()) ON CONFLICT(tel) DO UPDATE SET n=IIF(unixepoch()-debut>900,1,n+1), debut=IIF(unixepoch()-debut>900,unixepoch(),debut) RETURNING n", tel);
  if (n.n > 5) return retour(res, '/connexion', 'Trop d’essais. Réessayez dans 15 minutes.');
  let u = null;
  if (tel === env.ADMIN_TEL) { if (mdp === env.ADMIN_MDP) u = { id: 0, role: 'admin' }; }
  else { const x = await one('SELECT * FROM utilisateur WHERE tel=?', tel); if (x && verify(mdp, x.mdp)) u = x; }
  if (!u) return retour(res, '/connexion', 'Numéro ou mot de passe incorrect.');
  await run('DELETE FROM tentative WHERE tel=?', tel); login(req, res, u); });
app.get('/deconnexion', async (req, res) => { req.session = null; res.redirect('/'); });

const seul = role => async (req, res, next) => { if (req.session.role !== role) return res.redirect('/connexion');
  if (role === 'resto') req.resto = await one('SELECT * FROM restaurant WHERE user_id=?', req.session.uid); next(); };
app.get('/mes-offres', seul('resto'), async (req, res) => { const o = await all('SELECT * FROM offre WHERE restaurant_id=?', req.resto.id);
  page(req, res, html`<h1>${req.resto.nom}</h1>${req.resto.statut !== 'valide' ? html`<p>Votre restaurant sera visible après validation par l’administrateur.</p>` : ''}<p><a class="cta" href="/offre">Ajouter une offre</a></p>
  ${o.length ? o.map(x => html`<article><strong>${x.titre}</strong> : ${x.prix} FCFA (${x.disponible ? 'visible' : 'masquée'}) <a href="/offre/${x.id}">Modifier</a><form method="post" action="/offre/${x.id}/masquer">${csrf(req)}<button>${x.disponible ? 'Masquer' : 'Afficher'}</button></form></article>`) : html`<p>Ajoutez votre premier plat.</p>`}`); });

const mienne = async req => req.params.id ? await one('SELECT * FROM offre WHERE id=? AND restaurant_id=?', req.params.id, req.resto.id) : {};
app.get('/offre{/:id}', seul('resto'), async (req, res) => { const o = await mienne(req); if (!o) return res.sendStatus(404);
  const l = new Map((await all('SELECT * FROM offre_element WHERE offre_id=?', o.id ?? 0)).map(x => [x.element_id, x.groupe]));
  page(req, res, html`<h1>${o.id ? 'Modifier' : 'Ajouter'} une offre</h1><form method="post">${csrf(req)}<label>Type<select name="type">${opt('plat', 'Plat', o.type)}${opt('formule', 'Formule', o.type)}</select></label>
  <label>Nom (formule seulement)<input name="titre" value="${o.type === 'formule' ? o.titre : ''}"></label><fieldset><legend>Éléments</legend>${(await all("SELECT * FROM element WHERE statut!='rejete' ORDER BY categorie DESC, nom")).map(e => html`<div><input type="checkbox" name="el" value="${e.id}" aria-label="${e.nom}" ${l.has(e.id) ? 'checked' : ''}> ${e.nom} ${e.categorie === 'accompagnement' ? html`<small><input type="checkbox" name="choix" value="${e.id}" ${l.get(e.id) ? 'checked' : ''}> au choix</small>` : ''}</div>`)}</fieldset>
  <label>Proposer un plat absent<input name="nouveau"></label><label>Description<textarea name="description">${o.description}</textarea></label><label>Prix (FCFA)<input name="prix" type="number" min="0" required value="${o.prix}"></label><label>Jours et réservation<input name="jours" value="${o.jours}"></label><button>Enregistrer</button></form>`); });
app.post('/offre/:id/masquer', seul('resto'), async (req, res) => { await run('UPDATE offre SET disponible=1-disponible WHERE id=? AND restaurant_id=?', req.params.id, req.resto.id); res.redirect('/mes-offres'); });
app.post('/offre{/:id}', seul('resto'), async (req, res) => { const o = await mienne(req), f = req.body; if (!o) return res.sendStatus(404);
  const ids = [f.el ?? []].flat().map(Number), n = f.nouveau?.trim();
  if (n) ids.push((await all('SELECT id,nom FROM element')).find(e => norm(e.nom) === norm(n))?.id ?? await run("INSERT INTO element(nom,categorie,statut) VALUES(?,'plat','attente')", n));
  const els = (await Promise.all([...new Set(ids)].map(i => one('SELECT * FROM element WHERE id=?', i)))).filter(Boolean);
  const choix = new Set([f.choix ?? []].flat().map(Number));
  els.sort((a, b) => (b.categorie === 'plat') - (a.categorie === 'plat'));
  const titre = f.type === 'formule' ? f.titre?.trim() : titrePlat(els.map(e => ({ nom: e.nom, groupe: choix.has(e.id) })));
  if (!els.length || !titre || !/^\d+$/.test(f.prix)) return retour(res, req.path, 'Choisissez au moins un élément, un prix et, pour une formule, un nom.');
  const v = [f.type === 'formule' ? 'formule' : 'plat', titre, f.description ?? '', Number(f.prix), f.jours ?? ''];
  let id = o.id;
  if (id) await run('UPDATE offre SET type=?,titre=?,description=?,prix=?,jours=?,maj=CURRENT_DATE WHERE id=?', ...v, id);
  else id = Number(await run('INSERT INTO offre(type,titre,description,prix,jours,restaurant_id) VALUES(?,?,?,?,?,?)', ...v, req.resto.id));
  await run('DELETE FROM offre_element WHERE offre_id=?', id);
  for (const e of els) await run('INSERT INTO offre_element VALUES(?,?,?)', id, e.id, choix.has(e.id) ? 1 : null);
  res.redirect('/mes-offres'); });

app.get('/admin', seul('admin'), async (req, res) => {
  const w = (await all("SELECT r.id, r.nom, u.nom gerant, u.tel, z.nom quartier, z.ville, r.repere FROM restaurant r JOIN utilisateur u ON u.id=r.user_id JOIN quartier z ON z.id=r.quartier_id WHERE r.statut='attente'"))
    .map(x => ({ t: 'restaurant', ...x, detail: `Gérant : ${x.gerant}. Tél. : ${x.tel}. ${x.quartier}, ${x.ville}. Repère : ${x.repere || 'non renseigné'}` }));
  for (const x of await all("SELECT e.id, e.nom, (SELECT group_concat(DISTINCT r.nom) FROM offre_element l JOIN offre o ON o.id=l.offre_id JOIN restaurant r ON r.id=o.restaurant_id WHERE l.element_id=e.id) par FROM element e WHERE e.statut='attente'"))
    w.push({ t: 'element', ...x, detail: 'Proposé par : ' + (x.par || 'inconnu') });
  page(req, res, html`<h1>Administration</h1><h2>À valider</h2>${w.length ? w.map(x => html`<article>${x.t} : <strong>${x.nom}</strong><br>${x.detail}<form method="post">${csrf(req)}<input type="hidden" name="action" value="${x.t}"><input type="hidden" name="id" value="${x.id}"><button name="statut" value="valide">Valider</button> <button name="statut" value="rejete">Rejeter</button></form></article>`) : html`<p>Rien à valider.</p>`}
  <h2>Ajouter un quartier</h2><form method="post">${csrf(req)}<input type="hidden" name="action" value="quartier"><label>Ville<input name="ville" required></label><label>Quartier<input name="nom" required></label><button>Ajouter</button></form>`); });
app.post('/admin', seul('admin'), async (req, res) => { const f = req.body;
  if (f.action === 'quartier') await run('INSERT OR IGNORE INTO quartier(ville,nom) VALUES(?,?)', f.ville.trim(), f.nom.trim());
  else if (['restaurant','element'].includes(f.action) && ['valide','rejete'].includes(f.statut)) await run(`UPDATE ${f.action} SET statut=? WHERE id=?`, f.statut, Number(f.id));
  res.redirect('/admin'); });

app.listen(3000);
export default httpServerHandler({ port: 3000 });
