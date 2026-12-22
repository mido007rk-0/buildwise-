/** Module BuildWise extrait de app.js sans changement de logique. */

/* ---------------------------------------------------------------------- */
/*  Affichage                                                              */
/* ---------------------------------------------------------------------- */

/** Écran d'ouverture, le temps que PHP réponde. */
function bootScreen() {
  return `<div class="boot">
    <div class="boot-mark">B<span>W</span></div>
    <h1>BuildWise</h1>
    <p>Lecture de la base MySQL…</p>
    <small>Si ce message reste à l'écran, le backend PHP ne répond pas : ouvre <b>backend/check.php</b> ou lis le README.md.</small>
  </div>`;
}

function statusLabel() {
  if (DB.status === 'chargement') return 'CHARGEMENT / MYSQL';
  if (DB.status === 'hors-ligne') return 'BASE HORS LIGNE';

  const prices = Object.keys(DB.prices).length;
  return prices ? `MYSQL / ${prices} PRIX SOURCÉS` : 'MYSQL / AUCUN PRIX SAISI';
}

/**
 * Le squelette de la page (menu, barre du haut, pied) — mêmes classes et même
 * ordre que la version d'origine. Seuls deux textes changent : la pastille du
 * haut, qui disait « DEMO DATA / OFFLINE », et l'astuce du menu latéral, qui
 * parlait d'un site 100 % local.
 */
/**
 * Nettoie le HTML produit par les vues avant insertion dans le DOM.
 * Les balises actives et attributs non autorisés sont retirés.
 */
function sanitizeAppMarkup(markup) {
const parsed = new DOMParser().parseFromString(markup, 'text/html');
const fragment = document.createDocumentFragment();
const allowedTags = new Set([
  'A', 'ASIDE', 'B', 'BR', 'BUTTON', 'DIV', 'EM', 'FOOTER', 'H1', 'H2',
  'H3', 'INPUT', 'LABEL', 'LI', 'MAIN', 'NAV', 'OL', 'OPTION', 'P',
  'SECTION', 'SELECT', 'SMALL', 'SPAN', 'STRONG', 'UL',
]);
const blockedTags = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'TEMPLATE']);
const allowedAttributes = new Set([
  'class', 'id', 'role', 'title', 'href', 'target', 'rel', 'type', 'value',
  'placeholder', 'min', 'max', 'step', 'name', 'for', 'selected', 'disabled',
  'colspan', 'rowspan', 'scope', 'aria-label', 'aria-live',
]);

function cleanNode(node) {
  if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.nodeValue || '');
  if (node.nodeType !== Node.ELEMENT_NODE) return null;

  const tag = node.tagName;
  if (blockedTags.has(tag)) return null;

  const children = document.createDocumentFragment();
  for (const child of node.childNodes) {
    const cleaned = cleanNode(child);
    if (cleaned) children.append(cleaned);
  }

  if (!allowedTags.has(tag)) return children;

  const clean = document.createElement(tag.toLowerCase());
  for (const attribute of node.attributes) {
    const name = attribute.name.toLowerCase();
    const value = attribute.value;
    if (name.startsWith('data-') || allowedAttributes.has(name)) {
      if (name === 'href') {
        const url = value.trim();
        if (!/^(https?:|mailto:|\/|#|\.\/|\.\.\/)/i.test(url)) continue;
      }
      if (name === 'target' && value !== '_blank' && value !== '_self') continue;
      clean.setAttribute(name, value);
    } else if (name === 'style' && /^width:\s*(?:100|[0-9]{1,2})(?:\.[0-9]+)?%\s*;?$/i.test(value.trim())) {
      clean.setAttribute('style', value.trim());
    }
  }
  clean.append(children);
  return clean;
}

for (const child of parsed.body.childNodes) {
  const cleaned = cleanNode(child);
  if (cleaned) fragment.append(cleaned);
}

  return fragment;
}

function render() {
  const r = state.route;
  const views = {
    home, builder, compare, upgrade, fps, bottleneck, doctor, goal,
    compat: compatibility, resolution, settings,
  };

  const markup = `
<div class="shell">
  <aside class="sidebar">
    <button class="logo" data-route="home"><span class="logo-mark">B<span>W</span></span><span>Build<span>Wise</span><small>2.0</small></span></button>
    <div class="nav-head">WORKSPACE</div>
    <nav aria-label="Navigation principale">${routes.map(([id, name]) => `<button data-route="${id}" class="nav-item ${r === id ? 'active' : ''}"><span class="nav-icon">${icons[id]}</span><span>${name}</span>${r === id ? '<span class="active-dot"></span>' : ''}</button>`).join('')}</nav>
    <div class="sidebar-bottom">
      <div class="tip"><span class="tip-icon">✦</span><b>PHP + MySQL</b><p>Composants, prix, mesures et configurations viennent de la base <b>buildwise</b>. Le mot de passe reste dans backend/config.php, jamais dans le JavaScript.</p></div>
      <div class="sidebar-foot"><span class="pulse"></span> BUILDWISE 2.0 <span>•</span> BASE MYSQL</div>
    </div>
  </aside>
  <main class="main">
    <div class="topbar">
      <div class="breadcrumb">BUILDWISE <span>/</span> ${safe(routes.find((x) => x[0] === r)?.[1] || 'Accueil')}</div>
      <div class="topbar-right">
        <span class="top-status"><span class="pulse"></span> ${safe(statusLabel())}</span>
        <button class="top-action" data-action="export" title="Exporter tes données">↓ EXPORT</button>
      </div>
    </div>
    <div class="content">${booted ? (views[r] || home)() : bootScreen()}</div>
    <footer><span>© 2026 BuildWise · Built to make better decisions.</span><span>Données indicatives · Prix et FPS seulement s'ils sont sourcés en base</span></footer>
  </main>
</div>
<div id="toast" class="toast" role="status" aria-live="polite"></div>`;

  document.getElementById('app').replaceChildren(sanitizeAppMarkup(markup));
}
function navigate(route) {
  state.route = route;
  persist();
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

let toastTimer;
function notify(text) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}
