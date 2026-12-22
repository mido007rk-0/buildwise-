/** Écouteurs d’événements de l’administration BuildWise. */

function wire() {
  const root = document.getElementById('admin');

  root.addEventListener('submit', (event) => {
    event.preventDefault();
    const form = event.target.closest('form[data-form]');
    if (form) handleSubmit(form);
  });

  root.addEventListener('click', async (event) => {
    if (event.target.closest('[data-logout]')) {
      await signOut();
      return;
    }

    const tab = event.target.closest('[data-tab]');
    if (tab) {
      capture();
      ADMIN.tab = tab.dataset.tab;
      ADMIN.error = null;
      ADMIN.loaded = false;
      ADMIN.historyFor = null;
      // Changer d'onglet abandonne la rectification en cours : le formulaire
      // de l'onglet suivant n'a rien à voir avec la ligne chargée.
      ADMIN.editing = null;
      render();
      await refresh();
      return;
    }

    if (event.target.closest('[data-cancel-edit]')) {
      cancelEdit();
      return;
    }

    const edit = event.target.closest('[data-edit]');
    if (edit) {
      const [kind, id] = edit.dataset.edit.split(':');
      startEdit(kind, Number(id));
      return;
    }

    if (event.target.closest('[data-refresh]')) {
      ADMIN.loaded = false;
      ADMIN.editing = null;
      render();
      await refresh();
      return;
    }

    const history = event.target.closest('[data-history]');
    if (history) {
      await handleHistory(Number(history.dataset.history));
      return;
    }

    const del = event.target.closest('[data-del]');
    if (del) {
      if (!window.confirm(del.dataset.confirm || 'Supprimer cette ligne de la base ?')) return;
      const [endpoint, id] = del.dataset.del.split(':');
      await remove(endpoint, Number(id));
    }
  });

  // Garder la saisie entre deux dessins d'écran, et redessiner quand la
  // famille change (les champs techniques dépendent d'elle).
  root.addEventListener('input', capture);
  root.addEventListener('change', (event) => {
    capture();
    if (event.target.dataset.field === 'c.category') render();

    // La liste des « autres pièces du test » dépend de la famille du composant
    // mesuré : changer ce choix redessine le second menu, et une association
    // qui ne correspond plus (un processeur associé à un processeur) est
    // retirée du formulaire au lieu d'être envoyée à PHP pour se faire refuser.
    if (event.target.dataset.field === 'b.component_id') {
      const allowed = pairedFamilies(measuredBenchmarkId());
      const current = val('b.paired_component_id');
      const piece = ADMIN.components.find((c) => String(c.id) === String(current));
      if (current && (!piece || (allowed && !allowed.includes(piece.category)))) {
        delete ADMIN.values['b.paired_component_id'];
      }
      render();
    }
  });
}
