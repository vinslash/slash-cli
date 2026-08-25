# Installation et mise à jour

```bash
git clone git@github.com:vinslash/slash-cli.git
cd slash-cli
./install.sh
```

> Le dépôt vit pour l'instant sur un compte personnel, le temps d'éprouver l'outil.
> Il rejoindra l'organisation `slash-interim` quand l'équipe s'en servira — pense à
> mettre l'URL ci-dessus à jour à ce moment-là.

## Ce que fait `install.sh`

Il vérifie les prérequis **en une passe**, et rapporte tous les manques d'un coup
plutôt que de s'arrêter au premier : Node >= 24, `git`, et `gh` présent *et*
authentifié. Chaque manque indique quoi faire.

Puis il pose un symlien `slash` dans `~/.local/bin`. Il n'écrit **jamais** dans
`/usr/local/bin` et n'utilise **jamais** `sudo`. Si le répertoire n'est pas dans ton
`PATH`, il affiche la ligne exacte à ajouter et le fichier concerné, mais n'édite pas
ta configuration de shell.

Il est idempotent : relancé, il détecte un symlien qui pointe déjà sur ce dépôt et
sort en succès. Si un `slash` existe et pointe ailleurs, il refuse sans rien écraser.

Deux options :

```bash
./install.sh --dry-run           # montre ce qu'il ferait, sans rien modifier
SLASH_BIN_DIR=~/bin ./install.sh # choisit un autre répertoire cible
```

## Si `slash` ne lance pas la CLI

C'est presque toujours qu'un **alias ou une fonction de shell porte déjà ce nom** :
ils ont la priorité sur le `PATH`, donc le symlien est masqué sans aucun message
d'erreur.

```bash
type slash          # bash
whence -v slash     # zsh
```

Si la réponse n'est pas le chemin du symlien, renomme ton alias : la CLI s'appelle
`slash` pour toute l'équipe, autant que ce soit le même nom partout.

## Mise à jour

```bash
git pull
```

Rien d'autre. Pas de `npm install`, pas de build, pas de réinstallation.

C'est assez contre-intuitif pour mériter une explication : le dépôt n'a **aucune
dépendance** et il n'existe pas de `node_modules`. Node 24 exécute les fichiers `.ts`
directement (retrait de types natif), `fetch` est native, et le jeton GitHub vient de
`gh auth token`. Le symlien pointe sur les sources — les tirer suffit, et il n'y a
aucune étape de compilation, donc aucune occasion d'avoir un binaire décalé de la
source.

C'est un invariant du dépôt, pas un état de fait passager : voir
[Contribuer](contribuer.md).

## Vérifier que tout est en place

```bash
slash doctor
```

Il contrôle la version de Node, le retrait de types, la présence et
l'authentification de `gh`, les portées du jeton, les fichiers de configuration
effectivement chargés avec les valeurs retenues, et l'accès réel à l'API. Chaque
point en échec indique le geste à faire, et la commande sort en code non nul.
