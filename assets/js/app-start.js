/** Module BuildWise extrait de app.js sans changement de logique. */

/* ---------------------------------------------------------------------- */
/*  Démarrage                                                              */
/* ---------------------------------------------------------------------- */

function showStartupError(error) {
  const root = document.getElementById('app');
  if (!root) return;

  const message = error?.message || 'Erreur inconnue pendant le démarrage.';
  const screen = document.createElement('main');
  screen.className = 'boot';
  const heading = document.createElement('h1');
  heading.textContent = 'BuildWise — démarrage interrompu';
  const detail = document.createElement('p');
  detail.textContent = message;
  const advice = document.createElement('small');
  advice.textContent = 'Le site a rencontré une erreur JavaScript. Les données MySQL ne sont pas modifiées.';
  screen.append(heading, detail, advice);
  root.replaceChildren(screen);
}

async function boot() {
  try {
    render();

    let ok = false;
    try {
      ok = await DB.load();
    } catch (error) {
      DB.status = 'hors-ligne';
      DB.error = error;
    }

    booted = true;

    if (ok) {
      try {
        autofillPrices();
      } catch (error) {
        console.error('BuildWise: remplissage des prix impossible', error);
      }
    }

    try {
      render();
    } catch (error) {
      console.error('BuildWise: affichage impossible', error);
      showStartupError(error);
      return;
    }

    if (!ok) {
      notify(DB.error?.message || 'La base de données est injoignable.');
    }
  } catch (error) {
    console.error('BuildWise: erreur au démarrage', error);
    showStartupError(error);
  }
}

boot();
