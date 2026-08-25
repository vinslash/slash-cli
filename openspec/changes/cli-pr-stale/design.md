## Context

L'équipe dev de slash-interim (8 développeurs, cycles de 2 semaines) a formalisé 6 rôles
tournants dans Notion. Plusieurs fiches demandent une veille chiffrée que les interfaces
natives ne restituent pas. Ce dépôt naît d'un besoin précis — les PR en attente de relecture
depuis plus de 24 h, attendu de fin de cycle du Goal volant — mais il est conçu dès le départ
pour accueillir les besoins des cinq autres fiches.

Trois contraintes cadrent la conception :

- **Utilisable par les 8 membres de l'équipe**, sur macOS comme sur Linux, sans rien de
  spécifique à un poste ni à un utilisateur.
- **Maintenable et évolutif à plusieurs mains** : les rôles tournent, donc tout le monde sera
  tour à tour utilisateur puis contributeur de l'outil.
- **Adoptable** : un outil de veille qu'il faut réinstaller à chaque évolution ne sera pas
  utilisé.

L'état des lieux relevé au moment du cadrage : org GitHub `slash-interim`, 12 dépôts actifs,
environ 45 pull requests ouvertes dont 30 sur le dépôt principal. `gh` est installé et
authentifié sur les postes. Le dépôt applicatif principal est en Node 24 / yarn / TypeScript.

## Goals / Non-Goals

**Goals :**

- Livrer `slash pr stale` avec une règle métier fiable, c'est-à-dire sans faux positif.
- Poser un socle où ajouter une commande coûte une entrée déclarative et un module.
- Rendre l'installation et la mise à jour assez triviales pour ne jamais freiner l'adoption.
- Établir la convention d'organisation (objets contre rôles) avant que le nombre de
  commandes ne la rende coûteuse à changer.

**Non-Goals :**

- Outiller Slack, Linear, Sentry ou Grafana en V1. La structure les accueille, ce change ne
  les branche pas.
- Vérifier les règles de rotation des rôles : la donnée d'affectation par cycle n'existe pas.
- Écrire ou modifier quoi que ce soit sur GitHub. L'outil est en lecture seule.
- Fournir un mode démon, un cache, ou des notifications.

## Decisions

### Node 24 + TypeScript, zéro dépendance

**Retenu** : TypeScript exécuté directement par Node 24, sans aucune dépendance de production
ni de développement.

Ce n'est pas un compromis mais le résultat d'une vérification. Trois capacités récentes de
Node suppriment les trois raisons habituelles d'avoir un `node_modules` :

| Besoin | Ce qu'on aurait installé | Ce qu'on utilise |
|---|---|---|
| Exécuter du TypeScript | `tsc`, `esbuild`, `tsx` | retrait de types natif de Node 24 |
| Tester | Jest, Vitest | `node --test` |
| Appeler l'API GitHub | Octokit | `fetch` native + `gh auth token` |

Conséquence directe : l'installation est un clone et un lien symbolique, la mise à jour un
`git pull`. Aucune étape de compilation, donc aucune occasion d'avoir un binaire décalé de
la source.

**Alternative écartée — bash + `gh` + `jq`.** C'était la piste instinctive : pas de
dépendance, pas de build. Elle a été instruite puis rejetée sur des constats concrets. Le
`/bin/bash` de macOS est en version 3.2.57, sans tableaux associatifs ni `mapfile` : viser
macOS et Linux impose d'écrire du bash de 2007, sans structure de données. Une fonction bash
ne retourne qu'une chaîne sur la sortie standard, donc passer une liste de PR d'une fonction
à l'autre revient à re-sérialiser puis re-parser à chaque frontière. Enfin, la règle métier —
comparaison de quatre instants, trois verdicts — finirait dans un bloc `jq` dense et non
testable unitairement, `bats` n'étant pas installé sur les postes. À 8 contributeurs, sans
compilateur ni test, le mode de défaillance est silencieux.

**Alternative écartée — Go.** Distribution idéale, mais personne dans l'équipe n'écrit du Go
au quotidien : le coût réel serait de fermer la porte aux contributions.

Le prix à payer est réel et assumé : le style TypeScript est contraint par le retrait de
types. Les imports portent une extension explicite, les types s'importent avec `import type`,
et `enum`, `namespace`, décorateurs et paramètres-propriétés sont interdits. Un
`tsconfig.json` avec `erasableSyntaxOnly` sert de garde-fou pour l'éditeur.

### Commandes par objet, rôles en vues d'agrégation

**Retenu** : l'arborescence des commandes suit l'objet manipulé (`pr stale`), et les rôles
sont des vues qui agrègent (`role volant`).

Le déclencheur est une observation des fiches : le Goal volant surveille les pull requests de
toute l'équipe, le Reviewer attitré celles de son projet. Même règle, deux filtres. Une
arborescence `slash volant pr-stale` / `slash reviewer pr-stale` dupliquerait le code au
premier rôle ajouté. À l'inverse, l'objet est stable là où le rôle est une clé de lecture.

**Alternative écartée — CLI plate.** Plus courte à taper, mais devient un fourre-tout dès
quinze commandes, et rien n'y indique ce qui va ensemble.

Le risque de cette décision est qu'un titulaire de rôle ne trouve pas son entrée. La vue
`role volant` y répond en servant de porte d'entrée, ce qui la rend nécessaire dès la V1 même
partielle.

### La règle métier est un domaine pur

**Retenu** : `src/domain/` ne fait aucune entrée-sortie et reçoit l'instant de référence en
paramètre. Les sources produisent des données brutes, le domaine les qualifie.

C'est ce qui permet de tester la règle sur des captures réelles, sans réseau ni jeton — et
donc de la faire évoluer sans peur. Le fichier de fixtures contient cinq pull requests
réelles de l'org, choisies pour couvrir chaque branche.

### Trois verdicts au lieu d'un booléen

**Retenu** : `waiting`, `orphan`, `reviewed`.

La distinction n'est pas cosmétique, elle est ce qui rend la liste utilisable. Sur l'org, dix
des pull requests ouvertes sont des montées de version automatiques sans aucun relecteur
sollicité. Sans la catégorie `orphan`, elles noieraient la liste du Goal volant ; avec elle,
elles s'en écartent seules — et alimenteront l'objectif « une passe Dependabot groupée » du
dev Plateforme, qui sera une commande distincte. Aucune liste blanche de dépôts n'est donc
nécessaire pour `--all` : le filtrage est une conséquence de la règle, pas une configuration
à maintenir.

### Authentification déléguée à `gh auth token`

**Retenu** : le jeton est obtenu en invoquant `gh auth token`.

Aucun secret dans le dépôt, aucune variable d'environnement à distribuer aux 8 postes, aucune
procédure d'onboarding : chacun est déjà authentifié avec `gh`. C'est aussi ce qui garantit
qu'il n'y a rien de personnel dans le dépôt.

**Alternative écartée — variable `GITHUB_TOKEN`.** Aurait imposé à chacun de créer et faire
tourner un jeton personnel, et fait courir le risque qu'il finisse commité.

### Configuration d'équipe versionnée

**Retenu** : `slash.config.json` à la racine du dépôt porte la configuration d'équipe ;
un fichier personnel puis les variables `SLASH_*` puis les options la surchargent.

Ajouter un dépôt surveillé ou changer un seuil devient une pull request : tout le monde voit
la même chose, et le changement se discute. Les préférences individuelles restent possibles
sans polluer le dépôt.

## Risks / Trade-offs

- **Un faux positif détruit la confiance dans l'outil** → c'est le risque principal. La règle
  ne se fonde pas sur l'âge de la PR mais sur la mise à disposition effective, et les tests
  encodent le contre-exemple réel qui l'a motivée : une PR de 79 h relue 4 h avant la mesure.
  Un faux positif est traité comme un bug plus grave qu'un oubli.
- **Le périmètre par défaut limité au dépôt principal masque des retards réels** → deux PR
  humaines de `wtkit`, avec deux relecteurs sollicités chacune et quatre jours d'attente,
  n'apparaissent pas sans `--all`. Arbitrage assumé par l'équipe. Mitigation : la sortie nomme
  toujours le périmètre scanné, et `allRepos` dans la configuration personnelle permet à qui
  le souhaite d'avoir `--all` en permanence.
- **Le retrait de types de Node est encore récent** → un contributeur peut introduire une
  syntaxe non strippable et casser l'exécution sans s'en apercevoir. Mitigation :
  `erasableSyntaxOnly` dans le `tsconfig.json`, la règle documentée dans le README, et
  `slash doctor` qui vérifie la version de Node.
- **La pression à ajouter une dépendance augmentera** → au premier besoin de couleurs, de
  parsing ou de validation. Mitigation : l'invariant est inscrit dans les specs et le README
  avec sa justification, pas seulement énoncé.
- **Une review faite de vive voix n'est pas visible de l'API** → la PR remontera comme en
  attente. Non mitigeable techniquement ; à mentionner dans le README pour que le titulaire
  du rôle le sache.
- **Les quotas de l'API GitHub** → environ 45 PR par passe, très en dessous des limites.
  Le client gère malgré tout le `403`/`429` avec un retrait exponentiel borné, et refuse de
  tronquer en silence si le plafond de 1000 résultats de la recherche était atteint.

## Migration Plan

Aucune migration : premier change du dépôt, aucun état antérieur.

Déploiement : `git clone` puis `./install.sh` sur chaque poste, qui pose un lien symbolique
dans `~/.local/bin` sans `sudo` et se termine par un `slash doctor`. Retour arrière : supprimer
le lien symbolique. Aucun état persistant n'est écrit hors du fichier de configuration
personnel, optionnel.

## Open Questions

- Faut-il que `slash pr stale` sorte avec un code non nul lorsqu'il trouve des PR en retard,
  pour être utilisable en tâche planifiée ? Pour l'instant non : le code de sortie signale une
  erreur d'exécution, pas un état métier. À revoir si le besoin d'une notification automatique
  apparaît.
- Le mapping `projects` de la configuration reste vide en V1. Sa forme définitive dépend de
  la manière dont l'équipe désignera les reviewers attitrés — un point que les fiches Notion
  laissent ouvert (« qui désigne le reviewer attitré ? »).
- Les fiches laissent plusieurs questions en suspens côté organisation (passation d'un rôle
  de Run, priorisation du backlog Customer value). Certaines auront des conséquences sur
  l'outillage à venir ; aucune ne bloque ce change.
