# `slash role volant`

Tableau de bord du **🪂 Goal volant** pour le cycle en cours.

```bash
slash role volant [--hours <n>] [--all] [--json]
```

## Ce que c'est, et ce que ce n'est pas

Cette commande **n'implémente aucune règle métier** : elle agrège des commandes
organisées par objet. C'est la convention du dépôt — les rôles tournent tous les
quinze jours et se recouvrent sur les mêmes objets, alors qu'un objet est stable. Le
jour où les incidents Slack seront outillés, cette vue appellera la commande
correspondante ; elle ne la réécrira pas.

Concrètement, le volet PR est un appel à [`pr stale`](pr-stale.md) — même règle, même
seuil, même verdicts.

## Une différence d'affichage avec `pr stale`

Les PR d'automates sans relecteur sont **condensées en une ligne** au lieu d'être
détaillées. Douze montées de version noieraient le reste, alors qu'elles relèvent de
la passe Dependabot groupée du dev Plateforme, pas du volant. Les PR humaines sans
relecteur, elles, restent visibles : c'est un oubli d'assignation qui mérite d'être vu.

Pour le détail complet, `slash pr stale`.

## Ce que cette vue ne couvre pas encore

La commande énumère les volets de la fiche qui ne sont pas outillés, et les affiche
comme tels :

| Volet de la fiche | Source à brancher | État |
| --- | --- | --- |
| Missions 1 et 2 — « aucun incident resté sans preneur » | canal Slack Urgence Tech | ❌ |
| Mission 3 — « les projets qui ont demandé du renfort en ont eu » | Linear | ❌ |
| Mission 4 — « aucune PR bloquée plus de 24 h faute de relecteur » | GitHub | ✅ |

Ce n'est pas de la cosmétique : un titulaire de rôle qui prendrait cette vue
partielle pour une vue exhaustive manquerait précisément ce que le rôle existe pour
attraper. Tant qu'un volet est marqué ❌, il se vérifie à la main.

## Un cycle calme n'est pas un échec

Quand rien ne remonte, la commande le dit et sort en succès. La fiche est explicite
sur ce point : « le succès de ce rôle, c'est que l'équipe n'a pas été bloquée — pas la
quantité de tickets que tu as fermés. »
