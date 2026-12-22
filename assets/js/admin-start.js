/** Initialisation de la page d’administration BuildWise. */

const formDefaults = {
  'c.category': 'cpu',
  'p.currency': 'DZD',
  // La date du jour par défaut : on relève presque toujours un prix le jour où
  // on le voit. Le champ reste modifiable pour un relevé plus ancien.
  'p.verified_at': todayIso(),
  'b.resolution': '1080p',
  'b.graphics_settings': 'high',
  'k.compatibility_status': 'unknown',
};

async function boot() {
  ADMIN.values = { ...formDefaults };

  render();
  wire();

  // Première question au serveur : cette fenêtre est-elle déjà connectée ?
  // Un échec ici (login.php absent, base éteinte) laisse la page en lecture.
  try {
    const status = await API.authStatus();
    ADMIN.auth = {
      checked: true,
      signedIn: status.signedIn === true,
      configured: status.configured !== false,
    };
  } catch {
    ADMIN.auth = { checked: true, signedIn: false, configured: true };
  }

  render();
  refresh();
}

boot();
