/** Écrans BuildWise — fonctions extraites de views.js sans changer leur logique. */

/*  1 / Accueil                                                            */
/* --------------------------------------------------------------------- */

function home() {
  const saved = state.saved.length;
  const inDatabase = DB.configurations.length;
  const checked = checkBuild(state.build);
  const priceCount = Object.keys(DB.prices).length;

  return `${offlineBanner()}
  <div class="hero">
    <div class="hero-glow"></div>
    <div class="hero-copy">
      <div class="hero-pill"><span class="pulse"></span> BUILDWISE 2.0 <span class="line">/</span> ALGERIA EDITION</div>
      <h1>Build smarter.<br/><em>Game better.</em></h1>
      <p>Construis, compare et améliore ton PC avec une seule plateforme. Des conseils clairs, des contrôles de compatibilité transparents et un budget en dinars algériens.</p>
      <div class="hero-actions">${buttonRoute('builder', 'Créer ma configuration')}${buttonRoute('goal', 'Trouver mon PC idéal', 'button subtle')}</div>
      <div class="hero-foot"><span>◉ Conçu pour l’Algérie</span><span>◇ Analyse explicable</span><span>↗ Base MySQL locale</span></div>
    </div>
    <div class="hero-visual">
      <div class="pc-illustration">
        <div class="pc-top"><span>BUILDWISE / SYSTEM 01</span><span>● ● ●</span></div>
        <div class="pc-window">
          <div class="fan f1">✳</div><div class="fan f2">✳</div>
          <div class="gpu-line"></div><div class="core-block">BW</div>
          <div class="circuit">│ ━ ┃ ─ │ ━ ┃</div>
        </div>
        <div class="pc-bottom"><span>POWERED BY SMART CHOICES</span><span class="green">● ONLINE</span></div>
      </div>
      <div class="float-tag">✓ Compatibility insights</div>
    </div>
  </div>

  <div class="metrics">
    ${mini('COMPOSANTS EN BASE', String(DB.totals.components || catalog.cpu.length + catalog.gpu.length || '—'), 'Table components')}
    ${mini('PRIX SOURCÉS', String(priceCount), priceCount ? 'Table component_prices' : 'Aucun : saisis-les dans admin.html')}
    ${mini('MESURES DE FPS', String(DB.totals.benchmarks || 0), DB.totals.benchmarks ? 'Table benchmarks' : 'Aucune mesure en base')}
    ${mini('DEVISE', DB.totals.currency || 'DZD', `${saved} configuration${saved > 1 ? 's' : ''} dans ce navigateur, ${inDatabase} en base`)}
  </div>

  <div class="section-header">
    <div><div class="eyebrow">TOOLKIT</div><h2>Tout pour ton prochain PC</h2></div>
    <span>Choisis un outil pour commencer ↘</span>
  </div>
  <div class="feature-grid">${[
    ['builder', '▣', 'PC Builder', 'Assemble une configuration et suis tes dépenses en DZD.'],
    ['compare', '⇄', 'SmartPrice', 'Compare des configurations avec les données disponibles.'],
    ['compat', '◇', 'Compatibility Checker', 'Vérifie les correspondances techniques connues.'],
    ['doctor', '✚', 'PC Doctor', 'Résous les problèmes courants étape par étape.'],
    ['goal', '◎', 'GoalMatch', 'Définis tes objectifs et découvre une orientation matérielle.'],
    ['resolution', '▤', 'Resolution Advisor', 'Choisis entre 1080p, 1440p et 4K.'],
  ].map(([r, ic, title, desc]) => `<button class="feature-card" data-route="${r}"><div class="feature-icon">${ic}</div><h3>${title}</h3><p>${desc}</p><span class="feature-link">Explorer ↗</span></button>`).join('')}</div>

  <div class="why">
    <div><div class="eyebrow">POURQUOI BUILDWISE ?</div><h2>La transparence avant les chiffres.</h2>
    <p>Pas de fausses offres algériennes, pas de pourcentages de bottleneck inventés et pas de FPS sortis de nulle part. Lorsque les données manquent, BuildWise l’indique.</p></div>
    <div class="why-points">
      <div>01 <b>Budget local</b><span>Prix en dinars algériens, avec leur source</span></div>
      <div>02 <b>Conseils utiles</b><span>Règles expliquées, pas de verdict opaque</span></div>
      <div>03 <b>Respect des sources</b><span>Un statut inconnu reste inconnu</span></div>
    </div>
  </div>

  ${DB.status === 'pret' ? `<div class="db-links"><a href="admin.html">Gérer les prix et les mesures (admin.html)</a><a href="backend/check.php">Diagnostic de la base</a></div>` : ''}`;
}

/* --------------------------------------------------------------------- */
/*  2 / PC Builder                                                         */
/* --------------------------------------------------------------------- */

function builder() {
  const b = state.build;
  const t = total(b);
  const origins = priceOrigins(b);
  const tests = checkBuild(b);
  const errors = tests.filter((x) => x.state === 'bad').length;

  const rows = order.map((key, index) => {
    // Le filtre de marque (toutes marques / AMD / Intel) fonctionnait déjà.
    const filtered = (key === 'cpu' && b.cpuBrand !== 'all' ? catalog[key].filter((x) => x.brand === b.cpuBrand)
      : key === 'gpu' && b.gpuBrand !== 'all' ? catalog[key].filter((x) => x.brand === b.gpuBrand)
      : catalog[key]);

    const selected = part(key, b.parts[key]);
    const price = databasePrice(b.parts[key]);
    const manual = b.priceOrigin?.[key] === 'manuel';

    // Une seule ligne de provenance, pour ne pas contredire le montant affiché.
    const source = manual
      ? `<span class="src">Montant saisi à la main, non vérifié en base.${price ? ` Prix connu en base pour cette pièce : ${formatDzd(price.value)}.` : ' Aucun prix en base pour cette pièce.'}</span>`
      : price
        ? priceSourceLine(price)
        : selected
          ? `<span class="src">${needsExactModel(selected)
            ? 'Prix non renseigné : cette ligne du catalogue n’a pas encore de marque ni de modèle précis.'
            : 'Prix non renseigné : aucun prix vérifié en base pour ce composant.'}</span>`
          : '';

    return `<div class="part-row">
      <div class="part-index">${String(index + 1).padStart(2, '0')}</div>
      <div class="part-select">
        <label>${labels[key]}</label>
        ${chooser([{ id: '', name: '— Non sélectionné —' }, ...filtered], b.parts[key], 'part.' + key)}
      </div>
      <div class="part-price">
        <label>Prix · DZD</label>
        ${input(b.prices[key] ?? '', 'price.' + key, 'number', 'Non renseigné', 'min="0"')}
        ${source}
      </div>
    </div>`;
  }).join('');

  return `${appHeader('PC Builder', 'BUILD / 01', 'Compose ta configuration. Les prix viennent de la base MySQL quand ils existent ; tu peux aussi en saisir un à la main.')}
  ${offlineBanner()}
  <div class="two-col">
    <div class="stack">
      ${panel('01 / Ton objectif', `<div class="form-grid">
        <label>Nom de la configuration${input(b.name, 'build.name')}</label>
        <label>Budget maximal (DZD)${input(b.budget, 'build.budget', 'number', '', 'min="0"')}</label>
        <label>Utilisation${chooser(uses, b.use, 'build.use')}</label>
        <label>Résolution${chooser(['1080p', '1440p', '4K'], b.resolution, 'build.resolution')}</label>
        <label>Jeu principal${chooser(DB.games(), b.game, 'build.game')}</label>
        <label>Préférence processeur${chooser([{ id: 'all', name: 'Toutes marques' }, { id: 'AMD', name: 'AMD' }, { id: 'Intel', name: 'Intel' }], b.cpuBrand, 'build.cpuBrand')}</label>
        <label>Préférence GPU${chooser([{ id: 'all', name: 'Toutes marques' }, { id: 'NVIDIA', name: 'NVIDIA' }, { id: 'AMD', name: 'AMD' }], b.gpuBrand, 'build.gpuBrand')}</label>
      </div>`)}

      ${panel('02 / Composants', `<div class="parts-list">${rows}</div>
        <p class="hint">Catalogue lu dans la table <b>components</b> de MySQL. Les noms marquant une famille (« type », « modèle à préciser »), vérifie le modèle exact avant achat. Pour ajouter une pièce, passe par admin.html.</p>`)}
    </div>

    <div class="stack sticky-stack">
      ${panel('Récapitulatif', `
        <div class="summary-number">${formatDzd(t.value)}</div>
        <p class="hint">${t.count} / ${order.length} prix renseignés · ${t.complete ? 'Total entièrement renseigné' : 'Total partiel, ne représente pas le coût complet'}</p>
        ${t.count ? `<span class="src">${origins.fromDatabase} prix venant de la base · ${plural(origins.manual, 'montant saisi à la main', 'montants saisis à la main')}</span>` : ''}
        <div class="budget-track"><span style="width:${b.budget > 0 ? Math.min(t.value / Number(b.budget) * 100, 100) : 0}%"></span></div>
        <div class="summary-split"><span>Budget cible</span><b>${formatDzd(Number(b.budget) || 0)}</b></div>
        <div class="summary-split"><span>Écart sur prix affichés</span><b class="${t.value > Number(b.budget) ? 'red' : 'green'}">${formatDzd((Number(b.budget) || 0) - t.value)}</b></div>
        ${errors ? `<div class="alert bad">${plural(errors, 'incompatibilité de référence détectée', 'incompatibilités de référence détectées')}.</div>` : `<div class="alert muted">Les contrôles incomplets restent à vérifier.</div>`}
        <div class="button-stack">
          <button class="button primary full" data-action="save-build" ${DB.status === 'hors-ligne' ? 'disabled' : ''}>Enregistrer cette configuration ↗</button>
          <button class="button outline full" data-action="export">Exporter les données JSON</button>
        </div>
        ${DB.status === 'hors-ligne' ? '<p class="hint">Enregistrement en base indisponible : le backend PHP ne répond pas.</p>' : ''}`)}

      ${panel('Contrôles rapides', `<div class="checks">${tests.slice(0, 3).map((x) => `<div><span class="dot ${x.state}"></span>${x.title}<strong>${x.state === 'ok' ? 'Indicatif OK' : x.state === 'bad' ? 'Conflit' : 'À vérifier'}</strong></div>`).join('')}</div>
        <button class="text-link" data-route="compat">Ouvrir le Compatibility Checker ↗</button>`)}

      ${panel('Guide du choix', `<p class="body-muted">${b.use === 'gaming' ? 'En jeu, le GPU influence souvent fortement la fluidité et la résolution possible.' : b.use === 'video' || b.use === '3d' ? 'Pour les projets lourds, mémoire, CPU, GPU et stockage doivent être évalués ensemble.' : b.use === 'code' ? 'Privilégie une RAM adaptée à tes outils, un SSD et un processeur capable de tenir tes charges.' : 'Un SSD, suffisamment de RAM et une plateforme fiable priment sur une carte graphique coûteuse.'}</p>
        <p class="hint">${DB.hasPrices() ? 'Les prix affichés viennent de la table component_prices, avec leur source et leur date.' : 'Aucun prix en base : saisis-les dans admin.html pour que le total devienne réel.'}</p>`)}
  </div>`;
}

/* --------------------------------------------------------------------- */
