## ADDED Requirements

### Requirement: La commande liste les pull requests en attente au-delà d'un seuil

Le système SHALL fournir une commande `slash pr stale` qui restitue les pull requests
ouvertes dont l'attente de relecture dépasse un seuil, exprimé en heures.

Le seuil SHALL valoir 24 heures par défaut, valeur issue de la fiche du Goal volant, et
SHALL être surchargeable par `--hours`.

Les pull requests à l'état `reviewed` MUST NOT apparaître dans la sortie.

Les résultats SHALL être triés de la plus longue attente à la plus courte : c'est l'ordre
dans lequel le titulaire du rôle doit les traiter.

#### Scenario: Seuil par défaut

- **WHEN** l'utilisateur lance `slash pr stale` sans option
- **THEN** les PR dont l'attente dépasse 24 h sont listées
- **AND** les PR relues et celles sous le seuil sont absentes

#### Scenario: Seuil explicite

- **WHEN** l'utilisateur lance `slash pr stale --hours 4`
- **THEN** le seuil appliqué est de 4 heures

#### Scenario: Rien à signaler

- **WHEN** aucune PR ne dépasse le seuil
- **THEN** la commande le dit explicitement en une ligne
- **AND** le code de sortie est 0, car l'absence de retard est un succès

### Requirement: Le périmètre scanné est le repo par défaut, extensible à l'organisation

Le système SHALL scanner par défaut le seul dépôt désigné par la configuration
(`slash-interim`).

Le système SHALL accepter `--repo <nom>` pour cibler un autre dépôt de l'organisation, et
`--all` pour scanner tous les dépôts non archivés de l'organisation.

Les pull requests à l'état de brouillon MUST NOT apparaître dans la sortie, quel que soit
le périmètre : un brouillon n'est pas soumis à relecture.

La sortie SHALL indiquer le périmètre effectivement scanné, afin qu'un résultat vide ne
puisse pas être confondu avec un périmètre trop étroit.

#### Scenario: Périmètre par défaut

- **WHEN** l'utilisateur lance `slash pr stale` sans `--repo` ni `--all`
- **THEN** seul le dépôt par défaut de la configuration est interrogé
- **AND** la sortie nomme ce périmètre

#### Scenario: Toute l'organisation

- **WHEN** l'utilisateur lance `slash pr stale --all`
- **THEN** tous les dépôts non archivés de l'organisation sont interrogés
- **AND** les PR en retard des autres dépôts apparaissent

#### Scenario: Brouillons exclus

- **WHEN** un dépôt contient une pull request à l'état de brouillon plus ancienne que le seuil
- **THEN** cette pull request n'apparaît pas

### Requirement: La commande distingue visuellement les attentes des PR orphelines

Le système SHALL présenter séparément les pull requests `waiting` et les pull requests
`orphan`, la seconde catégorie appelant une assignation de relecteur plutôt qu'une relance.

Cette séparation SHALL empêcher les montées de version automatiques, dépourvues de
relecteur sollicité, de noyer la liste des retards de relecture réels.

#### Scenario: Bumps automatiques sans relecteur

- **WHEN** le périmètre scanné contient des pull requests de montée de version sans aucun
  relecteur sollicité
- **THEN** elles n'apparaissent pas parmi les retards de relecture
- **AND** elles sont restituées comme orphelines si elles dépassent le seuil

### Requirement: La commande peut restreindre aux pull requests dont je suis relecteur

Le système SHALL accepter `--reviewer <login>` pour ne garder que les pull requests dont ce
login est relecteur sollicité, et SHALL accepter `@me` comme alias résolu vers le compte
authentifié.

Ce filtre SHALL servir la fiche du Reviewer attitré, dont le périmètre est son projet et non
l'ensemble de l'équipe.

#### Scenario: Mes relectures en retard

- **WHEN** l'utilisateur lance `slash pr stale --reviewer @me`
- **THEN** seules les PR dont il est relecteur sollicité apparaissent
- **AND** les pull requests orphelines sont écartées, n'ayant aucun relecteur

#### Scenario: Login sans aucune relecture attribuée

- **WHEN** le login passé n'est relecteur d'aucune pull request
- **THEN** la sortie est vide plutôt que non filtrée

### Requirement: La sortie est lisible par un humain et exploitable par un programme

Le système SHALL produire par défaut une sortie tabulaire lisible en terminal, indiquant au
minimum le dépôt, le numéro, la durée d'attente, les relecteurs sollicités et l'URL.

Le système SHALL accepter `--json` pour produire la même information en JSON sur la sortie
standard, sans aucun autre contenu, afin de rester composable.

En mode `--json`, tout message d'information MUST être écrit sur la sortie d'erreur.

#### Scenario: Composition avec un autre outil

- **WHEN** l'utilisateur lance `slash pr stale --json | jq '.[].url'`
- **THEN** la sortie standard est un JSON valide
- **AND** aucun message d'information ne la pollue

#### Scenario: Sortie redirigée

- **WHEN** la sortie standard n'est pas un terminal, ou que `NO_COLOR` est défini
- **THEN** aucune séquence d'échappement de couleur ni d'hyperlien n'est émise
- **AND** les URL des pull requests sont écrites en clair, l'information n'étant
  plus atteignable par un clic

### Requirement: La référence de chaque pull request est cliquable en terminal

Le système SHALL rendre la colonne identifiant la pull request cliquable vers son
URL, au moyen d'un hyperlien de terminal (OSC 8), lorsque la sortie est un terminal
et que la couleur est autorisée.

Le calcul de largeur des colonnes MUST ignorer les séquences d'hyperlien : une URL
compte de cinquante à soixante-dix caractères, la cellule affichée en compte moins
de vingt, et l'écart décalerait toutes les colonnes suivantes.

La zone cliquable MUST NOT s'étendre sur les espaces de rembourrage.

Un terminal qui ignore OSC 8 SHALL afficher le texte nu, sans dégradation visible.

#### Scenario: Terminal gérant les hyperliens

- **WHEN** la sortie est un terminal et que la couleur est autorisée
- **THEN** la référence de chaque pull request est cliquable vers son URL
- **AND** la liste d'URL sous le tableau est omise, étant devenue redondante

#### Scenario: Alignement préservé

- **WHEN** les pull requests affichées ont des URL de longueurs très différentes
- **THEN** toutes les colonnes restent alignées
