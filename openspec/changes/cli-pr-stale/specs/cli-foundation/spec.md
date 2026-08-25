## ADDED Requirements

### Requirement: La CLI s'installe et se met à jour sans build ni dépendance

Le système MUST NOT comporter de dépendance de production ni de développement. Cet invariant
est structurant : il réduit l'installation sur les postes de l'équipe à un clone et un lien
symbolique, et la mise à jour à un `git pull`.

Le système SHALL s'appuyer exclusivement sur la bibliothèque standard de Node 24 :
exécution directe des fichiers TypeScript par retrait de types, `node --test` comme runner
de tests, `fetch` native pour les appels réseau.

Le système MUST NOT nécessiter d'étape de compilation, ni avant l'installation, ni après
une mise à jour.

Toute introduction de dépendance SHALL faire l'objet d'un arbitrage explicite documenté.

#### Scenario: Installation à froid

- **WHEN** un membre de l'équipe clone le dépôt et lance `./install.sh`
- **THEN** la commande `slash` est disponible dans son PATH
- **AND** aucune installation de paquet n'a eu lieu

#### Scenario: Mise à jour

- **WHEN** un membre de l'équipe lance `git pull` dans le dépôt
- **THEN** la version mise à jour est active à l'invocation suivante
- **AND** aucune étape supplémentaire n'est requise

#### Scenario: Portabilité

- **WHEN** la CLI est installée sur macOS ou sur Linux
- **THEN** elle fonctionne à l'identique
- **AND** aucun script ne dépend de `date -d`, de `date -j`, ni d'une syntaxe bash
  postérieure à la version 3.2

### Requirement: L'authentification est déléguée à l'outil déjà installé

Le système SHALL obtenir son jeton GitHub auprès de `gh auth token`.

Le système MUST NOT stocker de secret dans le dépôt, ni exiger la distribution d'une
variable d'environnement contenant un jeton.

Un jeton MUST NOT apparaître dans un message d'erreur, un journal, ou une trace de débogage.

#### Scenario: Utilisateur non authentifié

- **WHEN** `gh` est installé mais l'utilisateur n'est pas authentifié
- **THEN** le message d'erreur nomme la commande exacte à taper pour s'authentifier

#### Scenario: Débogage activé

- **WHEN** le mode débogage est activé et qu'une requête est tracée
- **THEN** l'en-tête d'autorisation est masqué

### Requirement: La configuration se superpose du général au particulier

Le système SHALL fusionner la configuration selon cet ordre de priorité croissante :

1. les valeurs par défaut du code ;
2. `slash.config.json` à la racine du dépôt — configuration d'équipe, versionnée ;
3. le fichier de configuration personnel de l'utilisateur, sous son répertoire de
   configuration standard ;
4. les variables d'environnement préfixées `SLASH_` ;
5. les options de la ligne de commande.

L'absence d'un fichier de configuration MUST NOT être une erreur. En revanche, un fichier
présent mais illisible ou mal formé SHALL produire une erreur nommant le fichier et la clé
fautive.

Le système MUST NOT contenir de référence à un utilisateur, un poste ou un chemin personnel.

#### Scenario: Préférence personnelle

- **WHEN** un membre de l'équipe fixe une valeur dans son fichier de configuration personnel
- **THEN** elle prévaut sur la configuration d'équipe
- **AND** une option de ligne de commande prévaut à son tour sur elle

#### Scenario: Configuration invalide

- **WHEN** un fichier de configuration contient une valeur du mauvais type
- **THEN** l'erreur nomme le fichier et la clé concernée

### Requirement: Une option inconnue est refusée, jamais ignorée

Le système SHALL rejeter toute option non reconnue avec un message explicite et un code de
sortie distinct des erreurs d'exécution.

Le système MUST NOT ignorer silencieusement une option inconnue : sur un outil de veille,
une faute de frappe dans un seuil produirait un résultat faux tenu pour vrai.

#### Scenario: Faute de frappe sur une option

- **WHEN** l'utilisateur lance `slash pr stale --hour 24`
- **THEN** la commande échoue en nommant l'option inconnue
- **AND** le code de sortie signale une erreur d'usage, distincte d'une erreur d'exécution

### Requirement: L'aide est engendrée depuis la déclaration des commandes

Le système SHALL exposer une aide à chaque niveau de l'arborescence de commandes, engendrée
depuis une déclaration unique.

L'ajout d'une commande SHALL se limiter à une entrée dans cette déclaration et à un module
dédié, sans duplication de son texte d'aide.

#### Scenario: Aide à chaque niveau

- **WHEN** l'utilisateur demande l'aide à la racine, sur un groupe, ou sur une commande
- **THEN** l'aide correspondante est affichée
- **AND** elle reflète la déclaration des commandes sans texte dupliqué

### Requirement: Un diagnostic permet de vérifier l'environnement

Le système SHALL fournir une commande `slash doctor` qui vérifie et restitue : la version de
Node, la présence de `gh`, l'état de l'authentification, les fichiers de configuration
effectivement chargés avec les valeurs retenues, et l'accès effectif à l'API.

Chaque vérification en échec SHALL être accompagnée du geste à faire pour la corriger.

#### Scenario: Environnement incomplet

- **WHEN** une vérification échoue
- **THEN** la ligne correspondante indique quoi faire
- **AND** le code de sortie est non nul

### Requirement: Le domaine reste séparé des entrées-sorties

Le système SHALL isoler les règles métier dans un domaine dépourvu d'entrées-sorties,
d'accès réseau et de lecture d'horloge.

Cette séparation SHALL rendre chaque règle testable sur des fixtures, sans réseau ni jeton.

#### Scenario: Tests hors ligne

- **WHEN** la suite de tests est exécutée sans accès réseau ni jeton
- **THEN** elle passe intégralement
