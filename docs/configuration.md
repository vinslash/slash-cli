# Configuration

## Cinq niveaux, du moins au plus prioritaire

1. les défauts du code ;
2. `slash.config.json` — la config d'**équipe**, versionnée dans ce dépôt ;
3. `~/.config/slash-cli/config.json` — les préférences **personnelles**, hors dépôt
   (ou `$XDG_CONFIG_HOME/slash-cli/config.json` si la variable est définie) ;
4. les variables d'environnement `SLASH_*` ;
5. les options de la ligne de commande.

Le fichier d'équipe se modifie en pull request, comme le reste : ajouter un dépôt
surveillé ou changer un seuil se discute, et tout le monde voit la même chose. Le
fichier personnel a la même forme et n'a besoin de contenir que les clés qu'on veut
surcharger — mets-y tes préférences, jamais un réglage qui concerne toute l'équipe.

Un fichier absent n'est pas une erreur. Un fichier présent mais illisible, mal formé,
ou portant une clé inconnue en est une, et le message nomme le fichier et la clé.

## Les clés

| Clé | Rôle | Défaut | Variable | Option |
| --- | --- | --- | --- | --- |
| `org` | organisation GitHub scannée quand on étend à tous les dépôts | `slash-interim` | `SLASH_ORG` | — |
| `defaultRepo` | le seul dépôt scanné par défaut | `slash-interim` | `SLASH_DEFAULT_REPO` | `--repo` |
| `staleHours` | seuil d'attente, en heures, au-delà duquel une PR est signalée | `24` | `SLASH_STALE_HOURS` | `--hours` |
| `allRepos` | scanner toute l'org plutôt que le seul `defaultRepo` | `false` | `SLASH_ALL_REPOS` | `--all` |
| `projects` | mapping nom de projet → liste de dépôts | `{}` | `SLASH_PROJECTS` | — |

Exemple de préférence personnelle — avoir `--all` en permanence, sans l'imposer à
l'équipe :

```json
{ "allRepos": true }
```

## Deux variables hors configuration

| Variable | Effet |
| --- | --- |
| `SLASH_DEBUG=1` | trace les requêtes GitHub sur stderr, en-tête d'autorisation masqué |
| `SLASH_BIN_DIR` | répertoire où `install.sh` pose le symlien (défaut `~/.local/bin`) |

`NO_COLOR` est également respecté (convention [no-color.org](https://no-color.org)) :
il désactive couleurs et hyperliens.

## `projects` est volontairement vide

Le JSON n'accepte pas de commentaires, et la clé n'a pas encore de consommateur. Elle
est là pour la vue du **🔍 Reviewer attitré**, qui doit pouvoir demander « les PR de
mon projet » sans énumérer des dépôts à la main — un projet s'étalant souvent sur
plusieurs dépôts. Le jour où cette vue existe, on la remplira ici, en équipe.

## Aucun secret ne se configure

L'authentification est déléguée à `gh auth token` : chacun est déjà authentifié, il
n'y a donc aucun jeton à créer, à distribuer ou à faire tourner, et rien de sensible
dans le dépôt.

Si `slash` se plaint de GitHub : `slash doctor`, puis `gh auth status`.
