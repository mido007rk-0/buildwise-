/** Module BuildWise extrait de app.js sans changement de logique. */

/* ---------------------------------------------------------------------- */
/*  Les lectures déclenchées par les pages, sans bloquer l'affichage.      */
/* ---------------------------------------------------------------------- */

/**
 * Les vues sont des fonctions qui renvoient du HTML : elles ne peuvent pas
 * attendre. Elles demandent donc une lecture, affichent ce qu'elles ont déjà
 * (le cache, ou rien), et la page se redessine quand la réponse arrive.
 * `pending` empêche la même lecture de partir deux fois.
 */
const pending = { stats: new Set(), compat: new Set() };

/** Mesures de FPS pour un jeu + une résolution + une qualité. */
function requestBenchmarkStats(conditions) {
  const key = DB.statsKey(conditions);
  if (DB.cachedStats(conditions) || pending.stats.has(key)) return;

  pending.stats.add(key);
  DB.stats(conditions)
    .then(() => {
      if (state.route === 'fps') render();
    })
    .catch((error) => {
      // La page doit expliquer l'échec au lieu de laisser « en cours » :
      // on mémorise une réponse vide dont le message est la cause réelle.
      DB.statsCache[key] = {
        stats: [],
        meta: {
          ...conditions,
          emptyMessage: `La lecture des mesures a échoué : ${error.message}`,
        },
      };
      if (state.route === 'fps') render();
    })
    .finally(() => pending.stats.delete(key));
}

/** Constatations de compatibilité déjà saisies en base pour ces pièces. */
function requestCompatibility(ids) {
  const key = DB.compatKey(ids);
  if (!key || DB.compatCache[key] || pending.compat.has(key)) return;

  pending.compat.add(key);
  DB.compatFor(ids)
    .then(() => {
      DB.compatError = '';
      if (state.route === 'compat') render();
    })
    .catch((error) => {
      DB.compatCache[key] = [];
      DB.compatError = error.message;
      if (state.route === 'compat') render();
    })
    .finally(() => pending.compat.delete(key));
}

/* ---------------------------------------------------------------------- */
/*  Les prix de la base dans le PC Builder.                                */
/* ---------------------------------------------------------------------- */

/**
 * Place le prix connu en base dans le champ de la famille concernée.
 * Un montant déjà présent (saisi à la main ou non) n'est jamais écrasé :
 * « Ne remplace pas les données existantes sans vérifier leur utilité ».
 */
function fillPriceFromDatabase(key) {
  const current = state.build.prices[key];
  const hasValue = current !== '' && current !== null && current !== undefined
    && Number.isFinite(Number(current));
  if (hasValue) return false;

  const price = databasePrice(state.build.parts[key]);
  if (!price) return false;

  state.build.prices[key] = String(price.value);
  state.build.priceOrigin[key] = 'base';
  return true;
}

/** Au démarrage : complète tous les prix que la base connaît vraiment. */
function autofillPrices() {
  const changed = order.map((key) => fillPriceFromDatabase(key)).filter(Boolean).length;
  if (changed) persist();
  return changed;
}

/**
 * Quand on change de pièce dans une famille, le champ prix suit la nouvelle
 * sélection : le montant précédent appartenait à l'autre composant.
 */
function resyncPrice(key) {
  const price = databasePrice(state.build.parts[key]);

  if (price) {
    state.build.prices[key] = String(price.value);
    state.build.priceOrigin[key] = 'base';
    return;
  }

  state.build.prices[key] = '';
  delete state.build.priceOrigin[key];
}
