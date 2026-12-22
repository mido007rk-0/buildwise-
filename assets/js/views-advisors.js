/** Écrans BuildWise — fonctions extraites de views.js sans changer leur logique. */

/*  8 / GoalMatch                                                          */
/* --------------------------------------------------------------------- */

function goal() {
  const b = Number(state.goalBudget) || 0;
  const goalUse = state.goalUse;
  const res = state.goalRes;
  const fpsTarget = state.goalFps;

  const focus = goalUse === 'gaming'
    ? (res === '4K' ? 'Priorité à la carte graphique et à un écran adapté ; prévoir un budget matériel plus exigeant.' : 'Priorité à un GPU adapté au jeu et une plateforme CPU/RAM équilibrée.')
    : goalUse === 'office' ? 'Privilégier SSD, 16 Go de RAM selon besoins et fiabilité globale.'
    : goalUse === 'code' ? 'Viser une bonne capacité RAM, un SSD rapide et un CPU polyvalent.'
    : 'Évaluer les logiciels, mémoire, accélération GPU et besoins CPU avant de choisir.';

  // Le devis n'est proposé que si des prix existent réellement en base.
  const priced = order.flatMap((key) => catalog[key].map((item) => ({ item, price: DB.prices[item.slug] })))
    .filter((entry) => entry.price && (entry.item.tier ?? 0) >= 2)
    .sort((x, y) => x.price.value - y.price.value);

  const estimate = () => {
    if (!DB.hasPrices()) {
      return `<div class="alert muted">Aucun prix en base : impossible de proposer honnêtement une liste d’achat respectant exactement ${formatDzd(b)}. Entre des prix vérifiés dans admin.html.</div>`;
    }
    if (priced.length === 0) {
      return `<div class="alert muted">Les prix existants en base ne couvrent pas encore les familles nécessaires à cette orientation.</div>`;
    }
    return `<div class="alert muted">Quelques pièces tarifées existent en base (à partir de ${formatDzd(priced[0].price.value)}). Un devis complet demanderait un prix pour chacune des huit familles ; le total affiché reste donc partiel.</div>`;
  };

  return `${appHeader('GoalMatch', 'RECOMMANDATION / 07', 'Définis ton objectif pour obtenir des recommandations qualitatives, sans inventer un devis.')}
  ${offlineBanner()}
  ${panel('Ton PC idéal, pour quoi faire ?', `<div class="form-grid">
    <label>Budget disponible (DZD)${input(state.goalBudget, 'goalBudget', 'number', '', 'min="0"')}</label>
    <label>Utilisation principale${chooser(uses, goalUse, 'goalUse')}</label>
    <label>Jeu principal${chooser(DB.games(), state.goalGame, 'goalGame')}</label>
    <label>Résolution visée${chooser(['1080p', '1440p', '4K'], res, 'goalRes')}</label>
    <label>Objectif de fluidité${chooser([{ id: '60', name: '60 FPS' }, { id: '120', name: '120 FPS' }, { id: '144', name: '144 FPS' }, { id: '240', name: '240 FPS' }], fpsTarget, 'goalFps')}</label>
  </div>`)}
  <div class="recommendation">
    <div class="eyebrow">ORIENTATION PERSONNALISÉE</div>
    <h2>${res} / ${safe(fpsTarget)} FPS ciblés</h2>
    <p>${focus}</p>
    <div class="recommend-grid">
      <div><span>Budget</span><b>${formatDzd(b)}</b></div>
      <div><span>Usage</span><b>${uses.find((x) => x.id === goalUse)?.name || '—'}</b></div>
      <div><span>Statut</span><b>À confirmer par tests</b></div>
    </div>
    ${estimate()}
    <div class="alert muted">Ce niveau de FPS n’est pas garanti. ${DB.totals.benchmarks ? `${plural(DB.totals.benchmarks, 'mesure existe', 'mesures existent')} en base : vérifie les conditions exactes dans FPS Range.` : 'Aucune mesure de FPS n’est enregistrée en base.'}</div>
    <button class="button primary" data-action="goal-builder">Continuer dans PC Builder ↗</button>
  </div>`;
}

/* --------------------------------------------------------------------- */
/*  9 / Compatibility Checker                                              */
/* --------------------------------------------------------------------- */

function compatibility() {
  const b = state.build;
  const tests = checkBuild(b);
  const ok = tests.filter((x) => x.state === 'ok').length;
  const bad = tests.filter((x) => x.state === 'bad').length;

  // Constatations humaines enregistrées en base pour les pièces de cette config.
  const ids = order.map((key) => part(key, b.parts[key])?.id).filter(Boolean);
  requestCompatibility(ids);
  const records = DB.cachedCompat(ids) || [];

  return `${appHeader('Compatibility Checker', 'VALIDATION / 08', 'Contrôles partiels fondés sur les champs du catalogue ; une inconnue n’est jamais validée.')}
  ${offlineBanner()}
  <div class="metrics compact">
    ${mini('MATCHES INDICATIFS', String(ok), 'Socket et génération RAM')}
    ${mini('CONFLITS', String(bad), 'Règles renseignées')}
    ${mini('À VÉRIFIER', String(tests.filter((x) => x.state === 'unknown').length), 'Données manquantes')}
  </div>

  ${panel('Contrôle de la configuration active', `<div class="checks-detail">${tests.map((x) => `<div class="check-detail"><span class="status-icon ${x.state}">${x.state === 'ok' ? '✓' : x.state === 'bad' ? '×' : '?'}</span><div><h3>${x.title}</h3><p>${x.detail}</p></div><span class="status-name ${x.state}">${x.state === 'ok' ? 'Correspondance indicative' : x.state === 'bad' ? 'Conflit' : 'Inconnu'}</span></div>`).join('')}</div>`)}

  ${DB.compatError ? `<div class="alert bad">Lecture des constatations impossible : ${safe(DB.compatError)} Les six contrôles ci-dessus restent calculés depuis le catalogue.</div>` : ''}

  ${panel('Constatations enregistrées dans la base', records.length === 0
    ? `<div class="empty"><div class="empty-icon">◇</div><h3>Aucune constatation pour ces pièces</h3><p>La table <b>compatibility</b> contient ${plural(DB.totals.compatibility_rows || 0, 'ligne', 'lignes')}, mais aucune ne concerne les composants de cette configuration. Les règles techniques ci-dessus restent valables.</p>${DB.status === 'pret' ? '<div class="db-links"><a href="admin.html">Ajouter une constatation</a></div>' : ''}</div>`
    : `<div class="checks-detail">${records.map((r) => `<div class="check-detail"><span class="status-icon ${r.status === 'compatible' ? 'ok' : r.status === 'incompatible' ? 'bad' : ''}">${r.status === 'compatible' ? '✓' : r.status === 'incompatible' ? '×' : '?'}</span><div><h3>${safe(r.component.name)} ↔ ${safe(r.with.name)}</h3><p>${safe(r.notes || 'Aucune note jointe.')}</p></div><span class="status-name ${r.status === 'compatible' ? 'ok' : r.status === 'incompatible' ? 'bad' : ''}">${r.status === 'compatible' ? 'Constat compatible' : r.status === 'incompatible' ? 'Constat conflit' : 'À vérifier'}</span></div>`).join('')}</div>
       <p class="hint">Ces lignes viennent de la table compatibility : elles ont été saisies par une personne, pas déduites automatiquement.</p>`)}

  <div class="alert muted">Le contrôle socket/RAM se fonde sur le référentiel indicatif stocké dans la table components. Il ne constitue pas une certification du modèle exact. Vérifie la documentation fabricant, la révision BIOS et les dimensions avant achat.</div>
  <button class="button primary" data-route="builder">Modifier la configuration ↗</button>`;
}

/* --------------------------------------------------------------------- */
/*  10 / Resolution Advisor                                                */
/* --------------------------------------------------------------------- */

function resolution() {
  const b = state.build;

  return `${appHeader('Resolution Advisor', 'AFFICHAGE / 09', 'Compare le rendu et la charge graphique selon tes priorités.')}
  ${offlineBanner()}
  ${panel('Tes priorités', `<div class="form-grid">
    <label>Carte graphique${chooser(catalog.gpu, b.parts.gpu, 'part.gpu')}</label>
    <label>Jeu${chooser(DB.games(), state.resGame, 'resGame')}</label>
    <label>Fluidité cible${chooser([{ id: '60', name: '60 FPS' }, { id: '120', name: '120 FPS' }, { id: '144', name: '144 FPS' }, { id: '240', name: '240 FPS' }], state.resTarget, 'resTarget')}</label>
    <label>Résolution de ton écran${chooser(['1080p', '1440p', '4K'], b.resolution, 'build.resolution')}</label>
  </div>`)}
  <div class="res-grid">${[
    ['1080p', '1920 × 1080', 'Charge généralement plus faible ; souvent pertinent pour la haute fluidité.'],
    ['1440p', '2560 × 1440', 'Compromis entre netteté et puissance GPU nécessaire.'],
    ['4K', '3840 × 2160', 'Image plus détaillée, charge GPU beaucoup plus importante.'],
  ].map(([name, pixels, detail]) => `<div class="res-card ${b.resolution === name ? 'selected' : ''}">
    <div class="res-screen"><div class="res-inner"></div></div>
    <h3>${name}</h3><div class="mono">${pixels}</div><p>${detail}</p>
    <button class="button ${b.resolution === name ? 'subtle' : 'outline'}" data-set-res="${name}">${b.resolution === name ? 'Résolution actuelle' : 'Choisir pour ma config'}</button>
  </div>`).join('')}</div>
  <p class="hint">Le GPU sélectionné ne suffit pas pour garantir les FPS à cette résolution : il faut des tests du jeu, de ses réglages et des versions matérielles exactes.</p>`;
}

/* --------------------------------------------------------------------- */
/*  11 / Game Settings Advisor                                             */
/* --------------------------------------------------------------------- */

function settings() {
  const s = state.settingsPreset;
  const presets = {
    performance: { textures: 'Moyennes si VRAM limitée', shadows: 'Faibles / moyennes', aa: 'Faible ou adapté au jeu', rt: 'Désactivé', scaling: 'Évaluer DLSS/FSR/XeSS si compatible' },
    balanced: { textures: 'Selon VRAM disponible', shadows: 'Moyennes', aa: 'Moyen / élevé', rt: 'À tester, désactivé par défaut', scaling: 'Qualité si nécessaire et pris en charge' },
    quality: { textures: 'Élevées si VRAM suffisante', shadows: 'Élevées', aa: 'Élevé', rt: 'Activer seulement après mesure des performances', scaling: 'Natif ou mode Qualité selon résultat' },
  };
  const p = presets[s];

  return `${appHeader('Game Settings Advisor', 'OPTIMISATION / 10', 'Des points de départ à tester dans le jeu, pas des gains FPS garantis.')}
  ${offlineBanner()}
  ${panel('Personnaliser le conseil', `<div class="form-grid">
    <label>Jeu${chooser(DB.games(), state.settingsGame, 'settingsGame')}</label>
    <label>Carte graphique${chooser(catalog.gpu, state.build.parts.gpu, 'part.gpu')}</label>
    <label>Priorité${chooser([{ id: 'performance', name: 'Fluidité' }, { id: 'balanced', name: 'Équilibré' }, { id: 'quality', name: 'Qualité visuelle' }], s, 'settingsPreset')}</label>
    <label>Mémoire vidéo connue ?${chooser([{ id: 'unknown', name: 'Inconnue' }, { id: 'low', name: '6 Go ou moins' }, { id: 'mid', name: '8 Go' }, { id: 'high', name: '12 Go ou plus' }], state.settingsVRAM, 'settingsVRAM')}</label>
  </div>`)}
  ${panel('Réglages de départ', `<div class="setting-lines">${[
    ['Textures', state.settingsVRAM === 'low' ? 'Basses / moyennes selon consommation VRAM' : p.textures],
    ['Ombres', p.shadows],
    ['Anti-aliasing', p.aa],
    ['Ray tracing', p.rt],
    ['Upscaling', p.scaling],
  ].map(([k, v]) => `<div><span>${k}</span><strong>${v}</strong></div>`).join('')}</div>
    <p class="hint">Disponibilité et efficacité des technologies d’upscaling à vérifier pour le jeu, le pilote et la carte sélectionnés.</p>`)}
  ${panel('Impact des réglages', `<div class="advice-list">${[
    ['Textures', 'Consomment surtout de la mémoire vidéo ; une saturation peut causer des saccades.'],
    ['Ombres et effets', 'Peuvent peser sur le GPU. Les réduire est un test utile en cas de chute de FPS.'],
    ['Ray tracing', 'Peut augmenter fortement la charge GPU ; tester avec et sans.'],
    ['DLSS / FSR / XeSS', 'Le rendu interne plus faible peut améliorer les performances dans certains jeux compatibles, avec compromis visuels variables.'],
  ].map(([title, text]) => `<div><b>${title}</b><p>${text}</p></div>`).join('')}</div>`)}`;
}
