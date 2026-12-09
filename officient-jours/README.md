# Officient – budget en jours

Sur le calendrier d'[Officient Self-Service](https://selfservice.officient.io/daysoff), le budget de congés est affiché en heures (`3h48min Restant(s)`). Ce script ajoute l'équivalent en jours juste devant.

**[➜ Installer](https://raw.githubusercontent.com/nath-meyr/tampermonkey-scripts/main/officient-jours/officient-jours.user.js)** (Tampermonkey requis, voir le [README principal](../README.md))

## Ce que ça fait

- **Convertit en jours** le solde total et chaque ligne du détail (jour férié de remplacement, congé légal, congé extra-légal) : `0,5 jour(s) | 3h48min Restant(s)`.
- **Une journée = 7 h 36** (38 h / 5), arrondi à 2 décimales.
- **Soldes négatifs** gérés (`-2h30min` → `-0,33 jour(s)`). Les budgets « Illimité » ne sont pas touchés.
- **Léger** : le calcul ne tourne que quand la page change, pas en boucle. Le texte d'Officient n'est pas modifié, le nombre de jours est ajouté à côté.

## Utiliser

Ouvrir le calendrier, cliquer sur **Mon budget de congés**, puis sur *Afficher les détails* pour voir le détail par type. Il n'y a rien à configurer.

Pas de capture d'écran : la page n'est accessible qu'une fois connecté et affiche des données personnelles.

## Historique

| Version | Changement |
|---|---|
| 1.0 | Arrive dans ce repo. Corrige `NaN jour(s)` (Officient écrit maintenant « Restant » avec une majuscule), repère les durées par leur texte au lieu de sélecteurs CSS fragiles, ajoute les jours à côté du texte au lieu de le réécrire, ne tourne plus toutes les 100 ms, gère les soldes négatifs et les durées sans heures, arrondit à 2 décimales |
| 0.3 | Version d'origine, installée à la main |
