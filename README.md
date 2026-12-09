# Tampermonkey scripts

Userscripts pour se faciliter la vie au quotidien.

## Installer

1. Installer l'extension [Tampermonkey](https://www.tampermonkey.net).
   Sur Chrome : `chrome://extensions` → Tampermonkey → *Détails* → activer *Autoriser les scripts utilisateur*.
2. Cliquer sur le lien *Installer* du script voulu ci-dessous, puis sur **Installer** dans Tampermonkey.

Les mises à jour arrivent toutes seules (ou tout de suite via Tampermonkey → *Rechercher des mises à jour*).

## Scripts

| Script | Description | Installer |
|---|---|---|
| PR Review Filter | Bulle flottante sur les PR GitHub (*Files changed*) : filtre les fichiers par catégorie et sous-catégorie (Code › UseCase, Mapper, Repository…), les colore, et marque tout un groupe comme *Viewed* en un clic. Déplaçable sur 8 positions, catégories configurables via ⚙️. | [Installer](https://raw.githubusercontent.com/nath-meyr/tampermonkey-scripts/main/pr-review-filter.user.js) |

## Contribuer

Les suggestions et PR sont les bienvenues. `main` est protégée : toute modification passe par une pull request relue.

Pense à **incrémenter `@version`** dans l'en-tête du script : sans nouvelle version, Tampermonkey ne propose pas la mise à jour.
