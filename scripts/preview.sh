#!/usr/bin/env bash
# Render the bar widget and its popup from the built-in synthetic preview snapshot
# (Model.buildPreviewSnapshot): no config.json, API keys, wallet or network needed.
#
#   scripts/preview.sh [state] [tab] [out.png]
#     state: key (default) | global | urgent | error
#     tab:   overview (default) | keys | leaderboard
#     out:   preview.png (default)
#
# Modeled on `omarchy agent look plugin`, which captures only the bar strip.
set -euo pipefail

state="${1:-key}"
tab="${2:-overview}"
out="$(realpath -m "${3:-preview.png}")"
plugin="$(cd "$(dirname "$0")/.." && pwd)"
shell_dir="${OMARCHY_PATH:-/usr/share/omarchy}/shell"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/config"
for item in "$shell_dir"/*; do
  [[ $(basename "$item") == "shell.qml" ]] || ln -s "$item" "$work/config/$(basename "$item")"
done

cat >"$work/config/shell.qml" <<EOF
import QtQuick
import Quickshell
import qs.Commons as Commons

ShellRoot {
  id: root
  property var widget
  property int step: 0

  Commons.Translations { id: translations; directory: "file://$plugin/i18n" }

  FloatingWindow {
    implicitWidth: 430
    implicitHeight: 1200
    color: Commons.Color.background

    Rectangle {
      id: frame
      width: 430
      height: card.y + card.height + 16
      color: Commons.Color.background

      Rectangle {
        id: barStrip
        x: 12; y: 18; width: 406; height: Commons.Style.bar.sizeHorizontal + 4
        color: Commons.Color.bar.background
        border.width: 1
        border.color: Commons.Color.muted
        radius: Commons.Style.cornerRadius
        Item { id: host; anchors.fill: parent; anchors.rightMargin: 8 }
      }

      Rectangle {
        id: card
        x: 12; y: barStrip.y + barStrip.height + 8; width: 406
        height: (content.item ? content.item.implicitHeight : 0) + 24
        color: Commons.Color.popups.background
        border.width: 2
        border.color: Commons.Color.popups.border
        radius: Commons.Style.cornerRadius
        Item { id: content; property var item; x: 12; y: 12; width: parent.width - 24 }
      }
    }
  }

  Timer {
    interval: 700
    repeat: true
    running: true
    onTriggered: {
      if (root.step === 0) {
        const widgetComponent = Qt.createComponent("file://$plugin/BarWidget.qml")
        root.widget = widgetComponent.createObject(host, {
          moduleName: "preview", height: Commons.Style.bar.sizeHorizontal,
          previewState: "$state", previewTab: "$tab"
        })
        if (!root.widget) {
          console.log("PREVIEW_ERROR " + widgetComponent.errorString())
          Qt.quit()
          return
        }
        root.widget.anchors.verticalCenter = host.verticalCenter
        root.widget.anchors.right = host.right
        const w = root.widget
        const popupComponent = Qt.createComponent("file://$plugin/PopupContent.qml")
        content.item = popupComponent.createObject(content, {
          width: content.width, strings: translations, snapshot: w.snapshot, keyList: w.keyList,
          activeKey: w.activeKey, activeKeyQuota: w.activeKeyQuota, globalData: w.globalData,
          globalQuota: w.globalQuota, walletData: w.walletData, leaderboardData: w.leaderboardData,
          resetInfo: w.resetInfo, showKeyBalance: w.showKeyBalance, refreshing: false,
          modeBadgeText: w.modeBadgeText, severity: w.severity, warnPercent: w.warnPercent,
          urgentPercent: w.urgentPercent, activeTab: w.activeTab
        })
        if (!content.item) {
          console.log("PREVIEW_ERROR " + popupComponent.errorString())
          Qt.quit()
        }
      } else if (root.step === 2) {
        frame.grabToImage(function(result) {
          result.saveToFile("$work/shot.png")
          console.log("PREVIEW_SAVED")
          Qt.quit()
        })
      }
      root.step++
    }
  }
}
EOF

QT_QPA_PLATFORM=offscreen QT_QUICK_BACKEND=software QT_QPA_PLATFORMTHEME= QT_STYLE_OVERRIDE= \
  timeout 20 quickshell -p "$work/config" --no-color >"$work/log" 2>&1 </dev/null || true

# Surface QML problems from this plugin only (the offscreen PopupCard panel can't load; that's expected).
grep -E "PREVIEW_ERROR|@shell.qml|$plugin" "$work/log" | grep -v "PanelWindow" >&2 || true
if [[ ! -s $work/shot.png ]]; then
  echo "Preview render failed; log:" >&2
  cat "$work/log" >&2
  exit 1
fi
cp "$work/shot.png" "$out"
echo "$out"
