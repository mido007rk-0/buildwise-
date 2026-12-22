/**
 * admin-tabs.js — Rendu des cinq onglets de l'administration.
 * Chargé avant admin.js ; les fonctions utilisent l'état partagé ADMIN.
 */

/* ---------------------------------------------------------------------- */
/* 5. Les cinq onglets                                                     */
/* ---------------------------------------------------------------------- */

function tabComponents() {
  const category = val('c.category', 'cpu');

  const form = panel('Ajouter un composant au catalogue', `
    <form data-form="component">
      <div class="form-grid">
        ${fieldText('c.name', 'Nom du composant', { required: true, placeholder: 'AMD Ryzen 5 8600G' })}
        ${fieldText('c.brand', 'Marque', { placeholder: 'AMD, Intel, ASUS…', attrs: 'maxlength="60"' })}
        ${fieldChoice('c.category', 'Famille', order.map((cat) => ({ id: cat, name: labels[cat] })), { required: true })}
        ${fieldText('c.slug', 'Référence technique (facultatif)', { placeholder: 'fabriqué depuis le nom si vide', attrs: 'maxlength="80"' })}
      </div>
      <div class="form-grid">${specInputs(category)}</div>
      <p class="spec-note">
        Seuls ces champs techniques sont acceptés pour la famille « ${esc(labels[category])} ».
        Ils alimentent le Compatibility Checker (socket, génération de mémoire).
        Le prix ne se saisit PAS ici : il entre par l'onglet Prix, avec sa source.
      </p>
      <div class="button-stack">
        <button class="button primary" type="submit" ${ADMIN.busy ? 'disabled' : ''}>Ajouter le composant</button>
      </div>
    </form>`);

  const rows = ADMIN.components.map((c) => [
    `<b>${esc(c.name)}</b><span class="src">${esc(c.slug)}${c.priceUpdatedAt ? ' · prix du ' + esc(c.priceUpdatedAt.slice(0, 10)) : ''}</span>`,
    esc(c.brand || '—'),
    esc(labels[c.category] ?? c.category),
    c.price === null ? '<span class="src">Aucun prix en base</span>' : esc(money(c.price, c.currency)),
    `<span class="src">${esc(describeSpecs(c.specifications))}</span>`,
  ]);

  const list = panel(
    `${counted(ADMIN.components.length, 'composant', 'composants')} en base`,
    table('component', ['Nom', 'Marque', 'Famille', 'Prix de la base', 'Caractéristiques'], rows,
      'Aucun composant dans la table `components`. Importe database/buildwise.sql, ou ajoute le premier composant avec le formulaire.',
    ),
  );

  return { left: form, right: list };
}

/** Résumé lisible des caractéristiques techniques d'un composant. */
function describeSpecs(specs) {
  const entries = Object.entries(specs || {});
  if (entries.length === 0) return 'Aucune caractéristique enregistrée.';
  return entries.map(([key, value]) => `${esc(key)} : ${esc(value)}`).join(' · ');
}

/** Vrai quand c'est le formulaire de l'onglet affiché qui rectifie une ligne. */
function isEditing(kind) {
  return ADMIN.editing !== null && ADMIN.editing.kind === kind;
}

/**
 * Le bandeau qui rappelle qu'on corrige une ligne existante au lieu d'en
 * ajouter une nouvelle : c'est la confusion la plus fréquente sur cette page.
 * `note` rappelle ce qui, dans cette ligne, ne doit pas bouger — ou au
 * contraire ce qui peut être corrigé.
 */
function editBanner(kind, title, note) {
  if (!isEditing(kind)) return '';

  return `<div class="alert muted">
    Tu es en train de <b>rectifier</b> ${esc(title)} (id ${ADMIN.editing.id}) : l'ancienne valeur sera remplacée,
    aucun nouveau relevé ne sera ajouté. ${esc(note)}
    <div class="button-stack">
      <button class="button" type="button" data-cancel-edit="${kind}" ${ADMIN.busy ? 'disabled' : ''}>Annuler la rectification</button>
    </div>
  </div>`;
}

function tabPrices() {
  const editing = isEditing('price');

  const form = panel(editing ? 'Rectifier un prix déjà enregistré' : 'Enregistrer un prix observé', `
    ${editBanner('price', 'cette saisie de prix', 'Le composant du relevé ne change pas : un prix appartient à son composant, sinon deux historiques se mélangent.')}
    <form data-form="price">
      <div class="form-grid">
        ${componentSelect('p.component_id', 'Composant', { disabled: editing })}
        ${fieldText('p.price', 'Prix', { type: 'number', required: true, attrs: 'min="0" step="0.01"', placeholder: '98500' })}
        ${fieldChoice('p.currency', 'Devise', currencies)}
        ${fieldText('p.verified_at', 'Date de vérification', { type: 'date', required: true, attrs: `max="${todayIso()}"`, hint: 'Le jour où tu as vu ce prix en boutique ou sur le site. Elle peut être antérieure à aujourd\'hui ; l\'avenir est refusé.' })}
        ${fieldText('p.source', 'Source du prix', { required: true, placeholder: 'Boutique, site, devis…', attrs: 'maxlength="180"' })}
      </div>
      <div class="form-grid">
        ${fieldText('p.source_url', 'Lien de la source (facultatif)', { type: 'url', placeholder: 'https://…', attrs: 'maxlength="300"', hint: 'Chaque prix de la base garde sa source : c\'est ce qui permet de vérifier un montant plus tard.' })}
      </div>
      <div class="button-stack">
        <button class="button primary" type="submit" ${ADMIN.busy ? 'disabled' : ''}>${editing ? 'Mettre à jour le prix' : 'Enregistrer le prix'}</button>
      </div>
    </form>`);

  const rows = ADMIN.lists.prices.map((p) => [
    `<b>${esc(p.component)}</b><span class="src">${esc(labels[p.category] ?? p.category)}</span>`,
    esc(money(p.price, p.currency)),
    `${esc(p.source || 'Sans source')}${p.sourceUrl ? ` · <a href="${esc(p.sourceUrl)}" target="_blank" rel="noopener">lien</a>` : ''}<span class="src">vérifié le ${esc(p.verifiedAt || '—')} · saisi le ${esc(p.updatedAt)}</span>`,
    actions(
      `<button class="row-edit" type="button" data-edit="price:${p.id}" ${ADMIN.busy ? 'disabled' : ''}>Modifier</button>`,
      `<button class="row-history" type="button" data-history="${p.componentId}">Historique</button>`,
      delButton('prices.php', p.id, `Supprimer ce prix de ${money(p.price, p.currency)} pour « ${p.component} » ?`),
    ),
  ]);

  // La liste montre un prix par composant (le dernier vérifié) ; `price_records`
  // compte tous les relevés, donc plusieurs boutiques pour une même pièce.
  const records = ADMIN.summary?.totals?.price_records ?? ADMIN.lists.prices.length;
  const list = panel(
    `${counted(ADMIN.lists.prices.length, 'prix de référence', 'prix de référence')}`
    + (records > ADMIN.lists.prices.length ? ` · ${counted(records, 'relevé au total', 'relevés au total')}` : ''),
    table('price', ['Composant', 'Montant', 'Source et date de vérification', 'Actions'], rows,
      'Aucun prix en base. Le site affiche donc « Prix non renseigné » et aucun montant inventé n\'apparaît. Saisis ici les prix que tu as réellement vérifiés.',
    ),
  );

  // Les lignes sans marque enregistrée désignent une famille, pas un produit
  // vendu tel quel : aucun prix vérifié ne peut leur être rattaché honnêtement.
  const awaiting = ADMIN.components.filter((c) => !c.brand);
  const awaitingPanel = awaiting.length === 0 ? '' : panel(
    counted(awaiting.length, 'ligne attend un modèle précis', 'lignes attendent un modèle précis'),
    `<p class="hint">Tant qu'une ligne n'a pas de marque et de modèle exacts, lui donner un prix serait inventer une donnée. Ajoute le modèle réel dans l'onglet « Composants », puis enregistre son prix ici.</p>`
    + table(2, ['Famille', 'Ligne du catalogue'],
      awaiting.map((c) => [esc(labels[c.category] ?? c.category), `<b>${esc(c.name)}</b>`]),
      'Toutes les lignes du catalogue ont un modèle précis.'),
  );

  return { left: form, right: `${list}${awaitingPanel}${historyPanel()}` };
}

/** L'historique complet d'un composant, affiché sous la liste des prix. */
function historyPanel() {
  if (ADMIN.historyFor === null) return '';

  const component = ADMIN.components.find((c) => c.id === ADMIN.historyFor);
  const rows = (ADMIN.history[ADMIN.historyFor] || []).map((p) => [
    `<b>${esc(money(p.price, p.currency))}</b>`,
    esc(p.source || 'Sans source'),
    esc(p.verifiedAt || p.updatedAt),
    actions(
      `<button class="row-edit" type="button" data-edit="price:${p.id}" ${ADMIN.busy ? 'disabled' : ''}>Modifier</button>`,
      delButton('prices.php', p.id, `Supprimer ce relevé de ${money(p.price, p.currency)} ?`),
    ),
  ]);

  return panel(`Historique des prix · ${component ? esc(component.name) : 'composant ' + ADMIN.historyFor}`,
    table('price', ['Montant', 'Source', 'Date de vérification', 'Actions'], rows,
      'Ce composant n\'a aucun prix enregistré.',
    ));
}

/**
 * La famille que doit avoir « l'autre pièce du test » pour une mesure de FPS.
 * Un processeur se mesure avec une carte graphique, et inversement : c'est la
 * règle que backend/benchmarks.php vérifie aussi, pour que personne ne puisse
 * l'éviter en passant directement par une requête.
 * Les autres familles (RAM, stockage…) n'ont rien à associer : null.
 */
function pairedFamilies(componentId) {
  const measured = ADMIN.components.find((c) => String(c.id) === String(componentId));
  if (!measured) return null;
  if (measured.category === 'cpu') return ['gpu'];
  if (measured.category === 'gpu') return ['cpu'];
  return null;
}

/**
 * La pièce réellement affichée dans le menu « Composant testé » : la valeur
 * saisie, sinon le premier composant que le menu pré-sélectionne tout seul.
 */
function measuredBenchmarkId() {
  return val('b.component_id') || String(componentsInSelectOrder()[0]?.id ?? '');
}

function tabBenchmarks() {
  const editing = isEditing('benchmark');
  const games = [...defaultGames, ...ADMIN.games.filter((name) => !defaultGames.includes(name))];
  const list = games.map((name) => `<option value="${esc(name)}">`).join('');

  const allowed = pairedFamilies(measuredBenchmarkId());
  const needsPair = allowed !== null;

  const form = panel(editing ? 'Rectifier une mesure de FPS' : 'Enregistrer une mesure de FPS', `
    ${editBanner('benchmark', 'cette mesure de FPS', 'Les deux pièces du test restent modifiables : si le processeur et la carte graphique avaient été inversés, corrige-les ici.')}
    <form data-form="benchmark">
      <div class="form-grid">
        ${componentSelect('b.component_id', 'Composant testé')}
        ${componentSelect('b.paired_component_id', 'Autre pièce du test', {
          required: needsPair,
          only: allowed,
          hint: needsPair
            ? 'Les FPS dépendent des deux pièces à la fois : le chiffre ci-dessous ne veut rien dire sans le processeur ou la carte graphique qui a servi au test.'
            : 'Facultatif pour cette famille de composant.',
        })}
        <label>Jeu *<input list="game-list" data-field="b.game" value="${esc(val('b.game'))}" maxlength="120" placeholder="Cyberpunk 2077" required/></label>
        ${fieldChoice('b.resolution', 'Résolution', resolutions)}
        ${fieldChoice('b.graphics_settings', 'Qualité graphique', Object.entries(qualityLabels).map(([id, name]) => ({ id, name })))}
        ${fieldText('b.fps', 'FPS moyens', { type: 'number', required: true, attrs: 'min="1" max="100000" step="1"', placeholder: '142' })}
        ${fieldText('b.source', 'Source de la mesure', { required: false, placeholder: 'Mon test, Hardware Unboxed…', attrs: 'maxlength="180"' })}
      </div>
      <div class="form-grid">
        ${fieldText('b.source_url', 'Lien de la mesure (facultatif)', { type: 'url', placeholder: 'https://…', attrs: 'maxlength="300"', hint: 'Une source ou un lien est obligatoire : sans origine, une mesure de FPS n\'est pas vérifiable. Le bouton « Enregistrer » refuse la saisie sinon, et le site n\'affiche jamais un chiffre sans sa provenance.' })}
      </div>
      <datalist id="game-list">${list}</datalist>
      <div class="button-stack">
        <button class="button primary" type="submit" ${ADMIN.busy ? 'disabled' : ''}>${editing ? 'Mettre à jour la mesure' : 'Enregistrer la mesure'}</button>
      </div>
    </form>`);

  const rows = ADMIN.lists.benchmarks.map((b) => [
    `<b>${esc(b.component)}</b><span class="src">${esc(labels[b.category] ?? b.category)}${b.paired
      ? ' · mesuré avec ' + esc(b.paired)
      : (b.category === 'cpu' || b.category === 'gpu' ? ' · pièce associée non renseignée' : '')}</span>`,
    `${esc(b.game)}<span class="src">${esc(qualityLabels[b.graphicsSettings] ?? b.graphicsSettings)}${b.source ? ' · ' + esc(b.source) : ''}</span>`,
    `<b>${esc(b.fps)} FPS</b><span class="src">${esc(b.resolution)}</span>`,
    esc(b.createdAt),
    actions(
      `<button class="row-edit" type="button" data-edit="benchmark:${b.id}" ${ADMIN.busy ? 'disabled' : ''}>Modifier</button>`,
      delButton('benchmarks.php', b.id, `Supprimer la mesure de ${b.fps} FPS sur « ${b.game} » ?`),
    ),
  ]);

  const listPanel = panel(
    `${counted(ADMIN.lists.benchmarks.length, 'mesure de FPS en base', 'mesures de FPS en base')}`,
    table('benchmark', ['Composant', 'Jeu', 'Résultat', 'Date', 'Actions'], rows,
      'Aucune mesure de FPS en base. Les pages FPS Range et Upgrade Path affichent donc « non disponible » au lieu d\'un chiffre inventé.',
    ),
  );

  return { left: form, right: listPanel };
}

function tabCompat() {
  const form = panel('Consigner un constat entre deux pièces', `
    <form data-form="compat">
      <div class="form-grid">
        ${componentSelect('k.component_id', 'Premier composant')}
        ${componentSelect('k.compatible_component_id', 'Second composant')}
        ${fieldChoice('k.compatibility_status', 'Verdict', Object.entries(statusLabels).map(([id, name]) => ({ id, name })))}
        ${fieldText('k.notes', 'Note', { placeholder: 'Révision de BIOS 1.20 nécessaire', attrs: 'maxlength="500"' })}
      </div>
      <p class="spec-note">
        Ces constatations sont le deuxième niveau du Compatibility Checker : ce que les règles
        techniques ne peuvent pas déduire seules (révision de BIOS, longueur d'une carte graphique
        dans un boîtier, ventirad qui masque une barrette). Si la paire existe déjà, saisi de
        nouveau : le verdict et la note sont remplacés, sans doublon.
      </p>
      <div class="button-stack">
        <button class="button primary" type="submit" ${ADMIN.busy ? 'disabled' : ''}>Enregistrer le constat</button>
      </div>
    </form>`);

  const rows = ADMIN.lists.compat.map((r) => [
    `<b>${esc(r.component.name)}</b><span class="src">${esc(labels[r.component.category] ?? '')}</span>`,
    `<b>${esc(r.with.name)}</b><span class="src">${esc(labels[r.with.category] ?? '')}</span>`,
    `${esc(statusLabels[r.status] ?? r.status)}<span class="src">${esc(r.notes || 'Sans note')} · ${esc(r.createdAt)}</span>`,
    actions(delButton('compatibility.php', r.id, `Supprimer le constat « ${r.component.name} ↔ ${r.with.name} » ?`)),
  ]);

  const list = panel(
    `${counted(ADMIN.lists.compat.length, 'constat enregistré', 'constats enregistrés')}`,
    table('compat', ['Pièce A', 'Pièce B', 'Verdict et note', 'Actions'], rows,
      'Aucun constat enregistré dans la table `compatibility`. Le Compatibility Checker applique quand même les règles techniques (socket, DDR) lues dans les caractéristiques.',
    ),
  );

  return { left: form, right: list };
}

function tabConfigs() {
  const info = panel('D\'où viennent ces lignes', `
    <p class="spec-note">
      Chaque configuration ici est un PC enregistré depuis la page PC Builder du site
      (bouton « Enregistrer »). Le total affiché est calculé par PHP à partir des prix
      réellement présents dans la base : si une pièce n'a pas de prix, le total reste
      vide au lieu d'être incomplet et présenté comme exact.
    </p>
    <div class="button-stack">
      <button class="button" type="button" data-refresh="1" ${ADMIN.busy ? 'disabled' : ''}>Recharger la liste</button>
    </div>`);

  const rows = ADMIN.lists.configs.map((c) => [
    `<b>${esc(c.name)}</b><span class="src">${counted(c.components.length, 'pièce', 'pièces')} · ${esc(c.resolution)} · ${esc(c.usage)}</span>`,
    c.totalPrice === null
      ? '<span class="src">Total non calculé : une pièce n\'a pas de prix en base.</span>'
      : esc(money(c.totalPrice, 'DZD')),
    esc(c.createdAt),
    actions(delButton('configurations.php', c.id, `Supprimer la configuration « ${c.name} » et ses pièces liées ?`)),
  ]);

  const list = panel(
    `${counted(ADMIN.lists.configs.length, 'configuration enregistrée en base', 'configurations enregistrées en base')}`,
    table('config', ['Nom', 'Total calculé par PHP', 'Enregistrée le', 'Actions'], rows,
      'Aucune configuration enregistrée dans MySQL. Ouvre le PC Builder du site et clique sur « Enregistrer ».',
    ),
  );

  return { left: info, right: list };
}
