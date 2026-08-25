## ADDED Requirements

### Requirement: L'attente de relecture se compte depuis la mise à disposition, pas depuis l'ouverture

Le système SHALL calculer l'instant depuis lequel une pull request attend une relecture
comme le plus récent des trois instants suivants :

1. la sortie de l'état brouillon (`ReadyForReviewEvent`), ou à défaut l'ouverture de la PR ;
2. la dernière demande de relecture (`ReviewRequestedEvent`) ;
3. le dernier push, s'il est postérieur à la dernière relecture soumise.

Le système MUST NOT utiliser la date d'ouverture de la pull request comme mesure de
l'attente. Une PR ancienne dont la relecture a été redemandée récemment n'attend que depuis
cette redemande.

#### Scenario: Relecture demandée puis jamais faite

- **WHEN** une PR a été mise à disposition, une relecture demandée le 20/08 à 12:57, et
  aucune relecture n'a été soumise depuis
- **THEN** l'attente est comptée depuis le 20/08 à 12:57
- **AND** la date d'ouverture de la PR (20/08 à 12:49) est ignorée

#### Scenario: Vieille PR dont la relecture a été redemandée

- **WHEN** une PR ouverte depuis 79 h voit sa relecture redemandée 4 h avant l'instant de
  référence
- **THEN** l'attente vaut 4 h, et non 79 h

#### Scenario: PR jamais passée par l'état brouillon

- **WHEN** une PR n'a aucun `ReadyForReviewEvent` dans son historique
- **THEN** son ouverture fait office de mise à disposition
- **AND** une demande de relecture postérieure prévaut sur cette ouverture

#### Scenario: Un push postérieur à la dernière relecture relance le compteur

- **WHEN** la dernière relecture a été soumise à 14:42 et un push a eu lieu à 15:30
- **THEN** l'attente est comptée depuis 15:30
- **AND** la relecture de 14:42 ne compte plus, car elle ne porte plus sur le diff courant

### Requirement: L'attente est qualifiée en trois états distincts

Le système SHALL qualifier chaque pull request non brouillon par exactement un état parmi
`waiting`, `orphan` et `reviewed`, chacun appelant une action différente :

- `waiting` — des relecteurs sont sollicités et aucun n'a relu depuis le début de l'attente.
  C'est le retard de relecture au sens de la fiche du Goal volant.
- `orphan` — aucun relecteur n'est sollicité. Ce n'est pas un retard de relecteur mais un
  oubli d'assignation.
- `reviewed` — une relecture a été soumise depuis le début de l'attente.

Le système MUST NOT réduire cette qualification à un booléen : `orphan` et `waiting`
demandent des gestes différents de la part du titulaire du rôle.

#### Scenario: Relecteurs sollicités, aucune relecture

- **WHEN** une PR a au moins un relecteur sollicité et aucune relecture soumise depuis le
  début de l'attente
- **THEN** son état est `waiting`
- **AND** les relecteurs sollicités sont restitués

#### Scenario: Aucun relecteur sollicité

- **WHEN** une PR n'a aucun relecteur sollicité
- **THEN** son état est `orphan`
- **AND** la liste des relecteurs en attente est vide

#### Scenario: Relue alors qu'un relecteur reste sollicité

- **WHEN** une PR a été approuvée par une personne mais conserve un autre relecteur sollicité
- **THEN** son état est `reviewed`
- **AND** elle n'est pas signalée, car elle n'est pas bloquée faute de relecteur

### Requirement: Seules les relectures qui portent encore sont prises en compte

Le système SHALL ignorer les relectures qui ne portent plus, afin de ne pas masquer une
attente réelle :

- une relecture commencée mais non soumise (`PENDING`, sans date de soumission) ;
- une relecture explicitement invalidée (`DISMISSED`).

#### Scenario: Relecture commencée mais non soumise

- **WHEN** la seule relecture d'une PR est à l'état `PENDING`
- **THEN** cette relecture est ignorée
- **AND** l'état de la PR reste `waiting`

#### Scenario: Relecture invalidée

- **WHEN** la seule relecture d'une PR a été invalidée (`DISMISSED`)
- **THEN** cette relecture est ignorée
- **AND** l'état de la PR reste `waiting`, car elle a de nouveau besoin d'un relecteur

### Requirement: La règle métier est pure et testée sur des captures réelles

Le module portant cette règle MUST NOT effectuer d'entrée-sortie, d'accès réseau, ni lire
l'horloge système : l'instant de référence SHALL être passé en paramètre.

La règle SHALL être couverte par des tests s'appuyant sur des captures réelles de pull
requests de l'organisation, conservées en fixtures, et non sur des cas fabriqués. Un faux
positif est plus grave qu'un oubli : si la liste n'est pas fiable, le titulaire du rôle
cesse de s'en servir.

#### Scenario: Déterminisme

- **WHEN** la même pull request et le même instant de référence sont fournis deux fois
- **THEN** le résultat est identique

#### Scenario: Non-régression sur le faux positif connu

- **WHEN** la suite de tests est exécutée sur les fixtures réelles
- **THEN** la PR ancienne mais relue récemment est qualifiée `reviewed`
- **AND** un test atteste qu'un filtre naïf sur l'âge d'ouverture l'aurait signalée à tort
