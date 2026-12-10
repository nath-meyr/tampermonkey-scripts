# PR Review Filter

Bulle flottante sur l'onglet *Files changed* des pull requests GitHub, pour relire une grosse PR par morceaux.

**[➜ Installer](https://raw.githubusercontent.com/nath-meyr/tampermonkey-scripts/main/pr-review-filter/pr-review-filter.user.js)** (Tampermonkey requis, voir le [README principal](../README.md))

![Filtre Code › Repository sur une PR : seuls les 4 fichiers Repository restent affichés, avec les bandes de couleur de Code et de Repository](screenshot.png)

## Ce que ça fait

- **Filtre les fichiers par catégorie** : Code, Tests, Docs, Config. Le diff et l'arbre des fichiers n'affichent que la catégorie choisie.
- **Sous-catégories** : sous la catégorie choisie, une ligne par sous-catégorie (Code › UseCase, Mapper, Repository…) avec ses compteurs et son propre « Tout marquer vu ». Un fichier en fait partie s'il correspond à la catégorie **ET** à la sous-catégorie. Cliquer une sous-catégorie filtre dessus, la recliquer revient à toute la catégorie.
- **Filtre vide** : si la catégorie ou la sous-catégorie choisie n'a aucun fichier dans la PR, le filtre s'élargit (à la catégorie, ou à tous les fichiers) et le panneau l'indique. Le choix reste enregistré pour les PR suivantes.
- **Catégories par repo** : dans ⚙️, l'option *Propres à ce repo* donne à un repo ses propres catégories (TS, PHP, Rust… n'ont pas les mêmes motifs). Les autres repos gardent les catégories communes. Le panneau indique lesquelles sont utilisées.
- **Tout marquer vu** : un clic coche *Viewed* sur tous les fichiers du groupe affiché (ou les décoche). Sur une grosse PR, où GitHub n'affiche pas tous les fichiers d'un coup, les fichiers sont marqués directement auprès de GitHub puis la page se recharge.
- **Mises à jour** : une fois par heure, la bulle compare sa version à celle du repo. Si une nouvelle version existe, une pastille orange apparaît sur la bulle et le panneau affiche « Mise à jour disponible » : cliquer dessus ouvre Tampermonkey pour l'installer, puis recharger la page. En bas du panneau, *Vérifier les mises à jour* lance la comparaison tout de suite.
- **Grosses PR** : les compteurs et le filtre portent sur tous les fichiers de la PR, même ceux que GitHub n'a pas encore chargés.
- **Couleurs** : chaque fichier a une bande de la couleur de sa catégorie, et une deuxième bande s'il est aussi dans une sous-catégorie (désactivable). Dans ⚙️, cliquer la pastille d'une sous-catégorie change sa couleur.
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

Plusieurs motifs se séparent par des virgules. Le bouton *Propres à ce repo* en haut des réglages choisit si l'on modifie les catégories communes ou celles du repo de la PR ouverte. Les réglages sont enregistrés dans le navigateur (localStorage de github.com).

## Historique

| Version | Changement |
|---|---|
| 2026.12.1 | Numérotation par date (`AAAA.MM.N`) au lieu de 4.7. Aucun changement de fonctionnement |
| 4.7 | Catégories propres à un repo, une ligne par sous-catégorie avec son « Tout marquer vu », couleur de sous-catégorie (deux bandes), filtre élargi quand il ne garde aucun fichier |
| 4.6 | Alerte de mise à jour dans la bulle, bouton *Vérifier les mises à jour* |
| 4.5 | Grosses PR : compte et filtre tous les fichiers malgré le chargement progressif de GitHub, « Tout marquer vu » marche sur les fichiers pas encore chargés |
| 4.4 | Mises à jour servies par ce repo, dossier `pr-review-filter/` (avant : gist) |
| 4.2 | Sous-catégories (filtre ET) |
| 4.1 | Bulle déplaçable sur 8 positions |
| 4.0 | Catégories configurables, tout marquer vu |
