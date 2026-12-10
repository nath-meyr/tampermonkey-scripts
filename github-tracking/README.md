# GitHub Tracking

Mesure le temps passé sur chaque pull request GitHub et note les fichiers marqués *Viewed*. Les données peuvent partir dans un repo GitHub à toi (optionnel), où un dashboard peut les lire.

**[➜ Installer](https://raw.githubusercontent.com/nath-meyr/tampermonkey-scripts/main/github-tracking/github-tracking.user.js)** (Tampermonkey requis, voir le [README principal](../README.md))

## Ce que ça mesure

- **Temps actif par PR**, minute par minute. Le temps ne compte que si l'onglet est visible, que la fenêtre a le focus et qu'il y a eu une activité (souris, clavier, défilement) dans la dernière minute. Il est séparé entre *Files changed*, *Commits* et le reste de la PR. Avec plusieurs onglets ouverts, seul celui au premier plan compte.
- **Clics sur *Viewed*** : heure, chemin du fichier, coché ou décoché.
- **Option : temps actif sur les pages de PRD** d'un outil interne (chemin `/prd/<uuid>`), mêmes règles, séparé entre la page avant/après (`/v/N/page`), la spec et le plan (`?segment=`) et le reste du dossier. Le numéro et le titre du PRD sont lus sur la page.

Rien d'autre n'est enregistré : ni le contenu des pages, ni les autres sites.

## La bulle

Une petite bulle en bas à gauche de github.com affiche le temps du jour sur la PR ouverte, ou le total du jour ailleurs. Le point est vert quand la mesure tourne, gris en pause. Une pastille orange signale que l'envoi n'est pas configuré ; une rouge, que le dernier envoi a échoué.

Un clic sur la bulle ouvre le panneau (un clic ailleurs ou Échap le referme) : état de la mesure, temps du jour sur cette PR (fichiers, conversation, commits, fichiers marqués *Viewed*), les PR du jour, l'envoi (repo, en attente, dernier envoi, erreur) et les réglages. Glisser la bulle la range sur un des 8 bords ou coins de l'écran ; si elle se perd, le menu Tampermonkey **Remettre la bulle en bas à gauche** la ramène.

## Mesurer aussi un outil de PRD (optionnel)

Le script ne tourne que sur github.com. Pour l'activer sur un outil de PRD interne sans que son adresse soit dans ce repo public : tableau de bord Tampermonkey → ce script → **Réglages** → **Inclusions utilisateur** (*User matches*) → ajouter `https://<adresse-de-l-outil>/*`. Sur ce site, seules les pages `/prd/<uuid>` sont mesurées.

## Configurer l'envoi (optionnel)

Sans configuration, rien ne part : les mesures restent dans Tampermonkey (30 derniers jours).

1. Choisir un repo qui reçoit les données, de préférence **privé**.
2. Dans la bulle, section **Réglages** : écrire le repo (`owner/nom`), puis **Enregistrer**.
3. **Créer un token** ouvre le formulaire de GitHub prérempli : nom, description, propriétaire, 90 jours, **Contents → Read and write**. GitHub coche **All repositories** par défaut : choisir **Only select repositories** et ce seul repo, puis **Generate token**.
4. Coller le token dans la bulle, puis **Enregistrer**. **Envoyer maintenant** vérifie que tout marche.

Le repo et le token restent dans le stockage de Tampermonkey, jamais dans le script. Le token n'est jamais réaffiché ; **Effacer le token** coupe l'envoi.

## Où vont les données

Une fois l'envoi configuré : toutes les 30 minutes (ou tout de suite avec **Envoyer maintenant**), dans `db/vues/AAAA-MM-JJ.json` du repo, par l'API GitHub. Ce qui n'est pas encore parti reste en attente dans Tampermonkey et repart au prochain envoi.

```json
{ "v": 1,
  "m":  { "owner/repo#123|files|14:05": 55 },
  "vf": [ { "id": "…", "k": "owner/repo#123", "t": "14:06", "f": "src/a.php", "v": true } ] }
```

`ti` (PRD seulement) : numéro, titre et adresse du site de chaque PRD vu ce jour-là, clé `omni:<uuid>`. `m` : secondes actives dans chaque minute, par PR et par onglet (`files`, `commits`, `conv`). `vf` : clics *Viewed* (`v` à `null` si l'état n'a pas pu être lu).

## Historique

| Version | Changement |
|---|---|
| 2026.12.1 | Numérotation par date (`AAAA.MM.N`) au lieu de 1.3.0. Aucun changement de fonctionnement |
| 1.3.0 | Option : mesure aussi les pages de PRD (`/prd/<uuid>`) d'un site ajouté dans les *User matches* (avant/après, spec, plan, reste du dossier, avec numéro et titre). Le panneau de la bulle est vraiment caché tant qu'on ne clique pas sur la pastille ; un clic ailleurs ou Échap le referme |
| 1.2.0 | Bulle d'état et de réglages sur github.com à la place des entrées du menu Tampermonkey ; bouton qui ouvre le formulaire de token prérempli |
| 1.1.0 | Repo de destination configurable via le menu ; envoi désactivé tant qu'il n'est pas réglé |
| 1.0.1 | Mises à jour servies par ce repo, dossier `github-tracking/` (avant : gist) |
| 1.0.0 | Temps actif par PR, clics *Viewed*, envoi dans un repo GitHub |
