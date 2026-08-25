# slash-cli — instructions pour Claude Code

Outillage CLI des rôles de cycle de l'équipe dev slash-interim. Les rôles sont
documentés dans Notion (« Gestion du Run — les rôles de cycle ») ; les besoins
outillés ici en découlent directement, et le lien avec la fiche de rôle est la
justification de chaque commande.

## Les trois invariants à ne pas casser

### 1. Zéro dépendance

`dependencies` et `devDependencies` sont vides, et doivent le rester. Ce n'est pas
une coquetterie : c'est ce qui réduit l'installation sur 8 postes à un `git clone`
plus un symlink, et la mise à jour à `git pull`. Un outil de veille qu'il faut
réinstaller à chaque évolution n'est pas utilisé.

Ce que Node 24 fournit déjà, et qu'il ne faut donc pas installer :

| Besoin | Ne pas installer | Utiliser |
| --- | --- | --- |
| Exécuter du TypeScript | `tsc`, `esbuild`, `tsx` | retrait de types natif — `node fichier.ts` |
| Lancer des tests | Jest, Vitest | `node --test` (`npm test`) |
| Appeler une API HTTP | Octokit, axios, node-fetch | `fetch` native |
| Couleurs terminal | chalk, picocolors | `src/output/table.ts` |
| Parser des arguments | commander, yargs | la table déclarative de `src/cli.ts` |
| Valider des données | zod | validation explicite, cf. `src/config/load.ts` |

Le test `test/invariants.test.ts` échoue si une dépendance apparaît. **Ne le
neutralise pas pour faire passer une dépendance** : si le besoin est réel,
signale-le et fais arbiter, puis mets à jour ce fichier et le README.

Seule exception, déjà en place : `npm run typecheck` installe TypeScript avec
`--no-save`. Ça ne touche pas `package.json`, `node_modules` est dans `.gitignore`,
et rien n'en dépend pour exécuter ou tester.

### 2. Pas de build, donc du TypeScript « effaçable »

Node exécute les `.ts` en retirant les annotations de type. Tout ce qui exigerait
de la génération de code plante à l'exécution, et il n'y a pas de compilation pour
s'en apercevoir avant.

- Les imports relatifs portent l'extension : `from './x.ts'`, jamais `'./x'`.
- Les types s'importent avec `import type { T } from './x.ts'`.
- Interdits : `enum` (utilise une union de littéraux), `namespace`, décorateurs,
  paramètres-propriétés de constructeur, `import x = require()`.

`tsconfig.json` porte `erasableSyntaxOnly` et `verbatimModuleSyntax`, mais il ne
sert qu'à l'éditeur et à `npm run typecheck` — il ne s'exécute pas tout seul.
`test/invariants.test.ts` contrôle ces règles sans rien installer.

### 3. `src/domain/` est pur

Aucune entrée-sortie, aucun accès réseau, aucune lecture d'horloge : l'instant de
référence est toujours passé en paramètre. C'est ce qui permet de tester les règles
métier sur des captures réelles, hors ligne et sans jeton, et donc de les faire
évoluer sans peur.

Les données brutes viennent de `src/sources/`, le domaine les qualifie, `src/output/`
les rend, `src/commands/` câble les trois. Une commande ne contient pas de règle.

## Organisation des commandes

**Les commandes sont nommées par objet, les rôles sont des vues qui agrègent.**

```
slash pr stale        ← objet : une pull request
slash role volant     ← vue : agrège les objets qui concernent ce rôle
```

Un même objet est surveillé par plusieurs rôles avec des filtres différents : les
PR concernent le Goal volant pour toute l'équipe et le Reviewer attitré pour son
seul projet. Une arborescence par rôle (`slash volant pr-stale`) dupliquerait le
code au premier rôle ajouté.

Une vue de rôle **ne réimplémente jamais** une règle : elle appelle la commande par
objet. Voir `commands/role/volant.ts`, qui importe `collecterRetards` de
`commands/pr/stale.ts`.

Une vue de rôle **annonce ce qu'elle ne couvre pas encore** (le tableau `VOLETS`).
Un titulaire qui prend une vue partielle pour une vue exhaustive manque précisément
ce que le rôle existe pour attraper.

## Ajouter une commande

1. Une entrée dans la table `COMMANDS` de `src/cli.ts` — l'aide, la validation des
   options et le routage en découlent, rien n'est écrit deux fois.
2. Un module dans `src/commands/` exportant `run(ctx): Promise<number>`.
3. La règle métier, si elle en a une, dans `src/domain/` avec ses tests.
4. Une ligne dans le README : `test/invariants.test.ts` échoue si une option
   déclarée ou une variable `SLASH_*` lue n'y figure pas.

## Fiabilité : le point qui compte le plus

Un faux positif est plus grave qu'un oubli. Si le Goal volant relance un collègue
pour rien, il arrête de se servir de la commande, et l'outil ne sert plus à rien.

Conséquences pratiques :

- Une option inconnue est une **erreur** (exit 2), jamais un silence. `--hour 24`
  au lieu de `--hours 24` doit crier plutôt que produire une liste fausse.
- Les erreurs GraphQL partielles (HTTP 200 avec un tableau `errors`) ne sont jamais
  ignorées.
- Aucune troncature silencieuse : au plafond de l'API de recherche, on avertit.
- Les règles métier sont testées sur des **captures réelles** de l'org
  (`test/fixtures/prs.json`), pas sur des cas fabriqués. En ajoutant un cas,
  capture-le depuis l'API plutôt que de l'inventer.

## Commandes utiles

```bash
npm test              # 22 tests : règles métier + invariants du dépôt
npm run typecheck     # tsc via une install --no-save
./bin/slash doctor    # diagnostic de l'environnement
openspec list         # changes en cours
openspec validate --changes
```

## Suivi du travail

Les changements sont consignés avec OpenSpec dans `openspec/changes/`. Un change
porte `proposal.md` (le pourquoi, rattaché à la fiche de rôle), `specs/` (les
exigences), `design.md` (les décisions techniques et leurs alternatives écartées)
et `tasks.md` (l'avancement). Mets `tasks.md` à jour en avançant.

## Secrets et données personnelles

- Le jeton GitHub vient de `gh auth token`. Ne jamais le lire ailleurs, ne jamais
  l'écrire dans un log, un message d'erreur ou une trace de débogage.
- Rien de spécifique à un poste, un utilisateur ou un chemin personnel dans le
  dépôt : il est utilisé par les 8 membres de l'équipe.
- N'exécute pas `gh auth token` dans un shell dont la sortie est conservée.
