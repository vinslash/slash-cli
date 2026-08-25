# slash-cli

Outillage CLI des rôles de cycle de l'équipe dev slash-interim.

## À quoi ça sert

L'équipe a formalisé six rôles tournants, documentés dans Notion
(« Gestion du Run — les rôles de cycle »). Plusieurs fiches demandent une veille
chiffrée que les interfaces natives ne savent pas restituer : la fiche du **Goal
volant** attend « aucune PR bloquée plus de 24 h faute de relecteur », or GitHub ne
propose aucun filtre « en attente de review depuis plus de X heures ». Il faut
ouvrir les PR une par une pour le savoir — donc on ne le fait pas.

Ce dépôt héberge les commandes qui répondent à ces questions, partagées et
maintenues en équipe plutôt que réécrites dans le coin de chacun.

| Rôle | Ce qu'il doit surveiller | Aujourd'hui |
| --- | --- | --- |
| Goal volant | PR en attente de review depuis plus de 24 h ; incidents sans preneur | `pr stale` ✅ · incidents ❌ |
| Dev Plateforme | alertes Sentry non triées, passe Dependabot | ❌ |
| Dev Customer value | incidents produit tracés, tickets CV du cycle | ❌ |
| Reviewer attitré | PR qui traînent sur *son* projet | partiel : `pr stale --repo`, pas encore de vue par projet |

**Livré en V1 : `slash pr stale` uniquement.** Le reste de la table dit l'intention,
pas l'état du code. Les commandes sont organisées par objet (`pr`, plus tard
`sentry`, `incident`, `ticket`) et les vues par rôle agrègent ces commandes au lieu
de les dupliquer — un même objet intéresse plusieurs rôles avec des filtres
différents.

## Installation

```bash
git clone git@github.com:vinslash/slash-cli.git
cd slash-cli
./install.sh
```

> Le dépôt vit pour l'instant sur un compte personnel, le temps d'éprouver l'outil.
> Il rejoindra l'organisation `slash-interim` quand l'équipe s'en servira — pense à
> mettre l'URL ci-dessus à jour à ce moment-là.

`install.sh` vérifie les prérequis (Node >= 24, `git`, `gh` authentifié) et pose un
symlink `slash` dans `~/.local/bin`. Il n'utilise jamais `sudo` et n'écrit pas dans
ton `.zshrc` : s'il faut compléter le `PATH`, il affiche la ligne à copier.
`./install.sh --dry-run` montre ce qu'il ferait sans rien modifier, et
`SLASH_BIN_DIR=~/bin ./install.sh` choisit un autre répertoire.

**Si `slash` ne lance pas la CLI après installation**, c'est probablement qu'un
alias ou une fonction de shell porte déjà ce nom — ils ont la priorité sur le
`PATH`, donc le symlink est masqué sans aucun message d'erreur. Pour le vérifier :

```bash
type slash          # bash
whence -v slash     # zsh
```

Si la réponse n'est pas le chemin du symlink, renomme ton alias : la CLI s'appelle
`slash` pour toute l'équipe, autant que ce soit le même nom partout.

**Mise à jour :**

```bash
git pull
```

Rien d'autre. Pas de `npm install`, pas de build, pas de réinstallation — c'est
contre-intuitif, alors autant l'écrire noir sur blanc. Le dépôt n'a **aucune
dépendance** et il n'existe pas de `node_modules` : Node 24 exécute les fichiers
`.ts` directement (type stripping natif), `fetch` est native et le jeton GitHub
vient de `gh auth token`. Le symlink pointe sur les sources ; les tirer suffit.

## Utilisation

```bash
slash pr stale [--hours 24] [--repo <nom>] [--all] [--reviewer @me|<login>] [--json]
slash role volant
slash doctor
```

Par défaut, `pr stale` ne scanne que le repo `slash-interim`.

```console
$ slash pr stale
Périmètre : slash-interim/slash-interim · 25 PR ouvertes examinées · seuil 24 h

2 PR en attente de relecture depuis plus de 24 h
PR                  Attente  Auteur        Relecteurs          Titre
─────────────────  ────────  ────────────  ──────────────────  ──────────────────────────
slash-interim#914  4 j 21 h  Julien-slash  Florian-Vander-Put  SLI-8695: yarn checkTs é…
slash-interim#892  3 j 22 h  jolyj         Milredel            SLI-8641: Supprimer enti…

12 PR sans aucun relecteur sollicité — à assigner, pas à relancer
PR                   Attente  Auteur      Relecteurs  Titre
─────────────────  ─────────  ──────────  ──────────  ──────────────────────────
slash-interim#517  55 j 18 h  Milredel    —           SLI-7775: Rate-limit des …
slash-interim#793   22 j 3 h  dependabot  —           Bump brace-expansion from…
…
```

**La colonne `PR` est cliquable** (cmd-clic, ou clic selon le terminal) : elle pointe
sur la pull request. Ça marche dans les terminaux qui gèrent les hyperliens OSC 8 —
VS Code, iTerm2, WezTerm, Kitty, Ghostty. Le Terminal.app d'Apple ne les gère pas :
le texte s'y affiche normalement, simplement sans lien.

Quand la sortie n'est pas un terminal — redirection, `NO_COLOR` — aucun code
d'échappement n'est émis et les URL sont listées en clair sous le tableau, pour que
l'information ne soit jamais perdue.

Les deux tableaux répondent à deux gestes différents : relancer un relecteur pour le
premier, assigner quelqu'un pour le second. C'est ce qui garde les montées de version
automatiques hors de la liste des vrais retards.

Quelques usages courants :

```bash
slash pr stale --hours 4              # avant le daily, pour anticiper
slash pr stale --reviewer @me         # « qu'est-ce qu'on attend de moi ? »
slash pr stale --all                  # toute l'org, pas seulement slash-interim
slash role volant                     # la vue agrégée du rôle
```

`--json` rend la sortie composable :

```bash
slash pr stale --json | jq '.[].url'
```

## Configuration

Cinq niveaux, du moins au plus prioritaire :

1. les défauts du code ;
2. `slash.config.json` — la config d'**équipe**, versionnée dans ce dépôt ;
3. `~/.config/slash-cli/config.json` — les préférences **personnelles**, hors dépôt ;
4. les variables d'environnement `SLASH_*` ;
5. les flags de la ligne de commande.

Le fichier d'équipe se modifie en PR, comme le reste. Le fichier personnel a la
même forme et n'a besoin de contenir que les clés qu'on veut surcharger : mets-y
tes préférences, jamais un réglage qui concerne toute l'équipe.

| Clé | Rôle | Défaut | Variable | Flag |
| --- | --- | --- | --- | --- |
| `org` | organisation GitHub scannée quand on étend à tous les repos | `slash-interim` | `SLASH_ORG` | — |
| `defaultRepo` | le seul repo scanné par défaut | `slash-interim` | `SLASH_DEFAULT_REPO` | `--repo` |
| `staleHours` | seuil d'attente, en heures, au-delà duquel une PR est signalée | `24` | `SLASH_STALE_HOURS` | `--hours` |
| `allRepos` | scanner toute l'org plutôt que le seul `defaultRepo` | `false` | `SLASH_ALL_REPOS` | `--all` |
| `projects` | mapping nom de projet → liste de repos | `{}` | `SLASH_PROJECTS` | — |

Deux variables ne correspondent à aucune clé de configuration :

| Variable | Effet |
| --- | --- |
| `SLASH_DEBUG=1` | trace les requêtes GitHub sur stderr, en-tête d'autorisation masqué |
| `SLASH_BIN_DIR` | répertoire où `install.sh` pose le symlink (défaut `~/.local/bin`) |

`projects` est volontairement vide : le JSON n'accepte pas de commentaires, et la
clé n'a pas encore de consommateur. Elle est là pour la vue du **Reviewer attitré**,
qui doit pouvoir demander « les PR de mon projet » sans énumérer des repos à la
main — un projet s'étalant souvent sur plusieurs repos (back, front, mobile). Le
jour où cette vue existe, on la remplira ici, en équipe.

Aucun secret ne se configure : l'authentification est déléguée à `gh auth token`.
Si `slash` se plaint de GitHub, `slash doctor` puis `gh auth status`.

## Comment `pr stale` décide

C'est la partie du README qui compte : la valeur de l'outil tient entièrement à la
fiabilité de cette liste. Un faux positif est plus grave qu'un oubli — si le Goal
volant relance un collègue pour rien, il arrête de se servir de la commande.

**L'attente ne se compte pas depuis l'ouverture de la PR.** Elle se compte depuis
le plus récent de ces trois instants :

- le passage de brouillon à *ready for review* ;
- la dernière review demandée ;
- le dernier push postérieur à la dernière review soumise.

Pourquoi : une PR ouverte il y a trois semaines, relue, corrigée et re-soumise ce
matin n'est pas en retard — elle attend depuis quatre heures. Compter depuis
`createdAt`, comme le fait n'importe quelle recherche GitHub, remplit la liste de
PR qui ne bloquent personne. Symétriquement, un push qui suit une review remet le
compteur à zéro : c'est bien un nouveau tour d'attente qui commence.

Chaque PR reçoit ensuite l'un de ces trois verdicts :

| Verdict | Situation | Ce qu'il faut faire |
| --- | --- | --- |
| `waiting` | des relecteurs sont sollicités, aucun n'a relu depuis que la PR attend | relancer un relecteur — c'est le retard au sens de la fiche du Goal volant |
| `orphan` | personne n'a été sollicité | assigner quelqu'un : ce n'est pas un relecteur en retard, c'est un oubli d'assignation. Tous les bumps dependabot tombent ici |
| `reviewed` | quelqu'un a relu depuis la dernière sollicitation | rien : la balle est dans le camp de l'auteur, donc masqué |

Deux verdicts actionnables au lieu d’un booléen « en retard », parce qu’ils appellent deux
gestes différents. Les brouillons sont exclus.

## Contribuer

**L'invariant : zéro dépendance.** Ni production, ni développement. Ce n'est pas un
exercice de style : c'est ce qui fait qu'installer et mettre à jour l'outil sur huit
postes coûte `git clone` puis `git pull`. Une seule dépendance ajoute un
`npm install` à chaque `git pull`, un `node_modules` à ne pas oublier, un lockfile à
tenir, et l'outil cesse d'être tenu à jour par tout le monde. N'en ajoute pas sans
arbitrage explicite en équipe.

Ce que ça implique — le type stripping de Node 24 efface les types, il ne les
compile pas :

- imports **avec** l'extension : `import { x } from './y.ts'` ;
- `import type { T }` pour tout ce qui n'existe qu'à la compilation ;
- pas d'`enum` (utilise une union de littéraux), pas de `namespace` ;
- pas de paramètres-propriétés (`constructor(private x: T)`) : déclare le champ.

Le reste des règles :

- `src/domain/` reste **pur** : aucune I/O, aucun réseau, aucune lecture d'horloge
  implicite. C'est ce qui rend les règles métier testables sur les fixtures de
  `test/fixtures/` et relisables sans dérouler un appel GitHub dans sa tête. Les
  appels réseau vivent dans `src/sources/`, le rendu dans `src/output/`.
- Les tests : `npm test`. Pas de framework, `node:test` et `node:assert` suffisent.
  Attention, `node --test test/` **ne marche pas** : Node traite le dossier comme un
  fichier de test. Le script utilise le glob `"test/**/*.test.ts"`.
- `test/invariants.test.ts` vérifie le dépôt lui-même : dépendances vides, syntaxe
  effaçable, imports avec extension, domaine pur, et **cohérence entre le code et ce
  README** — une option ou une variable `SLASH_*` non documentée fait échouer les
  tests. Si l'un de ces tests te gêne, c'est un invariant que tu es en train de
  casser : arbitre-le, ne le neutralise pas.
- Le type-check : `npm run typecheck`. Il installe TypeScript avec `--no-save`, donc
  sans toucher à `package.json` — `node_modules` est dans `.gitignore`. Sans ça, les
  garde-fous `erasableSyntaxOnly` et `verbatimModuleSyntax` du `tsconfig.json` ne
  s'exécutent jamais et ne protègent rien.
- **Ajouter une commande** = une entrée dans la table déclarative de `src/cli.ts`
  + un module dans `src/commands/`. Si tu touches au routage lui-même, c'est
  probablement que la table manque de quelque chose.
- **Commandes par objet, vues par rôle.** Une commande nomme ce qu'elle regarde
  (`pr stale`), pas qui la lance. Les rôles bougent à chaque cycle, les objets non.
  `slash role volant` compose des commandes existantes, il ne réimplémente rien.
- Toute commande expose `--json`, pour rester composable avec `jq` et appelable
  depuis un skill Claude Code.
- Aucune référence à un poste, un utilisateur ou une config personnelle dans le
  dépôt. Il tourne sur macOS et sur Linux.

## Limite connue à assumer

Par défaut, `pr stale` ne scanne **que** le repo `slash-interim`. Les PR en retard
des autres repos de l'org — `wtkit` en a — ne remontent pas. C'est un arbitrage :
scanner toute l'org multiplie le coût de l'appel et remonte du bruit (repos
dormants, forks, bumps automatiques) là où l'essentiel de l'activité de review se
concentre sur un seul dépôt.

Donc `slash pr stale` seul ne suffit pas à affirmer « aucune PR bloquée plus de
24 h » à l'échelle de l'org. Pour ça :

```bash
slash pr stale --all
```

Si l'équipe décide que le défaut doit changer, c'est une ligne dans
`slash.config.json` (`allRepos: true`), pas un changement de code.
