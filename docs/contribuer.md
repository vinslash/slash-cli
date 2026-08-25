# Contribuer

## L'invariant : zéro dépendance

Ni production, ni développement. Ce n'est pas un exercice de style : c'est ce qui fait
qu'installer et mettre à jour l'outil sur huit postes coûte `git clone` puis
`git pull`. Une seule dépendance ajoute un `npm install` à chaque `git pull`, un
`node_modules` à ne pas oublier, un lockfile à tenir — et l'outil cesse d'être tenu à
jour par tout le monde.

Ce que Node 24 fournit déjà, et qu'il ne faut donc pas installer :

| Besoin | Ne pas installer | Utiliser |
| --- | --- | --- |
| Exécuter du TypeScript | `tsc`, `esbuild`, `tsx` | retrait de types natif — `node fichier.ts` |
| Lancer des tests | Jest, Vitest | `node --test`, via `npm test` |
| Appeler une API HTTP | Octokit, axios, node-fetch | `fetch` native |
| Couleurs terminal | chalk, picocolors | `src/output/table.ts` |
| Parser des arguments | commander, yargs | la table déclarative de `src/cli.ts` |
| Valider des données | zod | validation explicite, cf. `src/config/load.ts` |

N'en ajoute pas sans arbitrage explicite en équipe. `test/invariants.test.ts` échoue
si une dépendance apparaît — ne le neutralise pas pour faire passer la dépendance :
si le besoin est réel, arbitre-le, puis mets à jour cette page.

Seule exception, déjà en place : `npm run typecheck` installe TypeScript avec
`--no-save`. Ça ne touche pas `package.json`, `node_modules` est ignoré par git, et
rien n'en dépend pour exécuter ni pour tester.

## Le style qu'impose l'absence de build

Node exécute les `.ts` en **retirant** les types, il ne les compile pas. Tout ce qui
exigerait de la génération de code plante à l'exécution — et il n'y a pas de
compilation pour s'en apercevoir avant.

- imports relatifs **avec** l'extension : `import { x } from './y.ts'` ;
- `import type { T } from './y.ts'` pour tout ce qui n'existe qu'à la compilation ;
- pas d'`enum` (utilise une union de littéraux), pas de `namespace` ;
- pas de décorateurs ;
- pas de paramètres-propriétés (`constructor(private x: T)`) : déclare le champ.

`tsconfig.json` porte `erasableSyntaxOnly` et `verbatimModuleSyntax`, mais il ne sert
qu'à l'éditeur et à `npm run typecheck` — il ne s'exécute pas tout seul.
`test/invariants.test.ts` contrôle ces règles sans rien installer.

## L'architecture en quatre couches

```
src/sources/    appels réseau      → données brutes
src/domain/     règles métier      → verdicts        ← PUR, aucune I/O
src/output/     rendu              → texte, JSON
src/commands/   câblage des trois  → code de sortie
```

`src/domain/` reste **pur** : aucune entrée-sortie, aucun réseau, aucune lecture
d'horloge — l'instant de référence est passé en paramètre. C'est ce qui rend les
règles testables sur les fixtures de `test/fixtures/`, hors ligne et sans jeton, et
donc modifiables sans peur. Une commande ne contient jamais de règle.

## Ajouter une commande

1. Une entrée dans la table `COMMANDS` de `src/cli.ts`. L'aide aux trois niveaux, la
   validation des options et le routage en découlent : rien n'est écrit deux fois,
   donc rien ne peut diverger. Si tu touches au routage lui-même, c'est probablement
   que la table manque de quelque chose.
2. Un module dans `src/commands/` exportant `run(ctx): Promise<number>`.
3. La règle métier, si elle en a une, dans `src/domain/` avec ses tests.
4. Une page dans `docs/`, et une ligne dans le tableau des commandes du `README.md`.

**Commandes par objet, vues par rôle.** Une commande nomme ce qu'elle regarde
(`pr stale`), pas qui la lance. Les rôles bougent à chaque cycle, les objets non. Une
vue de rôle compose des commandes existantes et ne réimplémente rien — voir
[`role-volant.md`](role-volant.md).

Toute commande expose `--json`, pour rester composable avec `jq` et appelable depuis
un skill Claude Code.

## Fiabilité : le point qui compte le plus

Un faux positif est plus grave qu'un oubli. Si le titulaire d'un rôle relance un
collègue pour rien, il arrête de se servir de la commande, et l'outil ne sert plus à
rien. En pratique :

- une option inconnue est une **erreur** (code de sortie 2), jamais un silence :
  `--hour 24` au lieu de `--hours 24` doit crier plutôt que produire une liste fausse ;
- les erreurs GraphQL partielles — HTTP 200 avec un tableau `errors` — ne sont jamais
  ignorées ;
- aucune troncature silencieuse : au plafond de l'API de recherche, on avertit ;
- les règles sont testées sur des **captures réelles** de l'organisation, pas sur des
  cas fabriqués. En ajoutant un cas, capture-le depuis l'API plutôt que de l'inventer.

## Tests et contrôles

```bash
npm test              # règles métier + invariants du dépôt
npm run typecheck     # tsc via une install --no-save
```

Attention, `node --test test/` **ne marche pas** : Node traite le dossier comme un
fichier de test. Le script utilise le glob `"test/**/*.test.ts"`.

`test/invariants.test.ts` vérifie le dépôt lui-même : dépendances vides, syntaxe
effaçable, imports avec extension, domaine pur, lanceur exécutable, options du
tsconfig intactes — et **cohérence entre le code et la documentation** : toute option
déclarée et toute variable `SLASH_*` lue doit apparaître dans le `README.md` ou dans
`docs/`. C'est ce qui empêche la documentation de pourrir en silence.

La CI rejoue tout ça sur Linux **et** macOS. Les scripts shell doivent rester
compatibles avec le bash 3.2 que livre encore macOS : pas de `declare -A`, pas de
`mapfile`, pas de `readlink -f`.

## Deux règles qui n'ont pas d'exception

- Le jeton GitHub vient de `gh auth token`. Il ne doit jamais être lu ailleurs, ni
  apparaître dans un log, un message d'erreur ou une trace de débogage.
- Aucune référence à un poste, un utilisateur ou une configuration personnelle dans le
  dépôt : il est utilisé par les huit membres de l'équipe, sur macOS et sur Linux.

## Suivi du travail

Les changements sont consignés avec OpenSpec dans `openspec/changes/`. Un change porte
`proposal.md` (le pourquoi, rattaché à la fiche de rôle), `specs/` (les exigences),
`design.md` (les décisions et les alternatives écartées) et `tasks.md` (l'avancement).

```bash
openspec list
openspec validate --changes
```
