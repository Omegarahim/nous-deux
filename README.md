# Nous deux

Appli d'organisation à deux, installable sur l'écran d'accueil de l'iPhone (PWA) : accueil, calendrier partagé,
tâches ménagères et tâches récurrentes, import du calendrier iPhone (.ics), notifications push avec pastille.

- Site : `index.html`, `sw.js`, `manifest.webmanifest`, `js/config.js` (URL et clé publique Supabase), `icons/`.
- Base : projet Supabase « Psy-memo » (tables `items`, `couple_*`, `push_*`), voir `supabase/schema.sql`.
- Fonctions : `supabase/functions/nd-join` (accès avec le code du couple + prénom, deux personnes max)
  et `supabase/functions/nd-push` (notifications, déclenchées par la base).

En ligne sur GitHub Pages : https://omegarahim.github.io/nous-deux/
Sur iPhone : ouvrir le lien dans Safari → Partager → « Sur l'écran d'accueil », puis ouvrir l'app depuis l'icône et activer les notifications.

Mise à jour : à chaque modification, augmenter le même numéro dans `version.json` et `APP_VERSION` (index.html) ; l'app se recharge seule.
