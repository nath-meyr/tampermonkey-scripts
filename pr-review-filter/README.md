# PR Review Filter

Bulle flottante sur l'onglet *Files changed* des pull requests GitHub, pour relire une grosse PR par morceaux.

**[➜ Installer](https://raw.githubusercontent.com/nath-meyr/tampermonkey-scripts/main/pr-review-filter/pr-review-filter.user.js)** (Tampermonkey requis, voir le [README principal](../README.md))

![Filtre Code › Repository sur une PR : seuls les 4 fichiers Repository restent affichés](screenshot.png)

## Ce que ça fait

- **Filtre les fichiers par catégorie** : Code, Tests, Docs, Config. Le diff et l'arbre des fichiers n'affichent que la catégorie choisie.
- **Sous-catégories** : sous une catégorie, des pastilles affinent le filtre (Code › UseCase, Mapper, Repository…). Un fichier est gardé s'il correspond à la catégorie **ET** à la sous-catégorie.
- **Tout marquer vu** : un clic coche *Viewed* sur tous les fichiers du groupe affiché (ou les décoche). Sur une grosse PR, où GitHub n'affiche pas tous les fichiers d'un coup, les fichiers sont marqués directement auprès de GitHub puis la page se recharge.
- **Mises à jour** : une fois par heure, la bulle compare sa version à celle du repo. Si une nouvelle version existe, une pastille orange apparaît sur la bulle et le panneau affiche « Mise à jour disponible » : cliquer dessus ouvre Tampermonkey pour l'installer, puis recharger la page. En bas du panneau, *Vérifier les mises à jour* lance la comparaison tout de suite.
- **Grosses PR** : les compteurs et le filtre portent sur tous les fichiers de la PR, même ceux que GitHub n'a pas encore chargés.
- **Couleurs** : chaque fichier est surligné de la couleur de sa catégorie (désactivable).
- **Déplaçable** : glisser la bulle vers l'un des 8 bords ou coins de l'écran ; la position est mémorisée.

## Configurer

Cliquer sur ⚙️ dans le panneau. Chaque catégorie et sous-catégorie a un nom et un motif :

| Motif | Signification |
|---|---|
| `*.md` | joker, testé sur le nom du fichier |
| `tests/*` | joker avec `/`, testé sur le chemin complet |
| `mapper` | sans `*` ni `/` : le chemin contient ce mot (sans tenir compte des majuscules) |
| `!*.spec.*` | exclut ce qui correspond |
| `/Repo(sitory)?/` | expression régulière |

Plusieurs motifs se séparent par des virgules. Les réglages sont enregistrés dans le navigateur (localStorage de github.com).

## Historique

| Version | Changement |
|---|---|
| 4.6 | Alerte de mise à jour dans la bulle, bouton *Vérifier les mises à jour* |
| 4.5 | Grosses PR : compte et filtre tous les fichiers malgré le chargement progressif de GitHub, « Tout marquer vu » marche sur les fichiers pas encore chargés |
| 4.4 | Mises à jour servies par ce repo, dossier `pr-review-filter/` (avant : gist) |
| 4.2 | Sous-catégories (filtre ET) |
| 4.1 | Bulle déplaçable sur 8 positions |
| 4.0 | Catégories configurables, tout marquer vu |
