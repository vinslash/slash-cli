## ADDED Requirements

### Requirement: Les commandes sont nommées par objet, les rôles sont des vues

Le système SHALL nommer ses commandes d'après l'objet manipulé — `pr`, et à terme `sentry`,
`incident`, `ticket` — et non d'après le rôle qui les consulte.

Le système SHALL exposer les rôles comme des vues qui agrègent des commandes existantes.
Une vue de rôle MUST NOT réimplémenter une règle métier déjà portée par une commande par
objet.

Cette convention répond à un constat des fiches Notion : un même objet est surveillé par
plusieurs rôles avec des filtres différents — les pull requests concernent le Goal volant
pour l'ensemble de l'équipe et le Reviewer attitré pour son seul projet. Une arborescence
par rôle dupliquerait ce code.

#### Scenario: Deux rôles, un même objet

- **WHEN** le Goal volant et le Reviewer attitré consultent les pull requests en retard
- **THEN** la même règle métier est appliquée
- **AND** seuls les filtres appliqués diffèrent

#### Scenario: Ajout d'une commande

- **WHEN** un nouveau besoin de veille portant sur un objet existant est outillé
- **THEN** il s'ajoute comme option ou sous-commande de cet objet
- **AND** les vues de rôle concernées l'agrègent sans le réimplémenter

### Requirement: Une vue de rôle annonce ce qu'elle ne couvre pas encore

Le système SHALL fournir une vue `slash role volant` restituant les indicateurs de la fiche
du Goal volant.

Cette vue SHALL énumérer les volets de la fiche qui ne sont pas encore outillés et les
signaler comme tels.

La vue MUST NOT laisser croire à une couverture complète de la fiche : un titulaire de rôle
qui prend une vue partielle pour une vue exhaustive manquerait précisément ce que le rôle
existe pour attraper.

#### Scenario: Volet outillé et volets manquants

- **WHEN** l'utilisateur lance `slash role volant`
- **THEN** les pull requests en attente au-delà de 24 h sont restituées
- **AND** les volets « incidents sans preneur » et « projets en difficulté » sont
  explicitement signalés comme non outillés

#### Scenario: Cycle calme

- **WHEN** aucun indicateur ne remonte d'anomalie
- **THEN** la vue le dit explicitement
- **AND** le code de sortie est 0, un cycle calme étant le fonctionnement attendu du rôle
