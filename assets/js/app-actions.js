/** Module BuildWise extrait de app.js sans changement de logique. */

/* ---------------------------------------------------------------------- */
/*  Formulaire                                                             */
/* ---------------------------------------------------------------------- */

function update(field, value) {
  let shouldRender = false;

  if (field.startsWith('build.')) {
    state.build[field.slice(6)] = value;
    shouldRender = true;
  } else if (field.startsWith('part.')) {
    const key = field.slice(5);
    state.build.parts[key] = value;
    resyncPrice(key);
    shouldRender = true;
  } else if (field.startsWith('price.')) {
    const key = field.slice(6);
    state.build.prices[key] = value;

    if (value === '' || value === null) delete state.build.priceOrigin[key];
    else state.build.priceOrigin[key] = 'manuel';

    shouldRender = true;
  } else {
    state[field] = value;
    shouldRender = true;
  }

  // Comportement d'origine : un filtre de marque qui ne correspond plus à la
  // pièce choisie sélectionne la première pièce de cette marque.
  if (field === 'build.cpuBrand' || field === 'build.gpuBrand') {
    const type = field.endsWith('cpuBrand') ? 'cpu' : 'gpu';
    const brand = state.build[type + 'Brand'];
    if (brand !== 'all' && part(type, state.build.parts[type])?.brand !== brand) {
      state.build.parts[type] = catalog[type].find((x) => x.brand === brand)?.slug ?? '';
      resyncPrice(type);
    }
  }

  persist();
  if (shouldRender) render();
}

document.addEventListener('change', (event) => {
  const field = event.target?.dataset?.field;
  if (field) update(field, event.target.value);
});

/* ---------------------------------------------------------------------- */
/*  Enregistrer une configuration                                          */
/* ---------------------------------------------------------------------- */

/**
 * Deux écritures, comme convenu :
 *   1. la copie navigateur (localStorage), celle de la version d'origine ;
 *   2. la ligne en base, via POST backend/configurations.php.
 * Si la base est muette, la copie navigateur reste : rien n'est perdu, et le
 * message le dit au lieu de faire semblant d'avoir enregistré.
 */
async function saveBuild() {
  const local = JSON.parse(JSON.stringify(state.build));
  local.id = 'bw-' + Date.now();
  local.name = local.name?.trim() || 'Configuration sans nom';
  state.saved.push(local);
  persist();

  if (DB.status === 'hors-ligne') {
    render();
    notify('Enregistrée dans ce navigateur uniquement : la base MySQL ne répond pas.');
    return;
  }

  let message = 'Enregistrement en base…';

  try {
    const response = await API.post('configurations.php', {
      name: local.name,
      budget: Number(state.build.budget) || null,
      usage: state.build.use,
      resolution: state.build.resolution,
      parts: state.build.parts,
    });

    const saved = response.data.configuration;
    const list = await API.get('configurations.php');
    DB.configurations = list.data.configurations;

    message = saved.totalPrice === null
      ? `Enregistrée en base (id ${saved.id}). Total non calculé : il manque un prix en base pour au moins une pièce.`
      : `Enregistrée en base (id ${saved.id}) · total calculé : ${formatDzd(saved.totalPrice)}.`;
  } catch (error) {
    message = 'Enregistrée dans ce navigateur. La base a refusé : ' + error.message;
  }

  // render() reconstruit le bandeau de notification : le message vient après.
  render();
  notify(message);
}

/** Relance la lecture de la base après une panne (bouton « Réessayer »). */
async function retryDatabase() {
  booted = true;
  DB.status = 'chargement';
  render();

  const ok = await DB.load();
  let message;

  if (ok) {
    autofillPrices();
    const priced = Object.keys(DB.prices).length;
    message = `Base relue : ${DB.totals.components || 0} composants, ${priced} prix sourcé${priced > 1 ? 's' : ''}.`;
  } else {
    message = 'Toujours impossible de joindre PHP ou MySQL : ouvre backend/check.php.';
  }

  render();
  notify(message);
}

/* ---------------------------------------------------------------------- */
/*  Clics                                                                  */
/* ---------------------------------------------------------------------- */

document.addEventListener('click', (event) => {
  const item = event.target.closest('[data-route],[data-action],[data-problem],[data-set-res]');
  if (!item) return;

  if (item.dataset.route) {
    navigate(item.dataset.route);
    return;
  }

  if (item.dataset.problem) {
    state.problem = item.dataset.problem;
    state.diagStep = 0;
    persist();
    render();
    return;
  }

  if (item.dataset.setRes) {
    state.build.resolution = item.dataset.setRes;
    persist();
    render();
    return;
  }

  const action = item.dataset.action;

  if (action === 'save-build') {
    saveBuild();
    return;
  }

  if (action === 'retry-db') {
    retryDatabase();
    return;
  }

  if (action === 'export') {
    const blob = new Blob(
      [JSON.stringify({
        exportedAt: new Date().toISOString(),
        base: 'les prix et mesures affichés viennent de MySQL, à la date de cette exportation',
        build: state.build,
        saved: state.saved,
      }, null, 2)],
      { type: 'application/json' },
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'buildwise-configurations.json';
    link.click();
    URL.revokeObjectURL(url);
    notify('Fichier JSON exporté.');
    return;
  }

  if (action === 'diag-next') {
    state.diagStep = Math.min(state.diagStep + 1, doctorFlows[state.problem].questions.length);
    persist();
    render();
    return;
  }

  if (action === 'diag-reset') {
    state.diagStep = 0;
    persist();
    render();
    return;
  }

  if (action === 'goal-builder') {
    state.build.budget = String(state.goalBudget);
    state.build.use = state.goalUse;
    state.build.resolution = state.goalRes;
    state.build.game = state.goalGame;
    navigate('builder');
  }
});

// Deux onglets ouverts, la même base : l'autre page prévient, comme avant.
window.addEventListener('storage', (event) => {
  if (event.key === STORE) location.reload();
});
