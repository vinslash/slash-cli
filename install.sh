#!/usr/bin/env bash
#
# Installe la CLI `slash` : vérifie les prérequis, pose un symlink vers bin/slash.
#
# Il n'y a rien à compiler ni à télécharger : Node 24 exécute les .ts du dépôt
# directement. Ce script ne fait donc que deux choses — constater que le poste a
# ce qu'il faut, et rendre `slash` appelable depuis le PATH.
#
# Compatible bash 3.2 (celui que livre macOS) : pas de `declare -A`, pas de
# `mapfile`, pas de `${var^^}`, pas de `readlink -f`, pas de `sort -V`.

set -euo pipefail

# ---------------------------------------------------------------------------
# Affichage
# ---------------------------------------------------------------------------

if [ -t 1 ]; then
  C_RESET=$'\033[0m'
  C_BOLD=$'\033[1m'
  C_DIM=$'\033[2m'
  C_RED=$'\033[31m'
  C_GREEN=$'\033[32m'
  C_YELLOW=$'\033[33m'
else
  C_RESET=''
  C_BOLD=''
  C_DIM=''
  C_RED=''
  C_GREEN=''
  C_YELLOW=''
fi

say()  { printf '%s\n' "$*"; }
ok()   { printf '%s✓%s %s\n' "$C_GREEN" "$C_RESET" "$*"; }
warn() { printf '%s!%s %s\n' "$C_YELLOW" "$C_RESET" "$*" >&2; }
err()  { printf '%s✗%s %s\n' "$C_RED" "$C_RESET" "$*" >&2; }
step() { printf '%s%s%s\n' "$C_BOLD" "$*" "$C_RESET"; }
hint() { printf '  %s%s%s\n' "$C_DIM" "$*" "$C_RESET" >&2; }

die() {
  err "$*"
  exit 1
}

usage() {
  cat <<'EOF'
Usage: ./install.sh [--dry-run] [--help]

Installe la CLI `slash` en posant un symlink vers le bin/slash de ce dépôt.
Aucun build, aucun téléchargement, aucun sudo.

Options
  --dry-run   Montre ce qui serait fait, sans rien modifier.
  --help      Affiche cette aide.

Variables d'environnement
  SLASH_BIN_DIR   Répertoire où poser le symlink.
                  Défaut : ~/.local/bin (créé au besoin).

Prérequis vérifiés
  node >= 24   type stripping natif des .ts, `node --test`, fetch native
  git          la mise à jour de la CLI est un `git pull`
  gh           authentifié : la CLI lui délègue le jeton GitHub

Mise à jour ultérieure
  git pull — et rien d'autre.
EOF
}

# ---------------------------------------------------------------------------
# Arguments
# ---------------------------------------------------------------------------

DRY_RUN=0

while [ "$#" -gt 0 ]; do
  case "$1" in
    --dry-run) DRY_RUN=1 ;;
    -h|--help) usage; exit 0 ;;
    *)
      err "Option inconnue : $1"
      hint "Voir ./install.sh --help"
      exit 2
      ;;
  esac
  shift
done

# ---------------------------------------------------------------------------
# Racine du dépôt
#
# Résolue depuis l'emplacement de ce script, jamais codée en dur : le dépôt est
# cloné où chacun le veut. `readlink -f` n'existe pas sur macOS, on déroule donc
# la chaîne de symlinks à la main.
# ---------------------------------------------------------------------------

resolve_path() {
  # Affiche le chemin absolu de "$1", symlinks déréférencés.
  target="$1"
  hops=0
  while [ -L "$target" ]; do
    hops=$((hops + 1))
    if [ "$hops" -gt 40 ]; then
      die "Boucle de symlinks en résolvant $1"
    fi
    link_dir=$(cd -P "$(dirname "$target")" && pwd)
    target=$(readlink "$target")
    case "$target" in
      /*) ;;
       *) target="$link_dir/$target" ;;
    esac
  done
  link_dir=$(cd -P "$(dirname "$target")" && pwd)
  printf '%s\n' "$link_dir/$(basename "$target")"
}

SCRIPT_PATH=$(resolve_path "$0")
REPO_ROOT=$(dirname "$SCRIPT_PATH")
SLASH_BIN="$REPO_ROOT/bin/slash"

# ---------------------------------------------------------------------------
# Prérequis
#
# On les vérifie tous avant d'abandonner : un dev à qui il manque node ET gh
# préfère l'apprendre en une fois.
# ---------------------------------------------------------------------------

NODE_MIN_MAJOR=24
problems=0

node_major_version() {
  raw=$(node -v 2>/dev/null) || return 1
  raw=${raw#v}
  raw=${raw%%.*}
  case "$raw" in
    ''|*[!0-9]*) return 1 ;;
  esac
  printf '%s\n' "$raw"
}

step "Prérequis"

if ! command -v node >/dev/null 2>&1; then
  err "node introuvable — il faut Node >= $NODE_MIN_MAJOR"
  hint "macOS  : brew install node"
  hint "Linux  : https://github.com/nodesource/distributions"
  hint "nvm    : nvm install $NODE_MIN_MAJOR && nvm alias default $NODE_MIN_MAJOR"
  problems=$((problems + 1))
else
  node_major=$(node_major_version || true)
  if [ -z "${node_major:-}" ]; then
    err "Version de node illisible : $(node -v 2>&1)"
    problems=$((problems + 1))
  elif [ "$node_major" -lt "$NODE_MIN_MAJOR" ]; then
    err "node $(node -v) est trop ancien — il faut >= $NODE_MIN_MAJOR"
    hint "Node $NODE_MIN_MAJOR exécute les .ts directement : c'est ce qui dispense de build."
    hint "nvm install $NODE_MIN_MAJOR && nvm alias default $NODE_MIN_MAJOR"
    problems=$((problems + 1))
  else
    ok "node $(node -v)"
  fi
fi

if ! command -v git >/dev/null 2>&1; then
  err "git introuvable — la mise à jour de la CLI se fait par git pull"
  hint "macOS : xcode-select --install"
  hint "Linux : apt install git (ou l'équivalent de ta distribution)"
  problems=$((problems + 1))
else
  ok "git $(git --version | awk '{print $3}')"
fi

if ! command -v gh >/dev/null 2>&1; then
  err "gh introuvable — la CLI lui délègue l'authentification GitHub"
  hint "macOS : brew install gh"
  hint "Linux : https://github.com/cli/cli/blob/trunk/docs/install_linux.md"
  problems=$((problems + 1))
elif ! gh auth status >/dev/null 2>&1; then
  err "gh est installé mais pas authentifié"
  hint "gh auth login"
  problems=$((problems + 1))
else
  ok "gh authentifié"
fi

if [ ! -e "$SLASH_BIN" ]; then
  if [ "$DRY_RUN" -eq 1 ]; then
    warn "$SLASH_BIN est absent — le symlink pointerait dans le vide"
  else
    err "$SLASH_BIN est absent : ce dépôt est incomplet"
    hint "Vérifie que le clone est à jour : git -C \"$REPO_ROOT\" pull"
    problems=$((problems + 1))
  fi
elif [ ! -x "$SLASH_BIN" ]; then
  err "$SLASH_BIN n'est pas exécutable"
  hint "chmod +x \"$SLASH_BIN\""
  problems=$((problems + 1))
else
  ok "bin/slash présent"
fi

if [ "$problems" -gt 0 ]; then
  say ''
  die "$problems prérequis non satisfait(s) — rien n'a été installé."
fi

# ---------------------------------------------------------------------------
# Répertoire cible
#
# Jamais /usr/local/bin, jamais sudo : l'installation reste dans le HOME de
# l'utilisateur, et donc réversible d'un `rm`.
# ---------------------------------------------------------------------------

if [ -n "${SLASH_BIN_DIR:-}" ]; then
  BIN_DIR="$SLASH_BIN_DIR"
  BIN_DIR_ORIGIN='SLASH_BIN_DIR'
else
  BIN_DIR="$HOME/.local/bin"
  BIN_DIR_ORIGIN='défaut'
fi

LINK="$BIN_DIR/slash"

say ''
step "Installation"
say "  dépôt          $REPO_ROOT"
say "  symlink        $LINK -> $SLASH_BIN  ($BIN_DIR_ORIGIN)"

# ---------------------------------------------------------------------------
# Un `slash` existe-t-il déjà ?
# ---------------------------------------------------------------------------

already_installed=0

check_existing() {
  # $1 = chemin d'un `slash` existant, $2 = comment on l'a trouvé
  existing_target=$(resolve_path "$1")
  if [ "$existing_target" = "$SLASH_BIN" ]; then
    already_installed=1
    return 0
  fi
  say ''
  err "Un autre \`slash\` occupe déjà la place ($2)."
  hint "trouvé  : $1"
  # Un symlink : on montre aussi sa cible, c'est elle qui identifie l'outil.
  if [ "$existing_target" != "$1" ]; then
    hint "pointe  : $existing_target"
  fi
  hint "attendu : $SLASH_BIN"
  say '' >&2
  hint "Je ne l'écrase pas : c'est peut-être un autre outil, ou un second clone"
  hint "de ce dépôt. À toi de trancher :"
  hint "  · retirer l'ancien    : rm \"$1\""
  hint "  · installer ailleurs  : SLASH_BIN_DIR=~/bin ./install.sh"
  exit 1
}

if [ -e "$LINK" ] || [ -L "$LINK" ]; then
  check_existing "$LINK" "à l'emplacement cible"
elif command -v slash >/dev/null 2>&1; then
  check_existing "$(command -v slash)" "dans le PATH"
fi

# ---------------------------------------------------------------------------
# Pose du symlink
# ---------------------------------------------------------------------------

if [ "$already_installed" -eq 1 ]; then
  say ''
  ok "Déjà installé, rien à faire."
elif [ "$DRY_RUN" -eq 1 ]; then
  say ''
  say "  [dry-run] mkdir -p \"$BIN_DIR\""
  say "  [dry-run] ln -s \"$SLASH_BIN\" \"$LINK\""
else
  mkdir -p "$BIN_DIR"
  ln -s "$SLASH_BIN" "$LINK"
  say ''
  ok "Symlink posé."
fi

# ---------------------------------------------------------------------------
# Le répertoire cible est-il dans le PATH ?
#
# On affiche la ligne à ajouter, on n'édite pas le fichier de conf du shell :
# c'est le fichier de l'utilisateur, pas le nôtre.
# ---------------------------------------------------------------------------

in_path=0
case ":$PATH:" in
  *":$BIN_DIR:"*) in_path=1 ;;
esac

if [ "$in_path" -eq 0 ]; then
  case "$(basename "${SHELL:-}")" in
    zsh)  shell_rc="$HOME/.zshrc" ;;
    bash) shell_rc="$HOME/.bashrc" ;;
    *)    shell_rc='' ;;
  esac

  say ''
  warn "$BIN_DIR n'est pas dans ton PATH : \`slash\` ne sera pas trouvé."
  if [ -n "$shell_rc" ]; then
    hint "Ajoute cette ligne à $shell_rc :"
  else
    hint "Ajoute cette ligne au fichier de configuration de ton shell :"
  fi
  say '' >&2
  # shellcheck disable=SC2016 # $PATH doit rester littéral : c'est la ligne à copier.
  printf '    export PATH="%s:$PATH"\n' "$BIN_DIR" >&2
  say '' >&2
  if [ -n "$shell_rc" ]; then
    hint "puis : source $shell_rc"
  else
    hint "puis recharge ton shell."
  fi
fi

# ---------------------------------------------------------------------------
# État du poste, tout de suite
# ---------------------------------------------------------------------------

say ''
step "slash doctor"

if [ "$DRY_RUN" -eq 1 ]; then
  say "  [dry-run] $LINK doctor"
  say ''
  ok "Dry-run terminé : rien n'a été modifié."
  exit 0
fi

set +e
"$LINK" doctor
doctor_status=$?
set -e

say ''
if [ "$doctor_status" -eq 0 ]; then
  ok "slash est installé. \`slash pr stale\` pour commencer."
else
  warn "slash est installé, mais doctor signale des points à régler (code $doctor_status)."
fi

exit 0
