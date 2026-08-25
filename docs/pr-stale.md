# `slash pr stale`

Les pull requests qui attendent une relecture au-delà d'un seuil.

Répond à la mission n° 4 de la fiche du **🪂 Goal volant** — « checker les PR :
venir en soutien sur les reviews des autres développeurs qui prennent plus de
24 h » — et à son attendu de fin de cycle, « aucune PR bloquée plus de 24 h faute
de relecteur ».

## Usage

```bash
slash pr stale [--hours <n>] [--repo <nom>] [--all] [--reviewer @me|<login>] [--json]
```

| Option | Effet |
| --- | --- |
| `--hours <n>` | seuil d'attente en heures (défaut : `staleHours`, soit 24) |
| `--repo <nom>` | scanne ce dépôt de l'organisation au lieu du dépôt par défaut |
| `--all` | scanne tous les dépôts non archivés de l'organisation |
| `--reviewer @me\|<login>` | ne garde que les PR dont ce login est relecteur sollicité |
| `--json` | sortie JSON sur stdout, messages sur stderr |

Quelques usages courants :

```bash
slash pr stale --hours 4              # avant le daily, pour anticiper
slash pr stale --reviewer @me         # « qu'est-ce qu'on attend de moi ? »
slash pr stale --all                  # toute l'org, pas seulement le dépôt par défaut
slash pr stale --json | jq '.[].url'  # composable
```

## Ce que ça affiche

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

Deux tableaux, parce qu'ils appellent deux gestes différents : **relancer** un
relecteur pour le premier, **assigner** quelqu'un pour le second. C'est aussi ce qui
garde les montées de version automatiques hors de la liste des vrais retards.

Le périmètre scanné est toujours nommé en tête, pour qu'une liste vide ne puisse pas
être confondue avec un périmètre trop étroit.

## Comment la commande décide

C'est la page qui compte : la valeur de l'outil tient entièrement à la fiabilité de
cette liste. **Un faux positif est plus grave qu'un oubli** — si le Goal volant
relance un collègue pour rien, il arrête de se servir de la commande.

**L'attente ne se compte pas depuis l'ouverture de la PR.** Elle se compte depuis le
plus récent de ces trois instants :

- le passage de brouillon à *ready for review*, à défaut l'ouverture ;
- la dernière review demandée ;
- le dernier push postérieur à la dernière review soumise.

Pourquoi : une PR ouverte il y a trois semaines, relue, corrigée et re-soumise ce
matin n'est pas en retard — elle attend depuis quatre heures. Compter depuis
`createdAt`, comme le fait n'importe quelle recherche GitHub, remplit la liste de PR
qui ne bloquent personne. Symétriquement, un push qui suit une review remet le
compteur à zéro : c'est un nouveau tour d'attente qui commence, l'ancienne relecture
ne portant plus sur ce diff.

Une review commencée mais non soumise, ou explicitement invalidée (*dismissed*), ne
compte pas : elle masquerait une attente réelle.

Chaque PR reçoit ensuite l'un de ces trois verdicts :

| Verdict | Situation | Ce qu'il faut faire |
| --- | --- | --- |
| `waiting` | des relecteurs sont sollicités, aucun n'a relu depuis que la PR attend | relancer un relecteur — c'est le retard au sens de la fiche |
| `orphan` | personne n'a été sollicité | assigner quelqu'un : ce n'est pas un relecteur en retard, c'est un oubli d'assignation. Tous les bumps dependabot tombent ici |
| `reviewed` | quelqu'un a relu depuis la dernière sollicitation | rien : la balle est dans le camp de l'auteur, donc masqué |

Les brouillons sont exclus : ils ne sont pas soumis à relecture.

La règle vit dans [`src/domain/reviewWait.ts`](../src/domain/reviewWait.ts) et est
testée sur des captures réelles de PR de l'organisation, conservées dans
`test/fixtures/prs.json`. L'un des tests atteste explicitement qu'un filtre naïf sur
l'âge d'ouverture aurait signalé trois PR au lieu de deux.

## Les références de PR sont cliquables

**La colonne `PR` pointe sur la pull request** (cmd-clic, ou clic selon le terminal).
Ça fonctionne dans les terminaux qui gèrent les hyperliens OSC 8 — VS Code, iTerm2,
WezTerm, Kitty, Ghostty. Le Terminal.app d'Apple les ignore : le texte s'y affiche
normalement, simplement sans lien.

Quand la sortie n'est pas un terminal — redirection, `NO_COLOR` — aucun code
d'échappement n'est émis, et les URL sont alors listées en clair sous le tableau,
pour que l'information ne soit jamais perdue.

## La limite du périmètre par défaut

Par défaut, `pr stale` ne scanne **que** le dépôt `slash-interim`. Les PR en retard
des autres dépôts de l'organisation ne remontent pas — `wtkit` en avait deux au
moment du cadrage, avec deux relecteurs sollicités chacune et quatre jours d'attente.

C'est un arbitrage assumé : l'essentiel de l'activité de review se concentre sur un
seul dépôt, et scanner toute l'organisation multiplie le coût de l'appel.

Conséquence à connaître : `slash pr stale` seul ne suffit pas à affirmer « aucune PR
bloquée plus de 24 h » à l'échelle de l'organisation. Pour ça, `slash pr stale --all`.

Si l'équipe décide que le défaut doit changer, c'est une ligne dans
`slash.config.json` (`allRepos: true`), pas un changement de code — voir
[la configuration](configuration.md).
