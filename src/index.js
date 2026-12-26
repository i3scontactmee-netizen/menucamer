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
// « Ndolè - Viande de bœuf + Plantain » : sauce, puis obstacles, puis compléments
const groupe = (els, c) => { const l = els.filter(e => e.categorie === c); return [...l.filter(e => !e.groupe).map(e => e.nom), l.filter(e => e.groupe).map(e => e.nom).join(' ou ')].filter(Boolean).join(' + '); };
const titrePlat = els => [[groupe(els, 'sauce'), groupe(els, 'obstacle')].filter(Boolean).join(' - '), groupe(els, 'complement')].filter(Boolean).join(' + ');
const COLONNES = [['sauce', 'Sauce / plat'], ['obstacle', 'Obstacles'], ['complement', 'Compléments']];
const composition = async id => { const els = await elementsDe(id); return COLONNES.map(([c, t]) => groupe(els, c) && `${t} : ${groupe(els, c)}`).filter(Boolean).join('. '); };
// Numéro camerounais à 9 chiffres : indicatif 237 ajouté pour WhatsApp
const contacts = (tel, rid) => { const n = String(tel).replace(/\D/g, '').replace(/^00/, ''), i = n.length === 9 ? '237' + n : n;
  return html`<div class="contact"><a href="tel:+${i}" onclick="fetch('/clic/${rid}/appel',{method:'POST',keepalive:true})">📞 Appeler</a><a class="wa" href="https://wa.me/${i}" onclick="fetch('/clic/${rid}/whatsapp',{method:'POST',keepalive:true})">WhatsApp</a></div>`; };
// Icônes du dessin fourni
const ICONES = { visib: 'M3 20h18M5 20v-5h3v5M11 20v-8h3v8M17 20V9h3v11M4 10l6-5 3 3 6-5M15 3h4v4', clients: 'M12 11a3 3 0 100-6 3 3 0 000 6zM6 19c0-4 3-6 6-6s6 2 6 6zM4.5 11a2 2 0 100-4 2 2 0 000 4zM19.5 11a2 2 0 100-4 2 2 0 000 4z', ventes: 'M3 20h18M6 20v-4h3v4M11 20v-7h3v7M16 20v-9h3v9M4 12l12-9M11 3h5v5', quartier: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5M8 14h2M14 14h2', menus: 'M7 3v18M4 3v6c0 3 6 3 6 0V3M17 21V3c-3 1-4 5-3 10h3', prix: 'M3 12l9-9h8v8l-9 9zM16 7h.01', appel: 'M6 3l3 5-2 2c2 4 3 5 7 7l2-2 5 3-2 3C10 22 2 12 3 5z', toque: 'M7 14c-5-1-3-9 2-7 1-4 7-4 8 0 5-2 6 6 0 7v6H7zM7 17h10' };
const ico = (n, c) => html`<svg viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONES[n]}"/></svg>`;
const AUJ = "date('now','+1 hours')";
const compter = (type, rid = 0) => run(`INSERT INTO stat VALUES(${AUJ},?,?,1) ON CONFLICT DO UPDATE SET n=n+1`, type, rid);
const bilan = rid => all(`SELECT type, sum(n) n FROM stat WHERE jour>date(${AUJ},'-30 days') ${rid ? 'AND rid=' + Number(rid) : ''} GROUP BY type`);
const chiffres = l => { const v = t => l.find(x => x.type === t)?.n || 0; return `Appels : ${v('appel')}. WhatsApp : ${v('whatsapp')}.`; };
const signaler = id => html`<small><a href="/signaler/${id}">⚠️ Signaler un prix erroné</a></small>`;
const image = (res, d) => { const m = /^data:(image\/jpeg);base64,(.+)$/.exec(d || ''); if (!m) return res.sendStatus(404); res.type(m[1]).send(Buffer.from(m[2], 'base64')); };
// Réduit la photo sur le téléphone avant l’envoi
const champPhoto = () => html`<label>Photo<input type="file" accept="image/*" id="f"></label><input type="hidden" name="photo" id="p"><script>f.onchange=async()=>{const b=f.form.querySelector('button');b.disabled=true;try{const i=await createImageBitmap(f.files[0]),k=Math.min(1,800/Math.max(i.width,i.height)),c=document.createElement('canvas');c.width=i.width*k;c.height=i.height*k;c.getContext('2d').drawImage(i,0,0,c.width,c.height);p.value=c.toDataURL('image/jpeg',.7)}finally{b.disabled=false}}</script>`;
const action = (req, url, champs, bouton) => html`<form method="post" action="${url}">${csrf(req)}${Object.entries(champs).map(([k, v]) => html`<input type="hidden" name="${k}" value="${v}">`)}<button>${bouton}</button></form>`;
const supprimer = async uid => { const mien = 'SELECT o.id FROM offre o JOIN restaurant r ON r.id=o.restaurant_id WHERE r.user_id=?';
  for (const t of ['offre_element', 'photo', 'signalement']) await run(`DELETE FROM ${t} WHERE offre_id IN (${mien})`, uid);
  await run('DELETE FROM offre WHERE restaurant_id IN (SELECT id FROM restaurant WHERE user_id=?)', uid);
  await run('DELETE FROM restaurant WHERE user_id=?', uid); await run('DELETE FROM utilisateur WHERE id=?', uid); };

// html`` échappe toutes les valeurs, sauf le HTML déjà construit
class H { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = v => Array.isArray(v) ? v.map(esc).join('') : v instanceof H ? v.s : String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const html = (t, ...v) => new H(t.reduce((a, s, i) => a + esc(v[i - 1]) + s));
const opt = (value, label, sel) => html`<option value="${value}" ${String(value) === String(sel) ? 'selected' : ''}>${label}</option>`;
const csrf = req => html`<input type="hidden" name="csrf" value="${req.session.csrf}">`;

const CSS = `*{box-sizing:border-box}body{font:16px/1.45 system-ui,sans-serif;max-width:32rem;margin:auto;padding:0 0 5.5rem;background:#fff;color:#0b1f4d}main{padding:0 1rem}a{color:#0b3bbd;text-decoration:none}
header{position:sticky;top:0;z-index:10;background:#fff;box-shadow:0 2px 8px #0b1f4d1a;display:flex;align-items:center;gap:.6rem;padding:.6rem 1rem}header img{height:56px}header b{font-size:1.9rem;line-height:1}header b span{color:#c8920c}header small{display:block;font-style:italic;font-weight:600}
label{display:block;margin:.6rem 0;font-weight:600}input:not([type=checkbox]),select,textarea{display:block;width:100%;padding:.75rem;font:inherit;color:inherit;border:1px solid #d5d9e4;border-radius:12px;background:#fff}
button,.cta{display:inline-block;width:auto;text-align:center;margin:.3rem .2rem .3rem 0;padding:.45rem 1rem;font:700 .88rem system-ui,sans-serif;background:#ffc226;color:#0b1f4d;border:0;border-radius:99px;cursor:pointer}article{border:1px solid #e3e6ee;border-radius:14px;padding:.8rem;margin:.7rem 0}
.hero{margin:0 -1rem;padding:1.5rem 1rem 3.5rem;color:#fff;background:linear-gradient(90deg,#2b1305 40%,#2b130533),url(/images/hero.jpg) right center/auto 100% no-repeat,#2b1305}.hero h1{margin:0;max-width:17rem;font-size:1.8rem;line-height:1.15}.hero em{color:#ffc226;font-style:normal}
.card{position:relative;margin-top:-2.5rem;background:#fff;border-radius:20px;box-shadow:0 6px 24px #0b1f4d26;padding:.5rem .8rem}
.atouts{display:grid;grid-template-columns:repeat(4,1fr);gap:.5rem;margin:1rem 0;text-align:center;font-size:.78rem;font-weight:700}.atouts div{padding:.7rem .2rem;border-radius:14px;background:#eef4fe}.atouts i{display:block;font-style:normal;font-size:1.6rem}
.titre{display:flex;justify-content:space-between;align-items:center}.liste{display:grid;grid-auto-flow:column;grid-auto-columns:11rem;gap:.7rem;overflow-x:auto}.liste article{padding:0;overflow:hidden}.liste article{min-width:0;display:flex;flex-direction:column;overflow-wrap:anywhere}.liste h3{margin:.4rem 0;font-size:1rem;line-height:1.25}.liste p{margin:0;font-size:.85rem}.liste div{flex:1;display:flex;flex-direction:column}.liste .cta{margin-top:auto;font-size:.85rem;padding:.55rem}
.puces{display:flex;flex-wrap:wrap;justify-content:center;gap:.35rem;margin:.6rem 0;font-size:.75rem;font-weight:600}.puces span{padding:.2rem .55rem;border-radius:99px;background:#eef4fe}
.contact{display:flex;gap:.5rem;margin-top:.5rem}.contact a{padding:.35rem .8rem;border-radius:99px;font-size:.85rem;font-weight:700;background:#ffc226;color:#0b1f4d}.contact a.wa{background:#157347;color:#fff}
.accueil{container-type:inline-size}
.affiche{position:relative;overflow:hidden;margin:0 -1rem;padding:7cqw 0 6cqw;background:#fff;box-shadow:0 1cqw 4cqw #0b1f4d26}
.affiche>img{position:absolute;right:0;top:0;width:45%;height:100%;object-fit:cover;-webkit-mask-image:linear-gradient(90deg,transparent,#000 28%);mask-image:linear-gradient(90deg,transparent,#000 28%)}.affiche>div{position:relative;width:62%;text-align:center;padding-left:2cqw}
.affiche h1{margin:0;font-size:clamp(1.15rem,5.2cqw,1.8rem);line-height:1.18}.affiche h1 em{display:block;font-style:normal;color:#e8a200}.affiche p{margin:2.5cqw 4cqw;font:italic 700 clamp(.74rem,2.9cqw,1rem)/1.35 system-ui,sans-serif}
.gains{display:flex;background:#f4f6fc;border-radius:3cqw;padding:1.2cqw 0;margin-left:2cqw}.gains span{flex:1;display:flex;align-items:center;justify-content:center;gap:1cqw;font-size:clamp(.52rem,1.9cqw,.75rem);font-weight:700;text-align:left;line-height:1.2;border-left:1px solid #cdd4ea}.gains span:first-child{border:0}.gains svg{width:clamp(18px,6cqw,34px);flex:none;padding:3px;background:#e3e9f8;border-radius:50%}
.affiche .ou{margin-top:4cqw}.ou{display:flex;justify-content:center;align-items:center;gap:6cqw;width:80%;margin:3cqw auto 0;padding:2.2cqw;border-radius:99px;background:#ffc226;color:#0b1f4d;font-weight:800;font-size:clamp(1rem,3.6cqw,1.3rem);box-shadow:0 1cqw 3cqw #0b1f4d40}.ou b{background:#0b1f4d;color:#fff;border-radius:50%;width:1.6em;height:1.6em;line-height:1.4em}
.resto{margin:4cqw 0 -.4rem;text-align:center;font-weight:800;font-size:clamp(.9rem,3.4cqw,1.2rem)}.resto a{text-decoration:underline;text-decoration-color:#ffc226;text-decoration-thickness:2px;text-underline-offset:.35em}
.raccourcis{display:grid;grid-template-columns:repeat(4,1fr);gap:1.5cqw;margin-top:1.2rem;padding:2cqw;border-radius:5cqw;box-shadow:0 0 3cqw #0b1f4d24}.raccourcis>*{position:relative;display:flex;flex-direction:column;align-items:center;gap:2px;padding:2cqw 1px;border-radius:4cqw;background:#eef2fd;color:#0b1f4d;font-size:clamp(.58rem,2cqw,.8rem);font-weight:700;text-align:center}.raccourcis svg{width:clamp(18px,4cqw,24px)}.raccourcis select{position:absolute;inset:0;opacity:0;margin:0;padding:0}
.merci{margin:1.2rem -1rem 0;text-align:center;font:700 clamp(1.05rem,4.5cqw,1.5rem) 'Dancing Script',cursive}.merci div{display:flex;align-items:center;gap:.6rem;margin:0 18%}.merci div:before,.merci div:after{content:'';flex:1;border-top:2px solid #ffc226}.merci svg{width:2rem}.merci>svg{display:block;width:100%;height:3rem}
.cherche input{max-width:13rem;margin:0 auto .3rem;padding:.5rem .7rem;font-size:.85rem}
.plat{display:flex;gap:.7rem}.plat img{width:6rem;height:6rem;object-fit:cover;border-radius:10px;flex:none}.plat div{min-width:0;overflow-wrap:anywhere}
.duo{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.4rem}.duo select{padding:.55rem .25rem;font-size:.85rem;text-overflow:ellipsis}
.flottant{position:fixed;right:max(1rem,calc(50% - 15rem));bottom:5.2rem;z-index:9;padding:.55rem 1rem;border-radius:99px;background:#0b1f4d;color:#fff;font-weight:700;font-size:.85rem;box-shadow:0 4px 14px #0006}
.pied{margin-top:1.5rem;padding:.8rem;text-align:center;font-size:.75rem;background:#0b1f4d;color:#fff;border-top:4px solid #ffc226}.pied a{color:#ffc226}
.ligne{display:flex;flex-wrap:wrap;gap:.3rem;align-items:center;margin:.4rem 0}.ligne input:not([type=hidden]){flex:1;width:6rem;padding:.4rem}
.liste img{width:100%;height:7rem;object-fit:cover}.liste div{padding:0 .6rem}
.bas{position:fixed;bottom:0;left:0;right:0;max-width:32rem;margin:auto;display:flex;justify-content:space-around;background:#fff;border-top:1px solid #e3e6ee;padding:.4rem;font-size:.8rem;font-weight:600;text-align:center}.bas a{color:#0b1f4d;min-width:4rem}.bas .on{color:#0b3bbd;border-bottom:3px solid #0b3bbd}.bas i{display:block;font-style:normal;font-size:1.4rem}`;
const page = (req, res, body) => { const r = req.session.role;
  const lien = (url, ico, t) => html`<a href="${url}" class="${req.path === url ? 'on' : ''}"><i aria-hidden="true">${ico}</i>${t}</a>`;
  res.send(String(html`<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MenuCamer</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Dancing+Script:wght@700&display=swap"><link rel="manifest" href="/manifest.webmanifest"><meta name="theme-color" content="#0b1f4d"><link rel="apple-touch-icon" href="/images/icone-192.png"><style>${new H(CSS)}</style>
<header><img src="/images/logo.jpg" alt=""><div><b>Menu<span>Camer</span></b><small>Trouvez. Comparez. Régalez-vous !</small></div></header>
<main>${req.query.msg ? html`<p role="status"><strong>${req.query.msg}</strong></p>` : ''}${body}</main>
<footer class="pied">© 2026 · Version 1.1.0 · WhatsApp : <a href="https://wa.me/237699980773">+237 6 99 98 07 73</a></footer>
<nav class="bas">${lien('/', '🏠', 'Accueil')}${lien('/recherche', '🔍', 'Recherche')}${r === 'resto' ? html`${lien('/mes-offres', '📋', 'Mes offres')}${lien('/compte', '⚙️', 'Compte')}` : r === 'admin' ? lien('/admin', '🛠️', 'Gestion') : ''}${r ? lien('/deconnexion', '🚪', 'Quitter') : lien('/connexion', '👤', 'Restaurateur')}</nav><script>navigator.serviceWorker?.register('/sw.js')</script>`)); };

const lieux = async (sel, tous) => { const q = await all('SELECT * FROM quartier ORDER BY ville,nom'), v = q.find(x => String(x.id) === String(sel.quartier))?.ville || sel.ville || 'Yaoundé';
  return html`<label>Ville<select id="v" name="ville">${[...new Set(q.map(x => x.ville))].map(x => opt(x, x, v))}</select></label>
<label>Quartier<select id="qu" name="quartier">${tous ? html`<option value="">Tous les quartiers</option>` : ''}${q.map(x => html`<option value="${x.id}" data-v="${x.ville}" ${String(x.id) === String(sel.quartier) ? 'selected' : ''}>${x.nom}</option>`)}</select></label>
<script>(()=>{const v=document.getElementById('v'),s=document.getElementById('qu'),o=[...s.options];const f=()=>{const c=s.value;s.replaceChildren(...o.filter(x=>!x.dataset.v||x.dataset.v===v.value));s.value=c;if(s.selectedIndex<0)s.selectedIndex=0};v.onchange=f;f()})()</script>`; };

const app = express();
app.use(express.urlencoded({ extended: false, limit: '600kb' }), cookieSession({ name: 'mc', keys: [env.SESSION_SECRET], maxAge: 7 * 864e5, sameSite: 'lax' }));
app.use((req, res, next) => { req.session.csrf ||= crypto.randomBytes(16).toString('hex'); req.body ||= {};
  if (req.method === 'POST' && !req.path.startsWith('/clic/') && req.body.csrf !== req.session.csrf) return res.status(400).send('Formulaire expiré, rechargez la page.'); next(); });

// Fin de contrat : le compte et ses menus sont bloqués automatiquement
app.use(async (req, res, next) => { await run(`UPDATE restaurant SET statut='expire' WHERE statut='valide' AND fin!='' AND fin<${AUJ}`); next(); });
app.post('/clic/:rid/:type', async (req, res) => { if (['appel', 'whatsapp'].includes(req.params.type)) await compter(req.params.type, Number(req.params.rid)); res.sendStatus(204); });
app.get('/signaler/:id', async (req, res) => { const o = await one('SELECT * FROM offre WHERE id=?', req.params.id); if (!o) return res.sendStatus(404);
  page(req, res, html`<h1>Signaler un prix erroné</h1><p>${o.titre} : ${o.prix} FCFA</p><form method="post">${csrf(req)}<label>Prix constaté (FCFA)<input type="number" name="prix" min="0" required></label><label>Commentaire<input name="note" maxlength="200"></label><button>Envoyer</button></form>`); });
app.post('/signaler/:id', async (req, res) => { const id = Number(req.params.id);
  if (await one('SELECT 1 FROM offre WHERE id=?', id) && (await one('SELECT count(*) n FROM signalement WHERE offre_id=?', id)).n < 5)
    await run(`INSERT INTO signalement(offre_id,prix,note,jour) VALUES(?,?,?,${AUJ})`, id, Number(req.body.prix) || 0, String(req.body.note ?? '').slice(0, 200));
  res.redirect('/?msg=' + encodeURIComponent('Merci, le prix sera vérifié.')); });

app.get('/', async (req, res) => {
  const plats = await all("SELECT o.id, o.titre, o.prix, strftime(IIF(length(o.maj)>10,'%d.%m.%Y, %Hh%M','%d.%m.%Y'), o.maj, IIF(length(o.maj)>10,'+1 hours','+0 hours')) publie, r.id rid, r.nom resto, z.nom quartier, z.ville, u.tel, EXISTS(SELECT 1 FROM photo WHERE offre_id=o.id) aphoto FROM offre o JOIN restaurant r ON r.id=o.restaurant_id JOIN quartier z ON z.id=r.quartier_id JOIN utilisateur u ON u.id=r.user_id WHERE r.statut='valide' AND o.disponible=1 ORDER BY o.maj DESC, o.id DESC LIMIT 5");
  const quartiers = await all('SELECT * FROM quartier ORDER BY ville,nom'), menus = await all("SELECT DISTINCT o.titre FROM offre o JOIN restaurant r ON r.id=o.restaurant_id WHERE r.statut='valide' AND o.disponible=1 ORDER BY 1"), restos = await all("SELECT r.id, r.nom, z.nom quartier FROM restaurant r JOIN quartier z ON z.id=r.quartier_id WHERE r.statut='valide' AND EXISTS(SELECT 1 FROM offre o WHERE o.restaurant_id=r.id AND o.disponible=1) ORDER BY r.nom");
  page(req, res, html`<div class="accueil"><section class="affiche"><img src="/images/chef.jpg" alt=""><div><h1>Découvrez les <em>meilleurs menus</em> près de chez vous !</h1><form class="cherche" action="/recherche"><input name="menu" aria-label="Que voulez-vous manger ?" placeholder="Que voulez-vous manger ?" required><button>Trouver un plat</button></form></div></section></div>
<h2>Parcourir</h2><div class="duo"><select aria-label="Par quartier" onchange="if(this.value)location.href='/recherche?'+this.value"><option value="">📍 Quartier</option>${quartiers.map(q => html`<option value="ville=${encodeURIComponent(q.ville)}&quartier=${q.id}">${q.nom}, ${q.ville}</option>`)}</select><select aria-label="Par menu" onchange="if(this.value)location.href='/recherche?menu='+encodeURIComponent(this.value)"><option value="">🍴 Menu</option>${menus.map(x => opt(x.titre, x.titre))}</select><select aria-label="Par restaurant" onchange="if(this.value)location.href='/restaurant/'+this.value"><option value="">🏠 Resto</option>${restos.map(r => opt(r.id, `${r.nom}, ${r.quartier}`))}</select></div>
<h2>Plats récemment publiés</h2>${plats.length ? plats.map(o => html`<article class="plat">${o.aphoto ? html`<img src="/photo/${o.id}" alt="">` : ''}<div><strong>${o.titre} : ${o.prix} FCFA</strong><br><small><a href="/restaurant/${o.rid}">${o.resto}</a>, ${o.quartier}, ${o.ville}</small><small style="display:block;font-size:.7rem;color:#5c6684">${o.publie}</small>${contacts(o.tel, o.rid)}${signaler(o.id)}</div></article>`) : html`<p>Les premiers plats arrivent bientôt.</p>`}
<p style="text-align:center"><strong>Restaurateur ?</strong> <a href="/inscription">Créez votre compte</a></p><p class="merci">Bonne dégustation sur notre plateforme !</p>`); });
app.get('/photo/:id', async (req, res) => image(res, (await one("SELECT p.data FROM photo p JOIN offre o ON o.id=p.offre_id JOIN restaurant r ON r.id=o.restaurant_id WHERE o.id=? AND ((r.statut='valide' AND o.disponible=1) OR r.user_id=?)", req.params.id, req.session.uid ?? -1))?.data));

app.get('/recherche', async (req, res) => { const a = req.query; let found = null;
  if (a.ville !== undefined || a.menu) { const p = [a.ville ?? '', a.ville ?? ''];
    let sql = `SELECT o.*, strftime(IIF(length(o.maj)>10,'%d:%m:%Y %H:%M','%d:%m:%Y'), o.maj, IIF(length(o.maj)>10,'+1 hours','+0 hours')) majf, EXISTS(SELECT 1 FROM photo WHERE offre_id=o.id) aphoto, (SELECT group_concat(e.nom, ' ') FROM offre_element x JOIN element e ON e.id=x.element_id WHERE x.offre_id=o.id) noms, r.id rid, r.nom resto, z.nom quartier, z.ville, u.tel FROM offre o JOIN restaurant r ON r.id=o.restaurant_id JOIN quartier z ON z.id=r.quartier_id JOIN utilisateur u ON u.id=r.user_id
    WHERE r.statut='valide' AND o.disponible=1 AND (?='' OR z.ville=?)`;
    for (const [k, c] of [['quartier',' AND z.id=?'],['type',' AND o.type=?'],['max',' AND o.prix<=?']]) if (a[k]) { sql += c; p.push(k === 'type' ? a[k] : Number(a[k])); }
    found = (await all(sql + ' ORDER BY o.type, o.prix', ...p)).filter(o => norm(o.titre + ' ' + o.noms).includes(norm(a.menu))); await compter(found.length ? 'recherche' : 'vide'); }
  const menus = (await all("SELECT DISTINCT o.titre nom FROM offre o JOIN restaurant r ON r.id=o.restaurant_id WHERE r.statut='valide' AND o.disponible=1 ORDER BY 1")).map(x => x.nom);
  page(req, res, html`${found ? '' : html`<h1>Où manger ?</h1><form><label>Saisir un menu<input id="m" name="menu" list="menus" value="${a.menu}" placeholder="Ex. ndole"></label><datalist id="menus">${menus.map(m => html`<option value="${m}">`)}</datalist>
  <label>Ou le choisir dans la liste<select onchange="document.getElementById('m').value=this.value"><option value="">Tous les menus</option>${menus.map(m => opt(m, m, a.menu))}</select></label>
  ${await lieux(a, true)}<label>Type<select name="type">${opt('', 'Plats et formules', a.type)}${opt('plat', 'Plats', a.type)}${opt('formule', 'Formules', a.type)}</select></label>
  <label>Budget maximum (FCFA)<input type="number" name="max" value="${a.max}"></label><button>Rechercher</button></form>`}
  ${found ? html`<h2>${found.length} résultat(s)</h2><a class="flottant" href="/recherche">🔍 Nouvelle recherche</a>${found.length ? found.map(o => html`<article>${o.aphoto ? html`<img src="/photo/${o.id}" alt="" style="width:100%;border-radius:10px"><br>` : ''}<strong>${o.titre} : ${o.prix} FCFA</strong>${o.description ? html`<br>${o.description}` : ''}<br><small><a href="/restaurant/${o.rid}">${o.resto}</a>, ${o.quartier}, ${o.ville}</small>${contacts(o.tel, o.rid)}${signaler(o.id)}</article>`) : html`<p>Aucune offre. Essayez un autre quartier ou un budget plus élevé.</p>`}` : ''}`); });

app.get('/restaurant/:id', async (req, res) => { const r = await one("SELECT r.*, z.nom quartier, z.ville, u.tel FROM restaurant r JOIN quartier z ON z.id=r.quartier_id JOIN utilisateur u ON u.id=r.user_id WHERE r.id=? AND r.statut='valide'", req.params.id);
  if (!r) return res.sendStatus(404);
  const offres = await all('SELECT * FROM offre WHERE restaurant_id=? AND disponible=1', r.id); for (const o of offres) { o.compo = await composition(o.id); o.aphoto = await one('SELECT 1 FROM photo WHERE offre_id=?', o.id); }
  page(req, res, html`<h1>${r.nom}</h1><p>${r.quartier}, ${r.ville}<br>${r.repere}<br></p>${contacts(r.tel, r.id)}${offres.map(o => html`<article><strong>${o.titre} : ${o.prix} FCFA</strong><br>${signaler(o.id)}${o.type === 'formule' ? html`<br><small>${o.compo}</small>` : ''}${o.description ? html`<br>${o.description}` : ''}${o.aphoto ? html`<img src="/photo/${o.id}" alt="" style="display:block;width:100%;border-radius:10px">` : ''}</article>`)}`); });

const login = (req, res, u) => { req.session = { uid: u.id, role: u.role }; res.redirect(u.role === 'admin' ? '/admin' : '/mes-offres'); };
const retour = (res, url, msg) => res.redirect(url + '?msg=' + encodeURIComponent(msg));
app.get('/inscription', async (req, res) => page(req, res, html`<h1>Créer un compte</h1><form method="post">${csrf(req)}<label>Votre nom<input name="nom" required></label><label>Nom du restaurant<input name="resto" required></label><label>Téléphone<input name="tel" type="tel" required></label>${await lieux({}, false)}<label>Repère<input name="repere" placeholder="Face à la pharmacie"></label><label>Mot de passe (8 caractères minimum)<input name="mdp" type="password" minlength="8" required></label><button>Créer mon compte</button></form>`));
app.post('/inscription', async (req, res) => { const f = req.body;
  if (!f.nom || !f.resto || !f.tel || !(f.mdp?.length >= 8)) return retour(res, '/inscription', 'Remplissez tous les champs (mot de passe : 8 caractères minimum).');
  if (f.tel === env.ADMIN_TEL || await one('SELECT 1 FROM utilisateur WHERE tel=?', f.tel)) return retour(res, '/inscription', 'Ce numéro a déjà un compte.');
  const id = Number(await run("INSERT INTO utilisateur(nom,tel,mdp,role) VALUES(?,?,?,'resto')", f.nom, f.tel, hash(f.mdp)));
  await run('INSERT INTO restaurant(user_id,quartier_id,nom,repere) VALUES(?,?,?,?)', id, Number(f.quartier), f.resto, f.repere ?? '');
  login(req, res, { id, role: 'resto' }); });
app.get('/connexion', async (req, res) => page(req, res, html`<h1>Espace restaurateur</h1><form method="post">${csrf(req)}<label>Téléphone<input name="tel" type="tel" required></label><label>Mot de passe<input name="mdp" type="password" required></label><button>Se connecter</button></form><p><a href="https://wa.me/237699980773?text=${encodeURIComponent('Bonjour, j’ai oublié mon mot de passe MenuCamer.')}">Mot de passe oublié ?</a></p><p>Pas encore de compte ?</p><a class="cta" href="/inscription">Créer un compte restaurateur</a>`));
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
  if (role === 'resto') { req.resto = await one('SELECT * FROM restaurant WHERE user_id=?', req.session.uid); if (!req.resto || ['bloque', 'expire'].includes(req.resto.statut)) { req.session = null; return res.redirect('/connexion?msg=' + encodeURIComponent('Compte bloqué, supprimé ou contrat expiré. Contactez-nous sur WhatsApp.')); } } next(); };
app.get('/mes-offres', seul('resto'), async (req, res) => { const o = await all('SELECT * FROM offre WHERE restaurant_id=?', req.resto.id);
  page(req, res, html`<h1>${req.resto.nom}</h1>${req.resto.statut !== 'valide' ? html`<p>Votre restaurant sera visible après validation par l’administrateur.</p>` : ''}<p>Contrat : ${req.resto.fin ? 'jusqu’au ' + req.resto.fin.split('-').reverse().join('.') : 'sans limite'}<br>30 derniers jours : ${chiffres(await bilan(req.resto.id))}</p>${(await all('SELECT o.titre, s.prix, s.note FROM signalement s JOIN offre o ON o.id=s.offre_id WHERE o.restaurant_id=?', req.resto.id)).map(x => html`<p>⚠️ Prix signalé : ${x.titre} (constaté : ${x.prix} FCFA) ${x.note}</p>`)}<p><a class="cta" href="/offre">Ajouter une offre</a></p>
  ${o.length ? o.map(x => html`<article><strong>${x.titre}</strong> : ${x.prix} FCFA (${x.disponible ? 'visible' : 'masquée'}) <a href="/offre/${x.id}">Modifier</a><form method="post" action="/offre/${x.id}/masquer">${csrf(req)}<button>${x.disponible ? 'Masquer' : 'Afficher'}</button></form></article>`) : html`<p>Ajoutez votre premier plat.</p>`}`); });

const mienne = async req => req.params.id ? await one('SELECT * FROM offre WHERE id=? AND restaurant_id=?', req.params.id, req.resto.id) : {};
app.get('/offre{/:id}', seul('resto'), async (req, res) => { const o = await mienne(req); if (!o) return res.sendStatus(404);
  const l = new Map((await all('SELECT * FROM offre_element WHERE offre_id=?', o.id ?? 0)).map(x => [x.element_id, x.groupe]));
  const els = await all("SELECT * FROM element WHERE statut!='rejete' ORDER BY nom");
  page(req, res, html`<h1>${o.id ? 'Modifier' : 'Ajouter'} une offre</h1><form method="post">${csrf(req)}<label>Type<select name="type">${opt('plat', 'Plat', o.type)}${opt('formule', 'Formule', o.type)}</select></label><label>Nom (formule seulement)<input name="titre" value="${o.type === 'formule' ? o.titre : ''}"></label>
  <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:.4rem;font-size:.85rem">${COLONNES.map(([c, t]) => html`<fieldset style="padding:.3rem;min-width:0"><legend>${t}</legend>${els.filter(e => e.categorie === c).map(e => html`<div><input type="checkbox" name="el" value="${e.id}" aria-label="${e.nom}" ${l.has(e.id) ? 'checked' : ''}> ${e.nom}${c !== 'sauce' ? html`<br><small><input type="checkbox" name="choix" value="${e.id}" ${l.get(e.id) ? 'checked' : ''}> au choix</small>` : ''}</div>`)}</fieldset>`)}</div>
  <label>Proposer un élément absent<input name="nouveau"></label><label>Dans la colonne<select name="colonne">${COLONNES.map(([c, t]) => opt(c, t))}</select></label><label>Description<textarea name="description">${o.description}</textarea></label><label>Prix (FCFA)<input name="prix" type="number" min="0" required value="${o.prix}"></label><label>Jours et réservation<input name="jours" value="${o.jours}"></label>${champPhoto()}<button>Enregistrer</button></form>
  ${o.id ? html`<details><summary>Supprimer cette offre</summary>${action(req, `/offre/${o.id}/supprimer`, {}, 'Confirmer la suppression')}</details>` : ''}`); });
app.post('/offre/:id/supprimer', seul('resto'), async (req, res) => { if (!await mienne(req)) return res.sendStatus(404);
  for (const t of ['offre_element', 'photo', 'signalement']) await run(`DELETE FROM ${t} WHERE offre_id=?`, req.params.id);
  await run('DELETE FROM offre WHERE id=?', req.params.id); res.redirect('/mes-offres'); });
app.post('/offre/:id/masquer', seul('resto'), async (req, res) => { await run('UPDATE offre SET disponible=1-disponible WHERE id=? AND restaurant_id=?', req.params.id, req.resto.id); res.redirect('/mes-offres'); });
app.post('/offre{/:id}', seul('resto'), async (req, res) => { const o = await mienne(req), f = req.body; if (!o) return res.sendStatus(404);
  const ids = [f.el ?? []].flat().map(Number), n = f.nouveau?.trim();
  if (n) ids.push((await all('SELECT id,nom FROM element')).find(e => norm(e.nom) === norm(n))?.id ?? await run("INSERT INTO element(nom,categorie,statut) VALUES(?,?,'attente')", n, COLONNES.some(c => c[0] === f.colonne) ? f.colonne : 'sauce'));
  const els = (await Promise.all([...new Set(ids)].map(i => one('SELECT * FROM element WHERE id=?', i)))).filter(Boolean);
  const choix = new Set([f.choix ?? []].flat().map(Number));
  const titre = f.type === 'formule' ? f.titre?.trim() : titrePlat(els.map(e => ({ ...e, groupe: e.categorie !== 'sauce' && choix.has(e.id) })));
  if (!els.length || (f.type !== 'formule' && !els.some(e => e.categorie === 'sauce')) || !titre || !/^\d+$/.test(f.prix)) return retour(res, req.path, 'Choisissez une sauce ou un plat, un prix et, pour une formule, un nom.');
  const v = [f.type === 'formule' ? 'formule' : 'plat', titre, f.description ?? '', Number(f.prix), f.jours ?? ''];
  let id = o.id;
  if (id) await run('UPDATE offre SET type=?,titre=?,description=?,prix=?,jours=?,maj=CURRENT_TIMESTAMP WHERE id=?', ...v, id);
  else id = Number(await run('INSERT INTO offre(type,titre,description,prix,jours,restaurant_id,maj) VALUES(?,?,?,?,?,?,CURRENT_TIMESTAMP)', ...v, req.resto.id));
  await run('DELETE FROM offre_element WHERE offre_id=?', id);
  for (const e of els) await run('INSERT INTO offre_element VALUES(?,?,?)', id, e.id, choix.has(e.id) ? 1 : null);
  if (/^data:image\/jpeg;base64,/.test(f.photo)) await run('INSERT OR REPLACE INTO photo(offre_id,data) VALUES(?,?)', id, f.photo);
  res.redirect('/mes-offres'); });

app.get('/compte', seul('resto'), async (req, res) => { const r = req.resto, u = await one('SELECT * FROM utilisateur WHERE id=?', req.session.uid);
  page(req, res, html`<h1>Mon compte</h1><form method="post">${csrf(req)}<label>Votre nom<input name="nom" value="${u.nom}" required></label><label>Nom du restaurant<input name="resto" value="${r.nom}" required></label><label>Téléphone<input name="tel" value="${u.tel}" required></label>${await lieux({ quartier: r.quartier_id }, false)}<label>Repère<input name="repere" value="${r.repere}"></label><label>Nouveau mot de passe (facultatif)<input name="mdp" type="password" minlength="8"></label><button>Enregistrer</button></form>
  <details><summary>Supprimer mon compte et mes offres</summary>${action(req, '/compte/supprimer', {}, 'Confirmer la suppression définitive')}</details>`); });
app.post('/compte', seul('resto'), async (req, res) => { const f = req.body, uid = req.session.uid;
  if (!f.nom || !f.resto || !f.tel || (f.mdp && f.mdp.length < 8)) return retour(res, '/compte', 'Vérifiez les champs.');
  if (f.tel === env.ADMIN_TEL || await one('SELECT 1 FROM utilisateur WHERE tel=? AND id!=?', f.tel, uid)) return retour(res, '/compte', 'Ce numéro est déjà utilisé.');
  await run('UPDATE utilisateur SET nom=?, tel=? WHERE id=?', f.nom, f.tel, uid);
  if (f.mdp) await run('UPDATE utilisateur SET mdp=? WHERE id=?', hash(f.mdp), uid);
  await run('UPDATE restaurant SET nom=?, quartier_id=?, repere=? WHERE user_id=?', f.resto, Number(f.quartier), f.repere ?? '', uid);
  retour(res, '/compte', 'Compte mis à jour.'); });
app.post('/compte/supprimer', seul('resto'), async (req, res) => { await supprimer(req.session.uid); req.session = null; res.redirect('/'); });

app.get('/admin', seul('admin'), async (req, res) => {
  const restos = await all("SELECT r.*, u.nom gerant, u.tel, z.nom quartier, z.ville FROM restaurant r JOIN utilisateur u ON u.id=r.user_id JOIN quartier z ON z.id=r.quartier_id ORDER BY r.statut='attente' DESC, r.nom");
  const els = await all('SELECT * FROM element ORDER BY nom'), b = (a, id, statut, t) => action(req, '/admin', { action: a, id, statut }, t);
  page(req, res, html`<h1>Administration</h1><h2>Restaurants (${restos.length})</h2>${await Promise.all(restos.map(async r => html`<article><strong>${r.nom}</strong> : ${r.statut}<br>${r.gerant}, ${r.tel}<br>${r.quartier}, ${r.ville}. ${r.repere}
  ${r.statut !== 'valide' ? b('restaurant', r.id, 'valide', r.statut === 'bloque' ? 'Débloquer' : 'Valider') : ''}${r.statut !== 'bloque' ? b('restaurant', r.id, 'bloque', 'Bloquer') : ''}<br>Fin de contrat : ${r.fin ? r.fin.split('-').reverse().join('.') : 'sans limite'}. ${chiffres(await bilan(r.id))}
  <form method="post" class="ligne">${csrf(req)}<input type="hidden" name="action" value="contrat"><input type="hidden" name="id" value="${r.id}"><select name="mois" aria-label="Durée" style="width:auto">${[1, 3, 6, 12].map(m => opt(m, m + ' mois'))}${opt(0, 'Sans limite')}</select><button>${r.statut === 'attente' ? 'Valider avec ce contrat' : 'Renouveler'}</button></form>
  ${b('motdepasse', r.user_id, '', 'Nouveau mot de passe')}<details><summary>Supprimer</summary>${b('supprimer', r.user_id, '', 'Confirmer la suppression définitive')}</details></article>`))}
  <h2>Statistiques (30 jours)</h2>${(l => { const v = t => l.find(x => x.type === t)?.n || 0; return html`<p>Recherches : ${v('recherche') + v('vide')}, dont ${v('vide')} sans résultat. ${chiffres(l)}</p>`; })(await bilan())}
  <h2>Prix signalés</h2>${(await all('SELECT s.*, o.titre, o.prix actuel, r.nom FROM signalement s JOIN offre o ON o.id=s.offre_id JOIN restaurant r ON r.id=o.restaurant_id ORDER BY s.id DESC')).map(x => html`<article><strong>${x.nom}</strong> : ${x.titre}<br>Affiché ${x.actuel} FCFA, constaté ${x.prix} FCFA. ${x.note}${b('signalement', x.id, '', 'Traité')}</article>`)}
  <h2>Liste des menus</h2><form method="post">${csrf(req)}<input type="hidden" name="action" value="ajout"><label>Colonne<select name="colonne">${COLONNES.map(([c, t]) => opt(c, t))}</select></label><label>Nom<input name="nom" required></label><button>Ajouter</button></form>
  ${COLONNES.map(([c, t]) => html`<h3>${t}</h3>${els.filter(e => e.categorie === c && e.statut === 'valide').map(e => html`<form method="post" class="ligne">${csrf(req)}<input type="hidden" name="id" value="${e.id}"><input type="hidden" name="action" value="element-ligne"><input name="nom" aria-label="Nom" value="${e.nom}" required><button name="op" value="maj">Modifier</button><button name="op" value="suppr" onclick="return confirm('Supprimer définitivement ?')">Supprimer</button></form>`)}`)}
  ${els.filter(e => e.statut === 'attente').map(e => html`<article>Proposé : <strong>${e.nom}</strong> (${e.categorie})${b('element', e.id, 'valide', 'Valider')}${b('element', e.id, 'rejete', 'Rejeter')}</article>`)}
  <h2>Ajouter un quartier</h2><form method="post">${csrf(req)}<input type="hidden" name="action" value="quartier"><label>Ville<input name="ville" required></label><label>Quartier<input name="nom" required></label><button>Ajouter</button></form>
  <h3>Liste des quartiers</h3>${(await all('SELECT * FROM quartier ORDER BY ville,nom')).map(q => html`<form method="post" class="ligne">${csrf(req)}<input type="hidden" name="id" value="${q.id}"><input type="hidden" name="action" value="quartier-ligne"><input name="ville" aria-label="Ville" value="${q.ville}" required><input name="nom" aria-label="Quartier" value="${q.nom}" required><button name="op" value="maj">Modifier</button><button name="op" value="suppr" onclick="return confirm('Supprimer définitivement ?')">Supprimer</button></form>`)}`); });
app.post('/admin', seul('admin'), async (req, res) => { const f = req.body;
  const dire = m => retour(res, '/admin', m), id = Number(f.id);
  if (f.action === 'contrat') { const m = Number(f.mois);
    // Le renouvellement prolonge la date en cours, ou part d’aujourd’hui si elle est dépassée
    await run(`UPDATE restaurant SET fin=IIF(?=0,'',date(max(coalesce(nullif(fin,''),${AUJ}),${AUJ}),'+'||?||' months')), statut=IIF(statut='bloque','bloque','valide') WHERE id=?`, m, m, id); return dire('Contrat enregistré.'); }
  if (f.action === 'motdepasse') { const u = await one('SELECT * FROM utilisateur WHERE id=?', id); if (!u) return dire('Compte introuvable.');
    const mdp = crypto.randomBytes(6).toString('base64url');
    await run('UPDATE utilisateur SET mdp=? WHERE id=?', hash(mdp), id); await run('DELETE FROM tentative WHERE tel=?', u.tel);
    return page(req, res, html`<h1>Mot de passe temporaire</h1><p>${u.nom}, ${u.tel}</p><p style="font-size:1.6rem"><code>${mdp}</code></p><p>Il ne sera plus affiché. Envoyez-le uniquement au numéro du compte.</p><p><a href="/admin">Retour</a></p>`); }
  if (f.action === 'signalement') { await run('DELETE FROM signalement WHERE id=?', id); return dire('Signalement traité.'); }
  if (f.action === 'quartier-ligne') {
    if (f.op === 'suppr') { if (await one('SELECT 1 FROM restaurant WHERE quartier_id=?', id)) return dire('Quartier utilisé par un restaurant : suppression impossible.'); await run('DELETE FROM quartier WHERE id=?', id); }
    else { if (await one('SELECT 1 FROM quartier WHERE ville=? AND nom=? AND id!=?', f.ville.trim(), f.nom.trim(), id)) return dire('Ce quartier existe déjà.'); await run('UPDATE quartier SET ville=?, nom=? WHERE id=?', f.ville.trim(), f.nom.trim(), id); }
    return dire('Liste des quartiers mise à jour.'); }
  if (f.action === 'element-ligne') {
    if (f.op === 'suppr') { if (await one('SELECT 1 FROM offre_element WHERE element_id=?', id)) return dire('Élément utilisé dans une offre : suppression impossible.'); await run('DELETE FROM element WHERE id=?', id); }
    else { if (await one('SELECT 1 FROM element WHERE nom=? AND id!=?', f.nom.trim(), id)) return dire('Ce nom existe déjà.'); await run('UPDATE element SET nom=? WHERE id=?', f.nom.trim(), id);
      for (const o of await all("SELECT o.id FROM offre o JOIN offre_element x ON x.offre_id=o.id WHERE x.element_id=? AND o.type='plat'", id)) await run('UPDATE offre SET titre=? WHERE id=?', titrePlat(await elementsDe(o.id)), o.id); }
    return dire('Liste des menus mise à jour.'); }
  if (f.action === 'quartier') await run('INSERT OR IGNORE INTO quartier(ville,nom) VALUES(?,?)', f.ville.trim(), f.nom.trim());
  else if (f.action === 'ajout' && COLONNES.some(c => c[0] === f.colonne)) await run('INSERT OR IGNORE INTO element(nom,categorie) VALUES(?,?)', f.nom.trim(), f.colonne);
  else if (f.action === 'supprimer') await supprimer(Number(f.id));
  else if (['restaurant','element'].includes(f.action) && ['valide','rejete','bloque'].includes(f.statut)) await run(`UPDATE ${f.action} SET statut=? WHERE id=?`, f.statut, Number(f.id));
  res.redirect('/admin'); });

app.listen(3000);
export default httpServerHandler({ port: 3000 });
