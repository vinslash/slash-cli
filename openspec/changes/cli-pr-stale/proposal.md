## Why

La fiche Notion du **🪂 Goal volant** fixe comme attendu de fin de cycle : « aucune PR n'est
restée bloquée plus de 24 h faute de relecteur », et lui donne pour mission n° 4 de « checker
les PR : venir en soutien sur les reviews des autres développeurs qui prennent plus de 24 h ».
L'interface GitHub ne sait pas produire ce filtre : les instants de demande de review ne sont
pas des champs recherchables, et `is:open updated:<...>` ne distingue pas une PR relancée
d'une PR abandonnée. Aujourd'hui le titulaire du rôle fait cette passe à l'œil, PR par PR.

Ce change livre la première commande de `slash-cli` et, avec elle, le socle sur lequel les
besoins des cinq autres fiches de rôle viendront se brancher.

## What Changes

- Nouveau dépôt outillé : une CLI `slash` installable sur macOS et Linux, sans build ni
  dépendance, mise à jour par `git pull`.
- Nouvelle commande `slash pr stale` : les PR en attente de relecture au-delà d'un seuil
  (24 h par défaut), avec `--repo`, `--all`, `--hours`, `--reviewer`, `--json`.
- Nouvelle commande `slash role volant` : vue agrégée du rôle. Elle ne rend que le volet PR
  en V1 et annonce explicitement les volets non encore outillés, plutôt que de laisser croire
  à une couverture complète.
- Nouvelle commande `slash doctor` : diagnostic de l'environnement (Node, `gh`, jeton, config).
- Convention d'organisation posée pour la suite : **les commandes sont nommées par objet**
  (`pr`, `sentry`, `incident`, `ticket`), **les rôles sont des vues qui agrègent**. Un même
  objet est regardé par plusieurs rôles avec des filtres différents — les PR concernent le
  Goal volant *et* le Reviewer attitré — donc une hiérarchie par rôle dupliquerait le code.

## Capabilities

### New Capabilities

- `pr-review-wait`: déterminer depuis quand une pull request attend une relecture, et
  qualifier cette attente (`waiting`, `orphan`, `reviewed`). C'est la règle métier, pure et
  testée sur des captures réelles de l'org.
- `pr-stale-command`: la commande `slash pr stale` — périmètre scanné, filtres, tri, formats
  de sortie humain et JSON.
- `cli-foundation`: le socle partagé par toutes les commandes futures — dispatcher et
  parseur d'arguments, chargement de configuration à plusieurs niveaux, rendu tabulaire et
  JSON, codes de sortie, `slash doctor`.
- `role-view`: la notion de vue par rôle qui agrège des commandes par objet, et la façon
  d'annoncer un volet non encore outillé.

### Modified Capabilities

Aucune : premier change du dépôt.

## Impact

- **Dépôt** : création de `bin/`, `src/`, `test/`, `install.sh`, `slash.config.json`.
- **Dépendances** : aucune, et c'est un invariant à défendre. Node 24 exécute le TypeScript
  sans transpilation, `node --test` fournit le runner de tests, `fetch` est native. C'est ce
  qui réduit l'installation à un clone et un symlink sur 8 postes, et la mise à jour à un
  `git pull` — sans quoi l'outil ne serait pas adopté.
- **Systèmes externes** : API GitHub GraphQL en lecture seule. Aucun secret dans le dépôt :
  le jeton vient de `gh auth token`, chaque membre de l'équipe étant déjà authentifié.
- **Portabilité** : macOS et Linux. Interdit de dépendre de `date -d` (GNU) ou `date -j`
  (BSD), ni de bash > 3.2 — macOS livre bash 3.2.57.

### Limites assumées

- **Le périmètre par défaut est le seul repo `slash-interim`.** Les PR humaines en retard des
  autres repos de l'org ne remontent pas sans `--all` — `wtkit` en avait deux au moment du
  cadrage, avec deux relecteurs sollicités chacune et 4 jours d'attente. Décision prise en
  connaissance de cause ; à rediscuter si le cas se reproduit ailleurs.
- **Les incidents Slack et les tickets Linear ne sont pas outillés en V1.** Les volets
  « aucun incident sans preneur » du Goal volant, les objectifs Sentry et Dependabot du dev
  Plateforme, et le suivi des tickets du dev Customer value restent manuels.
- **Les règles de rotation ne sont pas outillables du tout aujourd'hui** : « 0 développeur
  sans rôle de Run ou d'Idle time sur un trimestre » et « 0 développeur plus de 3 fois sur
  un même rôle » supposent une donnée d'affectation des rôles par cycle qui n'existe dans
  aucun système. Il faudra la créer avant d'espérer les vérifier.
- **Pas de détection des reviews faites hors GitHub** (en direct, en visio). Une PR relue
  de vive voix mais non approuvée dans l'interface remontera comme en attente.
