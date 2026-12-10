#!/usr/bin/env bash
# Lint plugin QML against the installed Omarchy shell. Plugins import `qs.Commons`/`qs.Ui`,
# so qmllint needs an import root that contains `qs` -> the shell directory.
set -euo pipefail
shell_dir="${OMARCHY_PATH:-/usr/share/omarchy}/shell"
qmllint_bin="$(command -v qmllint || echo /usr/lib/qt6/bin/qmllint)"
import_root="$(mktemp -d)"
trap 'rm -rf "$import_root"' EXIT
ln -s "$shell_dir" "$import_root/qs"
"$qmllint_bin" -I "$import_root" -I "$shell_dir" "$@" *.qml
