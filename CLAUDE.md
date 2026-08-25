# slash-cli — instructions pour Claude Code

Outillage CLI des rôles de cycle de l'équipe dev slash-interim, documentés dans Notion
(« Gestion du Run — les rôles de cycle »). Chaque commande répond au besoin d'une fiche
de rôle précise, et ce lien est sa justification.

**La documentation de référence est dans [`docs/`](docs/).** Ce fichier ne porte que ce
qu'il faut savoir avant de toucher au dépôt ; le pourquoi détaillé est dans
[`docs/contribuer.md`](docs/contribuer.md), à lire avant toute modification non triviale.

## Trois invariants à ne pas casser

### 1. Zéro dépendance

`dependencies` et `devDependencies` sont vides et doivent le rester. C'est ce qui réduit
l'installation sur huit postes à un clone plus un symlien, et la mise à jour à
`git pull`.

Ne jamais installer : `tsc`/`esbuild`/`tsx` (Node 24 exécute les `.ts`), Jest/Vitest
(`node --test`), Octokit/axios (`fetch` native), chalk (`src/output/table.ts`),
commander/yargs (la table de `src/cli.ts`), zod (validation explicite).

`test/invariants.test.ts` échoue si une dépendance apparaît. **Ne le neutralise jamais
pour faire passer une dépendance** : signale le besoin et fais arbitrer.

Seule exception en place : `npm run typecheck` installe TypeScript en `--no-save`.

### 2. Pas de build, donc du TypeScript effaçable

Node retire les types, il ne les compile pas. Ce qui exigerait de la génération de code
plante à l'exécution, sans compilation pour le voir avant.

- imports relatifs avec extension : `from './x.ts'`, jamais `'./x'` ;
- `import type { T } from './x.ts'` pour les types ;
- interdits : `enum` (utilise une union de littéraux), `namespace`, décorateurs,
  paramètres-propriétés de constructeur, `import x = require()`.

### 3. `src/domain/` est pur

Aucune entrée-sortie, aucun réseau, aucune lecture d'horloge — l'instant de référence est
passé en paramètre. C'est ce qui rend les règles testables hors ligne sur des captures
réelles. `src/sources/` fait le réseau, `src/output/` le rendu, `src/commands/` câble les
trois. Une commande ne contient jamais de règle.

## Organisation des commandes

**Commandes nommées par objet, rôles exposés comme des vues qui agrègent.** Un même objet
est surveillé par plusieurs rôles avec des filtres différents ; une arborescence par rôle
dupliquerait le code. Une vue de rôle appelle la commande par objet et annonce les volets
qu'elle ne couvre pas encore.

Ajouter une commande : une entrée dans la table `COMMANDS` de `src/cli.ts`, un module dans
`src/commands/`, la règle éventuelle dans `src/domain/` avec ses tests, une page dans
`docs/` et une ligne dans le tableau du `README.md`. Les deux derniers ne sont pas
optionnels : `test/invariants.test.ts` vérifie que toute option déclarée et toute variable
`SLASH_*` lue apparaît dans la documentation, et qu'aucun lien relatif n'est mort.

## Fiabilité avant tout

Un faux positif est plus grave qu'un oubli : si le titulaire d'un rôle relance un collègue
pour rien, il cesse d'utiliser la commande. Donc une option inconnue est une erreur et non
un silence, les erreurs GraphQL partielles ne sont jamais ignorées, rien n'est tronqué sans
avertissement, et les règles se testent sur des captures réelles de l'API — en ajoutant un
cas, capture-le plutôt que de l'inventer.

## Secrets et données personnelles

- Le jeton GitHub vient de `gh auth token`. Ne jamais le lire ailleurs, ne jamais l'écrire
  dans un log, un message d'erreur ou une trace de débogage.
- **N'exécute pas `gh auth token` dans un shell dont la sortie est conservée.**
- Rien de spécifique à un poste, un utilisateur ou un chemin personnel : le dépôt sert aux
  huit membres de l'équipe, sur macOS et sur Linux. Ne dépends jamais de `date -d` (GNU),
  de `date -j` (BSD), ni d'une syntaxe bash postérieure à la 3.2 — celle de macOS.

## Commandes

```bash
npm test              # règles métier + invariants du dépôt
npm run typecheck     # tsc via une install --no-save
./bin/slash doctor    # diagnostic de l'environnement
openspec list         # changes en cours
```

Les changements sont consignés avec OpenSpec dans `openspec/changes/` : `proposal.md` (le
pourquoi), `specs/` (les exigences), `design.md` (les décisions et alternatives écartées),
`tasks.md` (l'avancement, à tenir à jour).
