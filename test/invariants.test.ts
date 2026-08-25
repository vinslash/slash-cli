/**
 * Invariants du dépôt — les règles qu'on ne veut pas voir se dégrader en silence.
 *
 * Ces tests ne vérifient pas un comportement mais des propriétés du dépôt lui-même :
 * absence de dépendance, syntaxe compatible avec l'exécution directe du TypeScript
 * par Node, et cohérence entre ce que le code fait et ce que la documentation en dit.
 *
 * Pourquoi ici plutôt que dans une CI seule : ils tournent avec `npm test`, sans
 * rien installer, donc ils cassent chez celui qui introduit l'écart, au moment où
 * il l'introduit. La CI les rejoue, elle ne les remplace pas.
 *
 * Lancer : `npm test`
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, dirname, relative } from 'node:path'

const RACINE = fileURLToPath(new URL('..', import.meta.url))

function lire(chemin: string): string {
  return readFileSync(join(RACINE, chemin), 'utf8')
}

/**
 * Toute la documentation destinée à l'équipe, concaténée : `README.md` et `docs/`.
 *
 * Les contrôles de cohérence portent sur cet ensemble et non sur un fichier précis,
 * pour que la documentation puisse être réorganisée sans les casser — ce qui est
 * arrivé au premier découpage vers `docs/`.
 */
function documentation(): string {
  const morceaux = [lire('README.md')]
  const dossier = join(RACINE, 'docs')
  if (existsSync(dossier)) {
    for (const entree of readdirSync(dossier)) {
      if (entree.endsWith('.md')) morceaux.push(lire(join('docs', entree)))
    }
  }
  return morceaux.join('\n')
}

/** Tous les fichiers `.ts` de `src/` et `test/`, chemins relatifs à la racine. */
function fichiersTs(): string[] {
  const trouves: string[] = []
  const parcourir = (dossier: string): void => {
    for (const entree of readdirSync(join(RACINE, dossier))) {
      const rel = join(dossier, entree)
      if (statSync(join(RACINE, rel)).isDirectory()) parcourir(rel)
      else if (entree.endsWith('.ts')) trouves.push(rel)
    }
  }
  parcourir('src')
  parcourir('test')
  return trouves
}

test('aucune dépendance : c’est ce qui rend l’installation triviale sur 8 postes', () => {
  const pkg = JSON.parse(lire('package.json')) as {
    dependencies?: Record<string, string>
    devDependencies?: Record<string, string>
  }

  assert.deepEqual(
    pkg.dependencies ?? {},
    {},
    'une dépendance de production a été ajoutée : cela impose un `npm install` à ' +
      'toute l’équipe et un décalage possible entre source et exécution. ' +
      'Si c’est délibéré, arbitre-le et mets à jour docs/contribuer.md.',
  )
  assert.deepEqual(
    pkg.devDependencies ?? {},
    {},
    'une dépendance de développement a été ajoutée. Le runner de tests (`node --test`) ' +
      'et le type-check (`npm run typecheck`, via une install --no-save) n’en ont pas besoin.',
  )
})

test('aucune syntaxe TypeScript que Node ne sait pas retirer', () => {
  // Node exécute les .ts en retirant les annotations de type. Tout ce qui
  // exigerait de la génération de code plante à l'exécution — et il n'y a pas
  // de build pour s'en apercevoir avant.
  const interdits: { motif: RegExp; quoi: string }[] = [
    { motif: /^\s*(export\s+)?(declare\s+)?enum\s/m, quoi: 'enum (utilise une union de littéraux)' },
    { motif: /^\s*(export\s+)?namespace\s/m, quoi: 'namespace' },
    { motif: /^\s*@[A-Za-z_$][\w$]*\s*\(/m, quoi: 'décorateur' },
    {
      motif: /constructor\s*\([^)]*\b(private|public|protected|readonly)\b/,
      quoi: 'paramètre-propriété de constructeur',
    },
    { motif: /\bimport\s+\w+\s*=\s*require\s*\(/, quoi: 'import = require()' },
  ]

  for (const fichier of fichiersTs()) {
    const source = lire(fichier)
    for (const { motif, quoi } of interdits) {
      assert.ok(
        !motif.test(source),
        `${fichier} contient un ${quoi} : Node ne sait pas le retirer, ` +
          'le fichier plantera à l’exécution.',
      )
    }
  }
})

test('tout import relatif porte l’extension .ts', () => {
  // Sans extension explicite, la résolution ESM de Node échoue : il n'y a pas
  // de bundler pour la deviner.
  for (const fichier of fichiersTs()) {
    const source = lire(fichier)
    const imports = source.matchAll(/from\s+'(\.[^']*)'/g)
    for (const [, chemin] of imports) {
      assert.ok(
        chemin !== undefined && chemin.endsWith('.ts'),
        `${fichier} importe « ${chemin} » sans extension .ts : Node ne résoudra pas.`,
      )
    }
  }
})

test('chaque commande déclarée pointe sur un module qui existe', () => {
  // La table de `cli.ts` importe paresseusement : une entrée qui pointe dans le
  // vide ne se voit qu'à l'invocation de cette commande précise.
  const cli = lire('src/cli.ts')
  const modules = [...cli.matchAll(/module:\s*'(\.[^']+)'/g)].map((m) => m[1])

  assert.ok(modules.length > 0, 'aucune commande déclarée : la regex a dû cesser de coller')

  for (const chemin of modules) {
    assert.ok(chemin !== undefined)
    const resolu = join(RACINE, 'src', chemin)
    assert.ok(
      existsSync(resolu),
      `src/cli.ts déclare le module ${chemin}, absent du disque (${relative(RACINE, resolu)}).`,
    )
  }
})

test('chaque option déclarée est documentée', () => {
  // C'est l'invariant qui empêche la documentation de pourrir : une option ajoutée sans
  // un mot dans la doc est invisible pour le reste de l'équipe.
  const cli = lire('src/cli.ts')
  const docs = documentation()

  // Les clés des blocs `flags: { ... }` de la table de commandes.
  const blocs = cli.matchAll(/flags:\s*\{([^}]*)\}/g)
  const options = new Set<string>()
  for (const [, contenu] of blocs) {
    if (contenu === undefined) continue
    for (const [, nom] of contenu.matchAll(/(\w+)\s*:\s*[A-Z_]+FLAG/g)) {
      if (nom !== undefined) options.add(nom)
    }
  }

  assert.ok(options.size > 0, 'aucune option trouvée : la regex a dû cesser de coller')

  for (const nom of options) {
    assert.ok(
      docs.includes(`--${nom}`),
      `l’option --${nom} est déclarée dans src/cli.ts mais absente de la ` +
        'documentation (README.md ou docs/).',
    )
  }
})

test('chaque variable d’environnement lue est documentée', () => {
  // Écart déjà constaté deux fois : un nom de variable renommé d'un seul côté, et
  // une variable lue via un helper que ce test ne regardait pas. Personne ne s'en
  // aperçoit avant d'essayer.
  const docs = documentation()
  const lues = new Set<string>()

  // On cherche tout littéral `SLASH_*` du code source, et non les seuls
  // `process.env[...]` : plusieurs variables passent par un helper de lecture, et
  // la version précédente de ce test ne les voyait pas — elle passait en
  // n'inspectant qu'une partie d'entre elles.
  // Périmètre `src/` seulement : ce sont les sources qui lisent la configuration.
  // Inclure `test/` ferait remonter les noms cités dans les commentaires, dont
  // celui juste au-dessus.
  for (const fichier of fichiersTs().filter((f) => f.startsWith('src'))) {
    for (const [nom] of lire(fichier).matchAll(/\bSLASH_[A-Z][A-Z_]*\b/g)) {
      lues.add(nom)
    }
  }

  assert.ok(lues.size > 0, 'aucune variable SLASH_* trouvée : la regex a dû cesser de coller')

  for (const nom of lues) {
    assert.ok(
      docs.includes(nom),
      `${nom} est lue par le code mais absente de la documentation ` +
        '(README.md ou docs/).',
    )
  }
})

test('les clés de slash.config.json correspondent au type Config', () => {
  const config = JSON.parse(lire('slash.config.json')) as Record<string, unknown>
  const load = lire('src/config/load.ts')

  // `CONFIG_KEYS` est la liste que le chargeur accepte ; une clé du fichier
  // d'équipe qui n'y figure pas serait rejetée à l'exécution.
  const declaration = /const CONFIG_KEYS = \[([^\]]*)\]/.exec(load)
  assert.ok(declaration?.[1] !== undefined, 'CONFIG_KEYS introuvable dans src/config/load.ts')

  const acceptees = [...declaration[1].matchAll(/'(\w+)'/g)].map((m) => m[1])

  for (const cle of Object.keys(config)) {
    assert.ok(
      acceptees.includes(cle),
      `slash.config.json déclare « ${cle} », que src/config/load.ts n’accepte pas.`,
    )
  }
  for (const cle of acceptees) {
    assert.ok(
      cle !== undefined && cle in config,
      `src/config/load.ts accepte « ${cle} », absente de slash.config.json : ` +
        'le fichier d’équipe doit montrer toutes les clés réglables.',
    )
  }
})

test('bin/slash est exécutable', () => {
  // Git versionne le bit d'exécution : s'il est perdu, l'installation échoue sur
  // tous les postes, et le message n'est pas parlant.
  const mode = statSync(join(RACINE, 'bin/slash')).mode
  assert.ok((mode & 0o111) !== 0, 'bin/slash a perdu son bit d’exécution (chmod +x bin/slash).')
})

test('le domaine ne fait aucune entrée-sortie', () => {
  // C'est ce qui rend les règles métier testables sur fixtures, sans réseau ni
  // jeton. Un import de node:fs ou un appel réseau ici ferait perdre cette
  // propriété sans que rien ne casse tout de suite.
  const dossier = join(RACINE, 'src/domain')
  for (const entree of readdirSync(dossier)) {
    if (!entree.endsWith('.ts')) continue
    const source = readFileSync(join(dossier, entree), 'utf8')

    for (const interdit of ['node:fs', 'node:child_process', 'node:http', 'fetch(']) {
      assert.ok(
        !source.includes(interdit),
        `src/domain/${entree} utilise « ${interdit} » : le domaine doit rester pur, ` +
          'sinon les règles métier ne sont plus testables hors ligne.',
      )
    }

    assert.ok(
      !/\bnew Date\(\s*\)/.test(source),
      `src/domain/${entree} lit l’horloge : l’instant de référence doit être passé ` +
        'en paramètre, sinon les tests deviennent non déterministes.',
    )
  }
})

// Garde-fou du garde-fou : les options du tsconfig qui protègent l'exécution
// directe du TypeScript ne doivent pas disparaître d'un coup d'éditeur.
test('le tsconfig conserve les options qui protègent l’exécution sans build', () => {
  const brut = lire('tsconfig.json')
  for (const option of [
    'erasableSyntaxOnly',
    'verbatimModuleSyntax',
    'allowImportingTsExtensions',
    'noEmit',
  ]) {
    assert.ok(
      new RegExp(`"${option}"\\s*:\\s*true`).test(brut),
      `tsconfig.json a perdu "${option}": true — le garde-fou ne protège plus rien.`,
    )
  }
})

test('le dossier de travail du dépôt reste sans dépendance installée', () => {
  // node_modules peut exister transitoirement après `npm run typecheck`. Ce test
  // ne l'interdit pas : il vérifie seulement qu'il est ignoré par git, pour qu'il
  // ne puisse pas être committé par accident.
  const gitignore = lire('.gitignore')
  assert.ok(
    /^node_modules\/?$/m.test(gitignore),
    '.gitignore doit ignorer node_modules/ : il apparaît après un type-check.',
  )
})

void dirname

test('aucun lien relatif mort dans la documentation', () => {
  // Le découpage vers `docs/` a créé une dizaine de renvois croisés. Sans ce
  // contrôle, un fichier renommé les casse tous en silence : personne ne relit
  // les liens d'un README.
  const fichiers = ['README.md', 'CLAUDE.md']
  const dossier = join(RACINE, 'docs')
  if (existsSync(dossier)) {
    for (const entree of readdirSync(dossier)) {
      if (entree.endsWith('.md')) fichiers.push(join('docs', entree))
    }
  }

  let verifies = 0
  for (const fichier of fichiers) {
    const source = lire(fichier)
    for (const [, cible] of source.matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g)) {
      // On ne vérifie que les chemins relatifs : les URL absolues sortent du dépôt.
      if (cible === undefined || /^[a-z]+:/.test(cible)) continue
      const resolu = join(RACINE, dirname(fichier), cible)
      assert.ok(
        existsSync(resolu),
        `${fichier} renvoie vers « ${cible} », qui n’existe pas.`,
      )
      verifies += 1
    }
  }

  assert.ok(verifies > 0, 'aucun lien relatif trouvé : la regex a dû cesser de coller')
})
