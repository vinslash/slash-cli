# slash-cli

Outillage CLI des rôles de cycle de l'équipe dev slash-interim.

## À quoi ça sert

L'équipe a formalisé six rôles tournants, documentés dans Notion (« Gestion du Run —
les rôles de cycle »). Plusieurs fiches demandent une veille chiffrée que les
interfaces natives ne savent pas restituer : la fiche du **🪂 Goal volant** attend
« aucune PR bloquée plus de 24 h faute de relecteur », or GitHub ne propose aucun
filtre « en attente de review depuis plus de X heures ». Il faut ouvrir les PR une par
une pour le savoir — donc on ne le fait pas.

Ce dépôt héberge les commandes qui répondent à ces questions, partagées et maintenues
en équipe plutôt que réécrites dans le coin de chacun.

| Rôle | Ce qu'il doit surveiller | Aujourd'hui |
| --- | --- | --- |
| 🪂 Goal volant | PR en attente de review > 24 h ; incidents sans preneur | PR ✅ · incidents ❌ |
| 🛠️ Dev Plateforme | alertes Sentry non triées, passe Dependabot | ❌ |
| 🧡 Dev Customer value | incidents produit tracés, tickets CV du cycle | ❌ |
| 🔍 Reviewer attitré | PR qui traînent sur *son* projet | partiel : `--reviewer @me` |

Le reste de la table dit l'intention, pas l'état du code.

## Installation

```bash
git clone git@github.com:vinslash/slash-cli.git
cd slash-cli
./install.sh
```

Mise à jour : `git pull`. Rien d'autre — pas de `npm install`, pas de build. Le dépôt
n'a aucune dépendance.

Détails, options et dépannage : **[docs/installation.md](docs/installation.md)**.

## Les commandes

| Commande | Ce qu'elle fait | Doc |
| --- | --- | --- |
| `slash pr stale` | les PR qui attendent une relecture au-delà d'un seuil | [docs/pr-stale.md](docs/pr-stale.md) |
| `slash role volant` | le tableau de bord du Goal volant | [docs/role-volant.md](docs/role-volant.md) |
| `slash doctor` | diagnostic de l'installation et de l'accès à l'API | [docs/installation.md](docs/installation.md#vérifier-que-tout-est-en-place) |

`slash --help` fonctionne à chaque niveau. Toutes les commandes acceptent `--json`.

```bash
slash pr stale                        # le besoin d'origine
slash pr stale --reviewer @me         # « qu'est-ce qu'on attend de moi ? »
slash pr stale --json | jq '.[].url'  # composable
```

**Attention à ce que `pr stale` mesure** : l'attente ne se compte pas depuis
l'ouverture de la PR mais depuis sa mise à disposition effective, et le seul dépôt
`slash-interim` est scanné par défaut. Ces deux points changent la lecture de la
liste — [docs/pr-stale.md](docs/pr-stale.md) les explique.

## Documentation

| | |
| --- | --- |
| [Installation](docs/installation.md) | prérequis, `--dry-run`, dépannage, mise à jour |
| [`pr stale`](docs/pr-stale.md) | options, sortie, **comment la commande décide**, limites |
| [`role volant`](docs/role-volant.md) | ce que la vue agrège, ce qu'elle ne couvre pas encore |
| [Configuration](docs/configuration.md) | les cinq niveaux, les clés, les variables d'environnement |
| [Contribuer](docs/contribuer.md) | invariants, architecture, ajouter une commande |

Les décisions techniques et les alternatives écartées sont consignées dans
`openspec/changes/`.
