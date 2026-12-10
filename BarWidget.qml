pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Io
import qs.Commons as Commons
import qs.Ui as Ui
import "Model.js" as Model

Ui.BarWidget {
  id: root
  moduleName: "io.github.majjhima.a0t-llm-api-usage"

  Commons.Translations {
    id: translations
    directory: Qt.resolvedUrl("i18n")
  }

  // Preview overrides for `omarchy agent look plugin --set ...`
  property string previewState: ""
  property string previewTab: ""
  property bool previewOpen: false
  property bool previewShowMetrics: false

  // ---------------------------------------------------------------- state

  readonly property string fetcherPath: Qt.resolvedUrl("dist/fetch-a0t.mjs").toString().replace(/^file:\/\//, "")
  readonly property string dashboardUrl: "https://www.agent-zero.ai/p/community/api-dashboard/"
  readonly property string configFilePath: {
    const xdg = String(Quickshell.env("XDG_CONFIG_HOME") || "").trim()
    const base = xdg !== "" ? xdg : (String(Quickshell.env("HOME") || "") + "/.config")
    return base + "/omarchy-a0t-llm-api-usage/config.json"
  }
  readonly property int maxOutputBytes: 512 * 1024

  property var liveSnapshot: Model.emptySnapshot()
  property double nowMs: Date.now()
  property bool refreshing: false
  property bool popupOpen: false
  property bool tabChosenByUser: false
  property string activeTab: "keys"
  property string activeKeyId: ""

  readonly property var snapshot: root.previewState !== ""
    ? Model.buildPreviewSnapshot(root.previewState, root.nowMs)
    : root.liveSnapshot
  readonly property var cfg: snapshot && snapshot.config ? snapshot.config : Model.defaultPluginConfig()

  readonly property bool showKeyBalance: cfg.showKeyBalance
  readonly property bool showBarBalance: cfg.showBarBalance
  readonly property bool showBarPercent: cfg.showBarPercent
  readonly property bool showBarMultiplier: cfg.showBarMultiplier
  readonly property int refreshIntervalSec: cfg.refreshIntervalSec
  readonly property bool autoRefresh: cfg.autoRefresh
  readonly property int warnPercent: cfg.warnPercent
  readonly property int urgentPercent: cfg.urgentPercent

  readonly property string effectiveKeyId: root.activeKeyId
  readonly property var keyList: snapshot && Array.isArray(snapshot.keys) ? snapshot.keys : []
  readonly property var activeKey: root.showKeyBalance
    ? Model.selectActiveKey(root.keyList, root.effectiveKeyId)
    : null
  readonly property var globalData: snapshot ? snapshot.global : null
  readonly property var walletData: snapshot ? snapshot.wallet : null
  readonly property var leaderboardData: snapshot ? snapshot.leaderboard : null

  readonly property bool sessionLocked: !!root.bar && root.bar.sessionLocked === true
  readonly property bool barActive: root.visible && !root.underFullscreen
    && (!root.bar || (!root.bar.barHidden && !root.sessionLocked))

  readonly property bool opened: root.popupOpen || root.previewOpen

  readonly property color foreground: root.bar ? root.bar.barForeground : Commons.Color.foreground

  readonly property string barLabel: Model.formatBarLabel(root.snapshot, {
    showBarBalance: root.previewShowMetrics || root.showBarBalance,
    showBarPercent: root.previewShowMetrics || root.showBarPercent,
    showBarMultiplier: root.previewShowMetrics || root.showBarMultiplier,
    selectedKeyId: root.effectiveKeyId,
    showKeyBalance: root.showKeyBalance,
    loading: root.refreshing
  })

  readonly property string severity: Model.evaluateSeverity(root.snapshot, {
    selectedKeyId: root.effectiveKeyId,
    showKeyBalance: root.showKeyBalance,
    warnPercent: root.warnPercent,
    urgentPercent: root.urgentPercent
  })

  readonly property string tooltipSummary: Model.buildTooltipText(root.snapshot, {
    selectedKeyId: root.effectiveKeyId,
    showKeyBalance: root.showKeyBalance,
    nowMs: root.nowMs
  })

  readonly property var activeKeyQuota: root.activeKey ? Model.computeKeyQuota(root.activeKey) : null
  readonly property var globalQuota: root.globalData ? Model.computeGlobalQuota(root.globalData) : null
  readonly property var resetInfo: root.globalData
    ? Model.computeResetInfo(
        root.activeKey && root.activeKey.ok ? root.activeKey.resetAt : "",
        root.globalData.epochPhase,
        root.snapshot.fetchedAtMs,
        root.nowMs
      )
    : null

  readonly property string modeBadgeText: {
    if (root.activeKey) {
      return root.activeKey.ok ? translations.t("mode.key") : translations.t("mode.error")
    }
    if (root.globalData) return translations.t("mode.global")
    return translations.t("mode.error")
  }

  readonly property real contentAlignX: root.vertical ? 0
    : (root.fixedEdge === "end" ? Math.max(0, root.width - button.implicitWidth)
      : (root.fixedEdge === "center" ? Math.max(0, (root.width - button.implicitWidth) / 2) : 0))

  implicitWidth: button.implicitWidth
  implicitHeight: button.implicitHeight

  function open() {
    if (root.sessionLocked) return
    root.popupOpen = true
  }

  function close() {
    root.popupOpen = false
    root.previewOpen = false
  }

  function toggle() {
    if (root.opened) root.close()
    else root.open()
  }

  function selectKey(keyId) {
    root.activeKeyId = String(keyId || "")
  }

  function selectTab(tabId) {
    root.tabChosenByUser = true
    root.activeTab = tabId
  }

  function openDashboard() {
    if (root.bar) {
      root.bar.run("xdg-open " + Commons.Util.shellQuote(root.dashboardUrl))
    }
  }

  function openConfigInEditor() {
    if (!root.bar) return
    root.close()
    root.bar.run(
      "node " + Commons.Util.shellQuote(root.fetcherPath)
        + " --init-config >/dev/null && omarchy-launch-editor "
        + Commons.Util.shellQuote(root.configFilePath)
    )
  }

  function refresh() {
    root.nowMs = Date.now()
    if (root.previewState !== "") return
    if (fetchProc.running) return
    root.refreshing = true
    fetchProc.command = ["node", root.fetcherPath]
    fetchProc.running = true
    fetchTimeout.restart()
  }

  function applyOutput(rawText) {
    fetchTimeout.stop()
    const text = String(rawText || "").trim()
    if (text === "" || text.length > root.maxOutputBytes) {
      root.liveSnapshot = Model.normalizeSnapshot({
        ok: false,
        fetchedAtMs: Date.now(),
        error: text === "" ? "Empty response from fetcher" : "Fetcher response exceeded size cap"
      })
      return
    }
    try {
      const parsed = JSON.parse(text)
      const next = Model.normalizeSnapshot(parsed)
      root.liveSnapshot = next
      if (!root.tabChosenByUser && root.previewTab === "") {
        root.activeTab = next.keys.length > 0 ? "overview" : "keys"
      }
    } catch (e) {
      root.liveSnapshot = Model.normalizeSnapshot({
        ok: false,
        fetchedAtMs: Date.now(),
        error: "Malformed JSON from fetcher"
      })
    }
  }

  onSessionLockedChanged: {
    if (root.sessionLocked && root.popupOpen) root.popupOpen = false
  }

  onBarActiveChanged: {
    if (root.barActive && root.previewState === "" && root.liveSnapshot.fetchedAtMs === 0) {
      root.refresh()
    }
  }

  onPopupOpenChanged: {
    root.nowMs = Date.now()
    if (root.popupOpen && root.previewState === "") {
      root.refresh()
    }
  }

  onPreviewTabChanged: {
    if (root.previewTab === "overview" || root.previewTab === "keys" || root.previewTab === "leaderboard") {
      root.activeTab = root.previewTab
    }
  }

  Component.onCompleted: {
    if (root.previewTab !== "") {
      root.activeTab = root.previewTab
    }
    if (root.previewState === "" && root.barActive) {
      root.refresh()
    }
  }

  // ---------------------------------------------------------------- config watch, process & timers

  // Watch config.json for saves without ever loading secret text into QML memory.
  FileView {
    id: configWatcher
    path: root.configFilePath
    watchChanges: true
    preload: false
    printErrors: false
    onFileChanged: {
      configWatcher.reload()
      root.refresh()
    }
  }

  Process {
    id: fetchProc
    running: false
    command: ["node", root.fetcherPath]

    stdout: StdioCollector {
      waitForEnd: true
      onStreamFinished: root.applyOutput(text)
    }

    stderr: StdioCollector {
      waitForEnd: true
      onStreamFinished: {
        if (text && text.trim() !== "") {
          console.warn("a0t-llm-api-usage", Model.sanitizePlainText(text, 160))
        }
      }
    }

    onExited: {
      fetchTimeout.stop()
      root.refreshing = false
    }
  }

  Timer {
    id: fetchTimeout
    interval: 30000
    repeat: false
    onTriggered: {
      if (fetchProc.running) {
        fetchProc.running = false
        root.refreshing = false
        root.liveSnapshot = Model.normalizeSnapshot({
          ok: false,
          fetchedAtMs: Date.now(),
          error: "Refresh timed out after 30s"
        })
      }
    }
  }

  Timer {
    id: pollTimer
    interval: root.refreshIntervalSec * 1000
    repeat: true
    running: root.autoRefresh && root.barActive && root.previewState === ""
    onTriggered: root.refresh()
  }

  Timer {
    id: tickTimer
    interval: 60000
    repeat: true
    running: root.barActive || root.opened
    onTriggered: root.nowMs = Date.now()
  }

  // ---------------------------------------------------------------- bar trigger

  Ui.BarIconButton {
    id: button
    x: root.contentAlignX
    y: 0
    height: root.vertical ? implicitHeight : root.barSize
    width: root.vertical ? root.barSize : implicitWidth
    bar: root.bar
    iconComponent: Component {
      A0tIcon {
        iconSize: Commons.Style.bar.iconCanvas
        iconColor: button.active && button.useActiveColor ? button.activeColor : button.foreground
      }
    }
    labelText: root.vertical ? "" : root.barLabel
    slotSize: (root.vertical || root.barLabel === "") ? Commons.Style.bar.iconSlot : Commons.Style.bar.statusSlot
    active: root.severity === "urgent" || root.severity === "error"
    dimmed: root.severity === "warn" && !root.opened
    tooltipText: root.opened ? "" : Model.sanitizePlainText(root.tooltipSummary, 240)

    onPressed: function(mouseButton) {
      if (mouseButton === Qt.MiddleButton) root.refresh()
      else root.toggle()
    }
  }

  // ---------------------------------------------------------------- popup card

  Ui.PopupCard {
    id: popup
    anchorItem: root
    bar: root.bar
    owner: root
    open: root.opened
    contentWidth: popup.fittedContentWidth(Commons.Style.space(390))
    contentHeight: popup.fittedContentHeight(Math.min(contentCol.implicitHeight, Commons.Style.space(660)))

    PopupContent {
      id: contentCol
      width: parent.width
      strings: translations
      snapshot: root.snapshot
      keyList: root.keyList
      activeKey: root.activeKey
      activeKeyQuota: root.activeKeyQuota
      globalData: root.globalData
      globalQuota: root.globalQuota
      walletData: root.walletData
      leaderboardData: root.leaderboardData
      resetInfo: root.resetInfo
      showKeyBalance: root.showKeyBalance
      refreshing: root.refreshing
      modeBadgeText: root.modeBadgeText
      severity: root.severity
      warnPercent: root.warnPercent
      urgentPercent: root.urgentPercent
      activeTab: root.activeTab

      onRefreshRequested: root.refresh()
      onDashboardRequested: root.openDashboard()
      onOpenConfigRequested: root.openConfigInEditor()
      onKeySelected: function(keyId) { root.selectKey(keyId) }
      onTabSelected: function(tabId) { root.selectTab(tabId) }
    }
  }
}
