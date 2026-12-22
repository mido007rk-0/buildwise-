/**
 * views.js — Les 11 écrans de BuildWise.
 *
 * Chaque fonction retourne une chaîne de HTML, exactement comme dans la
 * version d'origine. Les classes et le squelette ne changent pas : c'est le
 * CSS de la version 2.0 qui dessine tout. Seules les valeurs affichées
 * viennent maintenant de MySQL, via DB et catalog.
 *
 * Règle reprise du projet d'origine, appliquée partout :
 *   un prix ou un FPS absent de la base reste affiché comme absent.
 */

/** Échappe le HTML : un nom de composant saisi en base ne peut pas casser la page. */
const safe = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * « 1 mesure » / « 3 mesures » : évite les « mesure(s) » difficiles à lire.
 * `one` et `many` portent le mot entier, accords compris.
 */
const plural = (n, one, many) => `${n} ${Number(n) === 1 ? one : many}`;

/**
 * Fabrique les <option> d'un menu déroulant.
 *
 * La valeur d'une option est, dans cet ordre :
 *   x.value → la référence du catalogue MySQL (le slug, 'r5-7600'),
 *   x.id    → un id simple ('60' pour 60 FPS, 'gaming' pour un usage),
 *   x       → une chaîne nue ('1080p').
 * C'est le slug qui est utilisé pour les composants, comme dans la version
 * d'origine : les configurations déjà enregistrées dans le navigateur
 * continuent de se retrouver dans les menus déroulants.
 */
const optionValue = (x) => x?.value ?? x?.id ?? x;

function options(list, selected) {
  return list.map((x) => `<option value="${safe(optionValue(x))}" ${String(selected) === String(optionValue(x)) ? 'selected' : ''}>${safe(x.name ?? x)}</option>`).join('');
}

const chooser = (items, value, field, attrs = '') => `<select data-field="${field}" ${attrs}>${options(items, value)}</select>`;
const input = (value, field, type = 'text', placeholder = '', attrs = '') => `<input type="${type}" value="${safe(value)}" placeholder="${safe(placeholder)}" data-field="${field}" ${attrs}/>`;

function panel(title, body, cls = '') {
  return `<section class="panel ${cls}"><div class="panel-title">${title}</div>${body}</section>`;
}

const buttonRoute = (r, label, cls = 'button primary') => `<button class="${cls}" data-route="${r}">${label} <span aria-hidden="true">↗</span></button>`;
const mini = (label, value, detail = '') => `<div class="metric"><span>${label}</span><strong>${value}</strong><small>${detail}</small></div>`;

/**
 * Pastille d'état de la base, en haut de chaque page.
 * Elle remplace l'ancienne mention « Mode local · pas de prix live », qui
 * n'était plus vraie dès lors que le site est branché sur MySQL.
 */
function databaseChip() {
  if (DB.status === 'chargement') {
    return `<div class="data-label db-loading"><span class="pulse"></span> Chargement depuis MySQL…</div>`;
  }

  if (DB.status === 'hors-ligne') {
    return `<div class="data-label db-offline"><span class="pulse"></span> Base MySQL hors ligne</div>`;
  }

  const priceCount = Object.keys(DB.prices).length;
  const text = priceCount > 0
    ? `Base MySQL · ${priceCount} prix sourcé${priceCount > 1 ? 's' : ''}`
    : `Base MySQL · ${DB.totals.components || 0} composants, aucun prix saisi`;

  return `<div class="data-label"><span class="pulse"></span> ${safe(text)}</div>`;
}

function appHeader(title, kicker, desc) {
  return `<div class="page-head"><div><div class="eyebrow">${kicker}</div><h1>${title}</h1><p>${desc}</p></div>${databaseChip()}</div>`;
}

/**
 * Bandeau de panne de base, affiché sur toutes les pages quand PHP ou MySQL
 * ne répond pas. Message clair, aucune donnée inventée pour masquer l'absence.
 */
function offlineBanner() {
  if (DB.status !== 'hors-ligne') return '';

  const message = String(DB.error?.message || 'erreur inconnue').replace(/\.+$/, '');
  const hint = String(DB.error?.hint || '').replace(/\.+$/, '');

  return `<div class="alert bad">
    <b>Base de données injoignable :</b> ${safe(message)}.
    ${hint ? `<span class="src">${safe(hint)}.</span>` : ''}
    <div class="db-links"><a href="backend/check.php">Ouvrir le diagnostic backend/check.php</a><button class="text-link" data-action="retry-db">Réessayer</button></div>
  </div>`;
}

/* --------------------------------------------------------------------- */
/*  Règles techniques — inchangées par rapport à la version d'origine.    */
/* --------------------------------------------------------------------- */

/**
 * Les 6 contrôles du Compatibility Checker.
 * Ils lisent `socket` et `ramType`, qui arrivent maintenant de la colonne
 * JSON `specifications` de MySQL, mise à plat par catalog.js.
 */
function checkBuild(build) {
  const cpu = part('cpu', build.parts.cpu);
  const board = part('board', build.parts.board);
  const ram = part('ram', build.parts.ram);
  const tests = [];

  if (cpu && board) tests.push({ title: 'Socket CPU / carte mère', state: cpu.socket === board.socket ? 'ok' : 'bad', detail: `CPU ${safe(cpu.socket)} · carte mère ${safe(board.socket)}. Validation indicative du socket ; BIOS à vérifier.` });
  else tests.push({ title: 'Socket CPU / carte mère', state: 'unknown', detail: 'CPU et carte mère à sélectionner.' });

  if (ram && board) tests.push({ title: 'Génération RAM / carte mère', state: ram.ramType === board.ramType ? 'ok' : 'bad', detail: `RAM ${safe(ram.ramType)} · carte mère ${safe(board.ramType)}. Fréquence, capacité max et QVL non vérifiées.` });
  else tests.push({ title: 'Génération RAM / carte mère', state: 'unknown', detail: 'RAM et carte mère à sélectionner.' });

  tests.push({ title: 'Carte graphique / boîtier', state: 'unknown', detail: 'Longueur exacte du GPU et dégagement intérieur du boîtier non renseignés.' });
  tests.push({ title: 'Alimentation / composants', state: 'unknown', detail: 'Puissance système, qualité du bloc et connecteurs non vérifiés. La puissance nominale seule ne suffit pas.' });
  tests.push({ title: 'Refroidissement / CPU', state: 'unknown', detail: 'Montage sur socket, hauteur ou radiateur et capacité thermique à confirmer chez le fabricant.' });
  tests.push({ title: 'Connectiques et dimensions', state: 'unknown', detail: 'Ports, format de carte, emplacements M.2 et câblage à contrôler sur les fiches fabricant.' });

  return tests;
}

/** Total des prix affichés dans le formulaire (base + saisies manuelles). */
function total(build) {
  const nums = order.map((k) => Number(build.prices?.[k]));
  const count = order.filter((k) => build.prices?.[k] !== '' && build.prices?.[k] != null && Number.isFinite(Number(build.prices[k])) && Number(build.prices[k]) >= 0).length;

  return {
    value: nums.reduce((a, n) => a + (Number.isFinite(n) && n >= 0 ? n : 0), 0),
    count,
    complete: count === order.length,
  };
}

/** Combien des prix du formulaire viennent réellement de la base. */
function priceOrigins(build) {
  let fromDatabase = 0;
  let manual = 0;

  order.forEach((key) => {
    const value = build.prices?.[key];
    if (value === '' || value === null || value === undefined || !Number.isFinite(Number(value))) return;
    if (build.priceOrigin?.[key] === 'manuel') manual += 1;
    else fromDatabase += 1;
  });

  return { fromDatabase, manual, declared: fromDatabase + manual };
}

/** Une petite ligne de provenance : « 98 500 DZD · Boutique · vérifié le 10 nov. 2026 ». */
function priceSourceLine(price) {
  if (!price) return '';
  const parts = [`<b>${formatDzd(price.value)}</b>`];
  if (price.source) parts.push(safe(price.source));
  if (price.date) parts.push(`vérifié le ${formatDate(price.date)}`);
  if (price.sourceUrl) parts.push(`<a href="${safe(price.sourceUrl)}" target="_blank" rel="noopener noreferrer">voir la source</a>`);
  return `<span class="src">${parts.join(' · ')}</span>`;
}

/**
 * Une ligne du catalogue sans marque enregistrée désigne une famille
 * (« SSD NVMe 1 To », « Alimentation 650 W ») et non un produit vendu tel quel :
 * aucun prix vérifié ne peut lui être rattaché honnêtement.
 */
function needsExactModel(component) {
  return Boolean(component) && !component.brand;
}

/* --------------------------------------------------------------------- */

/* Les écrans sont chargés dans index.html après ce fichier. */
