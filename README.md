# Tampermonkey scripts

Userscripts pour se faciliter la vie au quotidien. Un dossier par outil, avec son propre README.

## Installer

1. Installer l'extension [Tampermonkey](https://www.tampermonkey.net).
   Sur Chrome : `chrome://extensions` → Tampermonkey → *Détails* → activer *Autoriser les scripts utilisateur*.
2. Cliquer sur le lien *Installer* de l'outil voulu ci-dessous, puis sur **Installer** dans Tampermonkey.

Les mises à jour arrivent toutes seules (ou tout de suite via Tampermonkey → *Rechercher des mises à jour*).

## Outils

| Outil | Description | Installer |
|---|---|---|
| [PR Review Filter](pr-review-filter/) | Filtre les fichiers des PR GitHub par catégorie et sous-catégorie, et les marque comme *Viewed* en un clic. | [Installer](https://raw.githubusercontent.com/nath-meyr/tampermonkey-scripts/main/pr-review-filter/pr-review-filter.user.js) |
| [Officient – congés en jours](officient-jours/) | Affiche les soldes de congés Officient en jours (7 h 36 par jour), et le solde après la demande en cours. | [Installer](https://raw.githubusercontent.com/nath-meyr/tampermonkey-scripts/main/officient-jours/officient-jours.user.js) |

## Contribuer

Les suggestions et PR sont les bienvenues. `main` est protégée : toute modification passe par une pull request relue.

Pense à **incrémenter `@version`** dans l'en-tête du script : sans nouvelle version, Tampermonkey ne propose pas la mise à jour. Les versions suivent la date, `AAAA.MM.N` : année, mois, puis numéro de la publication dans le mois (`2026.12.1`, `2026.12.2`, puis `2027.1.1` en janvier).
