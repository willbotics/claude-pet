#!/usr/bin/env bash
# Installs the Claude Usage top-bar indicator for GNOME Shell 45-48.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
UUID="claude-usage@local"
DEST="$HOME/.local/share/gnome-shell/extensions/$UUID"

mkdir -p "$DEST"
cp "$HERE"/src/claude_pet/extension/* "$DEST/"

# Enable now if GNOME already knows about it, otherwise add it to the list for next login.
if ! gnome-extensions enable "$UUID" 2>/dev/null; then
  current="$(gsettings get org.gnome.shell enabled-extensions)"
  if [[ "$current" != *"$UUID"* ]]; then
    if [[ "$current" == "@as []" || "$current" == "[]" ]]; then new="['$UUID']"
    else new="${current%]}, '$UUID']"; fi
    gsettings set org.gnome.shell enabled-extensions "$new"
  fi
fi

[[ -f "$HOME/.claude/.credentials.json" ]] || echo "Note: no Claude Code login found. Run 'claude' and log in first."
echo "Installed. Log out and back in (or on X11: Alt+F2, type r, Enter) to see it in the top bar."
