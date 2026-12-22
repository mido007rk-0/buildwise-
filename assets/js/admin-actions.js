/** Actions et formulaires de l’administration BuildWise. */

/** Lit le corps JSON à envoyer selon l'onglet, à partir des champs saisis. */
function buildBody() {
  if (ADMIN.tab === 'components') {
    const category = val('c.category', 'cpu');
    const specifications = {};

    (specFields[category] ?? []).forEach((f) => {
      const raw = val('spec.' + f.key, '').trim();
      if (raw === '') return;
      specifications[f.key] = f.type === 'number' ? Number(raw) : raw;
    });

    return {
      name: val('c.name').trim(),
      brand: val('c.brand').trim(),
      category,
      slug: val('c.slug').trim(),
      specifications,
    };
  }

  if (ADMIN.tab === 'prices') {
    return {
      component_id: Number(val('p.component_id')),
      price: Number(val('p.price')),
      currency: val('p.currency', 'DZD'),
      source: val('p.source').trim(),
      source_url: val('p.source_url').trim(),
      verified_at: val('p.verified_at').trim(),
    };
  }

  if (ADMIN.tab === 'benchmarks') {
    return {
      component_id: Number(val('b.component_id')),
      // Chaîne vide = pas d'association (autorisé hors CPU/GPU) ; PHP répond
      // avec un message explicite si la mesure avait pourtant besoin d'une.
      paired_component_id: val('b.paired_component_id') === '' ? '' : Number(val('b.paired_component_id')),
      game: val('b.game').trim(),
      resolution: val('b.resolution', '1080p'),
      graphics_settings: val('b.graphics_settings', 'high'),
      fps: Number(val('b.fps')),
      source: val('b.source').trim(),
      source_url: val('b.source_url').trim(),
    };
  }

  return {
    component_id: Number(val('k.component_id')),
    compatible_component_id: Number(val('k.compatible_component_id')),
    compatibility_status: val('k.compatibility_status', 'unknown'),
    notes: val('k.notes').trim(),
  };
}

const formPrefix = { components: 'c.', prices: 'p.', benchmarks: 'b.', compat: 'k.' };

/** Le type de ligne que chaque formulaire sait rectifier (voir ADMIN.editing). */
const formKind = { component: null, price: 'price', benchmark: 'benchmark', compat: null };

/** Même information, cette fois depuis l'adresse appelée (pour les suppressions). */
const endpointKind = { 'prices.php': 'price', 'benchmarks.php': 'benchmark' };

/**
 * Connexion : le mot de passe part directement vers backend/login.php, sans
 * jamais être recopié dans ADMIN.values ni réaffiché par un redraw du champ.
 */
async function signIn(form) {
  if (ADMIN.busy) return;

  const password = form.password ? form.password.value : '';

  ADMIN.busy = true;
  ADMIN.error = null;
  render();

  try {
    await API.login(password);
    ADMIN.auth = { checked: true, signedIn: true, configured: true };
    notify('Connecté : les écritures dans MySQL sont ouvertes.');
  } catch (error) {
    ADMIN.error = error;
    noteAuthProblem(error);
  }

  ADMIN.busy = false;
  render();
}

async function signOut() {
  if (ADMIN.busy) return;

  ADMIN.busy = true;

  try {
    await API.logout();
    ADMIN.auth = { checked: true, signedIn: false, configured: true };
    notify('Déconnecté. La page est revenue en lecture seule.');
  } catch (error) {
    ADMIN.error = error;
    noteAuthProblem(error);
  }

  ADMIN.busy = false;
  render();
}

/** Une écriture refusée pour cause de session doit se voir dans la barre. */
function noteAuthProblem(error) {
  if (/Mot de passe administrateur|Jeton de sécurité/.test((error && error.message) || '')) {
    ADMIN.auth = { checked: true, signedIn: false, configured: true };
  }
}

async function handleSubmit(form) {
  if (form.dataset.form === 'auth') {
    await signIn(form);
    return;
  }

  capture();

  const name = form.dataset.form;
  const endpoint = { component: 'components.php', price: 'prices.php', benchmark: 'benchmarks.php', compat: 'compatibility.php' }[name];
  const editing = formKind[name] && isEditing(formKind[name]) ? ADMIN.editing : null;

  const body = buildBody();
  if (editing) body.id = editing.id;

  await submit(endpoint, body, async () => {
    clearForm(formPrefix[ADMIN.tab]);
    ADMIN.editing = null;
    ADMIN.history = {};
    ADMIN.historyFor = null;
  }, editing ? 'put' : 'post');
}

/**
 * Charge une ligne déjà enregistrée dans le formulaire de gauche, pour la
 * rectifier au lieu d'en créer une nouvelle.
 */
function startEdit(kind, id) {
  capture();

  const rows = kind === 'price' ? ADMIN.lists.prices : ADMIN.lists.benchmarks;
  const row = rows.find((item) => item.id === id);

  if (!row) {
    notify('Cette ligne n\'est plus dans la liste. Clique sur « Actualiser » puis réessaie.');
    return;
  }

  ADMIN.tab = kind === 'price' ? 'prices' : 'benchmarks';
  ADMIN.editing = { kind, id };
  ADMIN.error = null;

  if (kind === 'price') {
    Object.assign(ADMIN.values, {
      'p.component_id': String(row.componentId),
      'p.price': String(row.price),
      'p.currency': row.currency,
      'p.verified_at': row.verifiedAt || todayIso(),
      'p.source': row.source || '',
      'p.source_url': row.sourceUrl || '',
    });
  } else {
    Object.assign(ADMIN.values, {
      'b.component_id': String(row.componentId),
      'b.paired_component_id': row.pairedId ? String(row.pairedId) : '',
      'b.game': row.game,
      'b.resolution': row.resolution,
      'b.graphics_settings': row.graphicsSettings,
      'b.fps': String(row.fps),
      'b.source': row.source || '',
      'b.source_url': row.sourceUrl || '',
    });
  }

  render();
  notify('Ligne chargée dans le formulaire à gauche. Corrige, puis clique sur « Mettre à jour ».');
}

/** On revient en mode ajout : le formulaire reprend ses valeurs de départ. */
function cancelEdit() {
  const prefix = isEditing('price') ? 'p.' : 'b.';
  ADMIN.editing = null;
  clearForm(prefix);
  render();
}

async function handleHistory(componentId) {
  ADMIN.historyFor = componentId;

  if (!ADMIN.history[componentId]) {
    try {
      const response = await API.get('prices.php', { component_id: componentId });
      ADMIN.history[componentId] = response.data.prices;
    } catch (error) {
      ADMIN.error = error;
    }
  }

  render();
}
