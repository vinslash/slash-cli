## 1. Socle et contrat

- [x] 1.1 `openspec init` et consignation du change `cli-pr-stale` (proposal, specs, design, tasks)
- [x] 1.2 `src/domain/types.ts` — contrat de données partagé entre sources et domaine
- [x] 1.3 `test/fixtures/prs.json` — capture réelle de 5 PR de l'org couvrant chaque branche
- [x] 1.4 `bin/slash` — lanceur bash 3.2, résolution de symlink sans `readlink -f`, garde sur Node >= 24
- [x] 1.5 `bin/slash` porte le bit d'exécution (`chmod +x`), sans quoi l'install échoue sur tous les postes
- [x] 1.6 `src/cli.ts` — table de commandes déclarative, parseur d'arguments, aide engendrée, refus des options inconnues
- [x] 1.7 `src/config/load.ts` — superposition défauts / équipe / perso / `SLASH_*` / options, avec erreurs nommant fichier et clé
- [x] 1.8 `src/output/table.ts` et `src/output/json.ts` — rendu aligné, couleurs conditionnées à `isTTY` et `NO_COLOR`
- [x] 1.9 `package.json` et `tsconfig.json` — dépendances vides, `erasableSyntaxOnly` en garde-fou

## 2. Source GitHub

- [x] 2.1 `src/sources/github.ts` — requête GraphQL conforme au contrat, périmètres repo et org
- [x] 2.2 Pagination complète, éprouvée avec une taille de page réduite
- [x] 2.3 Jeton obtenu via `gh auth token`, jamais journalisé, jamais présent en erreur
- [x] 2.4 Robustesse : erreurs GraphQL partielles, 401 sans reprise, 403/429/5xx avec retrait exponentiel borné, délai d'attente
- [x] 2.5 Refus de tronquer en silence au plafond de 1000 résultats de la recherche

## 3. Règle métier

- [x] 3.1 `src/domain/reviewWait.ts` — calcul de l'instant d'attente et qualification en trois états
- [x] 3.2 `selectStale` — application du seuil, filtre par relecteur, tri par attente décroissante
- [x] 3.3 `test/domain/reviewWait.test.ts` — 11 tests sur les fixtures réelles, dont le faux positif connu

## 4. Commandes

- [x] 4.1 `src/commands/pr/stale.ts` — câblage source → domaine → rendu, séparation `waiting` / `orphan`, périmètre annoncé
- [x] 4.2 Résolution de `--reviewer @me` vers le compte authentifié
- [x] 4.3 `src/commands/role/volant.ts` — agrégation du volet PR, volets non outillés signalés explicitement
- [x] 4.4 `src/commands/doctor.ts` — Node, `gh`, authentification, config chargée, accès effectif à l'API

## 5. Installation et documentation

- [x] 5.1 `install.sh` — prérequis, symlink sans `sudo`, idempotence, refus de conflit, `PATH` signalé, `--dry-run`
- [x] 5.2 `slash.config.json` — configuration d'équipe versionnée
- [x] 5.3 `README.md` — usage, configuration, règle de décision, invariants pour les contributeurs, limites assumées

## 6. Vérification de bout en bout

- [x] 6.1 `node --test 'test/**/*.test.ts'` intégralement au vert, hors ligne
- [x] 6.2 Noms des variables d'environnement `SLASH_*` cohérents entre `src/config/load.ts` et le README
- [x] 6.3 `slash doctor` sur un poste, et message actionnable quand `gh` n'est pas authentifié
- [x] 6.4 `slash pr stale` sur le périmètre par défaut, recoupé à la main avec l'interface GitHub
- [x] 6.5 `slash pr stale --all` fait apparaître les PR en retard de `wtkit` et aucune montée de version automatique
- [x] 6.6 `slash pr stale --json | jq` — sortie standard composable, messages sur la sortie d'erreur
- [x] 6.7 `slash pr stale --hour 24` refusé avec un code d'erreur d'usage
- [x] 6.8 `./install.sh --dry-run` depuis un clone neuf, sans référence à un poste particulier

## 7. Ergonomie de la sortie

- [x] 7.1 `src/output/table.ts` — hyperliens OSC 8, largeur visible qui les ignore, lien hors rembourrage
- [x] 7.2 `commands/pr/stale.ts` — colonne PR cliquable, liste d'URL repliée quand les liens sont actifs
- [x] 7.3 `test/output/table.test.ts` — alignement, neutralité hors terminal, terminateurs BEL et ST
- [x] 7.4 README — exemple remplacé par la sortie réelle, comportement des liens documenté

## 8. Documentation découpée

- [x] 8.1 `README.md` réduit à la porte d'entrée : à quoi ça sert, installation, liste des commandes, renvois
- [x] 8.2 `docs/pr-stale.md` — options, sortie, règle de décision, hyperliens, limite du périmètre
- [x] 8.3 `docs/role-volant.md` — ce que la vue agrège, ce qu'elle ne couvre pas encore
- [x] 8.4 `docs/configuration.md`, `docs/installation.md`, `docs/contribuer.md`
- [x] 8.5 `CLAUDE.md` réduit aux règles à connaître sans suivre de lien, le reste renvoyé
- [x] 8.6 Contrôles de cohérence étendus à `docs/`, et détection des variables élargie aux lectures via helper
- [x] 8.7 Nouveau contrôle : aucun lien relatif mort dans la documentation
