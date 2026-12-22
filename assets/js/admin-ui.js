/**
 * admin-ui.js — Helpers de rendu et de formulaire de l'administration.
 * Chargé avant admin.js ; les références à ADMIN sont résolues à l'exécution.
 */

/** Échappe le HTML : une valeur saisie ne peut pas casser la page. */
// Le HTML des vues est analysé dans un document inerte, puis reconstruit
// avec une liste blanche stricte avant insertion dans la page.
function safeAdminFragment(markup) {
  const allowedTags = new Set([
    'A', 'B', 'BUTTON', 'CODE', 'DATALIST', 'DIV', 'FORM', 'H1',
    'INPUT', 'LABEL', 'OPTGROUP', 'OPTION', 'P', 'SECTION', 'SELECT',
    'SMALL', 'SPAN'
  ]);
  const allowedAttrs = new Set([
    'class', 'id', 'href', 'target', 'rel', 'title', 'type', 'name',
    'value', 'placeholder', 'list', 'max', 'maxlength', 'step',
    'autocomplete', 'for', 'label'
  ]);
  const parsed = new DOMParser().parseFromString(String(markup), 'text/html');
  const fragment = document.createDocumentFragment();

  function copy(node, parent) {
    if (node.nodeType === Node.TEXT_NODE) {
      parent.appendChild(document.createTextNode(node.nodeValue || ''));
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE || !allowedTags.has(node.tagName)) return;

    const tag = node.tagName;
    const clean = document.createElement(tag.toLowerCase());
    for (const attr of Array.from(node.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on') || name === 'style') continue;
      if (!allowedAttrs.has(name) && !name.startsWith('data-')) continue;
      if (name === 'href') {
        const value = attr.value.trim();
        const isRelative = /^(\/|\.\/|\.\.\/|#)/.test(value);
        let isHttp = false;
        try {
          const parsedUrl = new URL(value, document.baseURI);
          isHttp = parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:';
        } catch (_) {}
        if (!isRelative && !isHttp) continue;
      }
      clean.setAttribute(name, attr.value);
    }
    if (tag === 'A' && clean.getAttribute('target') === '_blank') {
      clean.setAttribute('rel', 'noopener noreferrer');
    }
    parent.appendChild(clean);
    for (const child of Array.from(node.childNodes)) copy(child, clean);
  }

  for (const child of Array.from(parsed.body.childNodes)) copy(child, fragment);
  return fragment;
}

const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const val = (field, fallback = '') => ADMIN.values[field] ?? fallback;

function panel(title, body) {
  return `<section class="panel"><div class="panel-title">${title}</div>${body}</section>`;
}

/** Un champ de formulaire. `field` sert aussi de clé dans ADMIN.values. */
function fieldText(field, label, { type = 'text', placeholder = '', required = false, attrs = '', hint = '' } = {}) {
  return `<label>${esc(label)}${required ? ' *' : ''}
    <input type="${type}" data-field="${field}" value="${esc(val(field))}" placeholder="${esc(placeholder)}" ${required ? 'required' : ''} ${attrs}/>
  </label>${hint ? `<span class="src">${esc(hint)}</span>` : ''}`;
}

/** Un menu déroulant. `items` = chaînes ou { id, name }. */
function fieldChoice(field, label, items, { required = false } = {}) {
  const html = items.map((item) => {
    const id = item?.id ?? item;
    const name = item?.name ?? item;
    const selected = String(val(field, id)) === String(id) ? 'selected' : '';
    return `<option value="${esc(id)}" ${selected}>${esc(name)}</option>`;
  }).join('');

  return `<label>${esc(label)}${required ? ' *' : ''}<select data-field="${field}" ${required ? 'required' : ''}>${html}</select></label>`;
}

/**
 * Les composants dans l'ordre exact des menus déroulants : famille par famille,
 * puis l'ordre de la base dans chaque famille. `only` restreint aux familles
 * demandées.
 *
 * Cette fonction sert aussi à deviner ce que le menu « Composant testé »
 * affiche avant la première saisie : un `<select>` obligatoire pré-sélectionne
 * seul son premier option, et le menu des pièces associées doit se régler sur
 * cette pièce réellement visible, pas sur une valeur encore vide.
 */
function componentsInSelectOrder(only = null) {
  return (only || order).flatMap((cat) => ADMIN.components.filter((c) => c.category === cat));
}

/**
 * Le sélecteur de composants : tous les composants de la base, rangés par
 * famille. La valeur envoyée à PHP est l'id numérique (ce que les endpoints
 * attendent pour `component_id`).
 *
 * `only` restreint la liste à une ou plusieurs familles (ex : ['gpu']), et
 * `disabled` fige le choix — c'est le cas quand on rectifie un prix déjà
 * enregistré : PHP refuse de changer le composant d'une ligne de prix, car
 * l'historique d'un composant ne doit pas se mélanger avec un autre.
 */
function componentSelect(field, label, { required = true, only = null, disabled = false, hint = '' } = {}) {
  if (ADMIN.components.length === 0) {
    return `<label>${esc(label)}<input value="Base inaccessible" disabled/></label>`;
  }

  const rows = componentsInSelectOrder(only);
  if (rows.length === 0) {
    return `<label>${esc(label)}<input value="Aucun composant de cette famille en base" disabled/></label>`;
  }

  const groups = order.filter((cat) => rows.some((c) => c.category === cat)).map((cat) => {
    const byFamily = rows.filter((c) => c.category === cat);
    return `<optgroup label="${esc(labels[cat])}">${byFamily.map((c) =>
      `<option value="${c.id}" ${String(val(field)) === String(c.id) ? 'selected' : ''}>${esc(c.name)}${c.brand ? ' · ' + esc(c.brand) : ''}</option>`).join('')}</optgroup>`;
  }).join('');

  const placeholder = required || disabled ? '' : `<option value="">— Aucun composant —</option>`;
  const lock = disabled ? 'disabled' : '';

  return `<label>${esc(label)}${required && !disabled ? ' *' : ''}<select data-field="${field}" ${required && !disabled ? 'required' : ''} ${lock}>${placeholder}${groups}</select></label>${hint ? `<span class="src">${esc(hint)}</span>` : ''}`;
}

/** Les champs techniques affichés pour une famille de composant. */
function specInputs(category) {
  return (specFields[category] ?? []).map((f) => {
    const field = 'spec.' + f.key;
    if (f.type === 'ram') return fieldChoice(field, f.label, ramTypes);
    if (f.type === 'number') {
      return fieldText(field, f.label, { type: 'number', attrs: `min="${f.min}" max="${f.max}" step="1"` });
    }
    return fieldText(field, f.label, { placeholder: f.placeholder, attrs: 'maxlength="40"' });
  }).join('');
}

/** Une ligne « en-tête » + lignes vides, ou le message d'absence. */
function table(cols, head, rows, emptyMessage) {
  if (rows.length === 0) {
    return `<div class="alert muted">${esc(emptyMessage)}</div>`;
  }

  return `<div class="data-table">
    <div class="data-head cols-${cols}">${head.map((h) => `<div>${esc(h)}</div>`).join('')}</div>
    ${rows.map((cells) => `<div class="data-row cols-${cols}">${cells.map((cell) => `<div>${cell}</div>`).join('')}</div>`).join('')}
  </div>`;
}

/** La cellule de droite d'un tableau, où l'on range les boutons d'une ligne. */
const actions = (...buttons) => `<span class="row-actions">${buttons.join('')}</span>`;

/**
 * Le bouton de suppression, avec sa phrase de confirmation.
 * Il est toujours placé dans une cellule `actions(…)`.
 */
function delButton(endpoint, id, confirmText) {
  return `<button class="row-del" type="button" data-del="${endpoint}:${id}"
    data-confirm="${esc(confirmText)}" ${ADMIN.busy ? 'disabled' : ''}>Supprimer</button>`;
}

const money = (n, currency) => `${Number(n).toLocaleString('fr-DZ')} ${currency || 'DZD'}`;

/** La date du jour au format AAAA-MM-JJ, celle qu'attend un champ `type="date"`. */
function todayIso() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
