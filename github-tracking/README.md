# GitHub Tracking

Mesure le temps passé sur chaque pull request GitHub et note les fichiers marqués *Viewed*. Les données peuvent partir dans un repo GitHub à toi (optionnel), où un dashboard peut les lire.

**[➜ Installer](https://raw.githubusercontent.com/nath-meyr/tampermonkey-scripts/main/github-tracking/github-tracking.user.js)** (Tampermonkey requis, voir le [README principal](../README.md))

## Ce que ça mesure

- **Temps actif par PR**, minute par minute. Le temps ne compte que si l'onglet est visible, que la fenêtre a le focus et qu'il y a eu une activité (souris, clavier, défilement) dans la dernière minute. Il est séparé entre *Files changed*, *Commits* et le reste de la PR. Avec plusieurs onglets ouverts, seul celui au premier plan compte.
- **Clics sur *Viewed*** : heure, chemin du fichier, coché ou décoché.

Rien d'autre n'est enregistré : ni le contenu des pages, ni les autres sites.

## Configurer l'envoi (optionnel)

Sans configuration, rien ne part : les mesures restent dans Tampermonkey (30 derniers jours).

1. Choisir un repo qui reçoit les données, de préférence **privé**.
2. Créer un token *fine-grained* sur [github.com/settings/personal-access-tokens/new](https://github.com/settings/personal-access-tokens/new) :
   - accès à **ce seul repo** ;
   - permission **Contents → Read and write**, rien d'autre.
3. Sur une page github.com, menu Tampermonkey :
   - **Configurer le repo** : `owner/nom` ;
   - **Configurer le token** : coller le token.

Le repo et le token restent dans le stockage de Tampermonkey, jamais dans le script.

Le menu Tampermonkey propose aussi **Envoyer maintenant** et **État** (minutes en attente, dernier envoi, dernière erreur).

## Où vont les données

Une fois l'envoi configuré : toutes les 30 minutes, dans `db/vues/AAAA-MM-JJ.json` du repo, par l'API GitHub. Ce qui n'est pas encore parti reste en attente dans Tampermonkey et repart au prochain envoi.

```json
{ "v": 1,
  "m":  { "owner/repo#123|files|14:05": 55 },
  "vf": [ { "id": "…", "k": "owner/repo#123", "t": "14:06", "f": "src/a.php", "v": true } ] }
```

`m` : secondes actives dans chaque minute, par PR et par onglet (`files`, `commits`, `conv`). `vf` : clics *Viewed* (`v` à `null` si l'état n'a pas pu être lu).

## Historique

| Version | Changement |
|---|---|
| 1.1.0 | Repo de destination configurable via le menu ; envoi désactivé tant qu'il n'est pas réglé |
| 1.0.1 | Mises à jour servies par ce repo, dossier `github-tracking/` (avant : gist) |
| 1.0.0 | Temps actif par PR, clics *Viewed*, envoi dans un repo GitHub |
