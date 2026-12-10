# Officient – congés en jours

Sur [Officient Self-Service](https://selfservice.officient.io/daysoff), les soldes de congés sont affichés en heures (`3h48min Restant(s)`). Ce script ajoute l'équivalent en jours, et dans le formulaire de demande, le solde qu'il restera après la demande.

**[➜ Installer](https://raw.githubusercontent.com/nath-meyr/tampermonkey-scripts/main/officient-jours/officient-jours.user.js)** (Tampermonkey requis, voir le [README principal](../README.md))

## Ce que ça fait

- **Soldes en jours** partout où Officient affiche « … Restant(s) » : *Mon budget de congés* et son détail, la liste des types dans le formulaire de demande, et la page d'un membre de l'équipe (*Collègues* → un nom). Exemple : `0,5 jour(s) | 3h48min Restant(s)`.
- **Formulaire de demande** : sous *Quand ?*, la durée de la demande et le solde après, en jours et en heures, en rouge si le solde devient négatif :
  ```
  Demande : 3 jour(s) (22h48)
  Après la demande : -2,5 jour(s) (-19h)
  ```
  La durée est celle qu'Officient calcule pour la demande (journée entière, demi-journée ou heures choisies), lue dans sa propre requête de calcul du budget.
- **Une journée = 7 h 36** (38 h / 5), arrondi à 2 décimales. Soldes négatifs gérés, budgets « Illimité » laissés tels quels.
- **Ne disparaît pas** : le script ne modifie pas le texte d'Officient et n'ajoute aucun élément dans la page. Il pose un attribut sur l'élément et l'affichage se fait en CSS, ce qui résiste aux rafraîchissements de l'application. Il ne travaille que quand la page change.

## Utiliser

Rien à configurer. Ouvrir le calendrier et cliquer sur **Mon budget de congés** (puis *Afficher les détails*), ou sélectionner des jours puis **Ajouter** pour voir le solde après la demande.

Pas de capture d'écran : la page n'est accessible qu'une fois connecté et affiche des données personnelles.

## Historique

| Version | Changement |
|---|---|
| 2026.12.1 | Numérotation par date (`AAAA.MM.N`) au lieu de 1.1. Aucun changement de fonctionnement |
| 1.1 | Solde après la demande dans le formulaire, jours sur la page d'un membre de l'équipe et dans la liste des types du formulaire. Affichage par attribut + CSS au lieu d'un élément ajouté, pour qu'il ne disparaisse pas quand la page se redessine |
| 1.0 | Arrive dans ce repo. Corrige `NaN jour(s)` (Officient écrit maintenant « Restant » avec une majuscule), repère les durées par leur texte au lieu de sélecteurs CSS fragiles, ne réécrit plus le texte d'Officient, ne tourne plus toutes les 100 ms, gère les soldes négatifs et les durées sans heures, arrondit à 2 décimales |
| 0.3 | Version d'origine, installée à la main |
