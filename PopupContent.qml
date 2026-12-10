pragma ComponentBehavior: Bound

import QtQuick
import qs.Commons as Commons
import "Model.js" as Model

Column {
  id: panel

  required property var strings
  required property var snapshot
  required property var keyList
  required property var activeKey
  required property var activeKeyQuota
  required property var globalData
  required property var globalQuota
  required property var walletData
  required property var leaderboardData
  required property var resetInfo
  required property bool showKeyBalance
  required property bool refreshing
  required property string modeBadgeText
  required property string severity
  required property int warnPercent
  required property int urgentPercent
  property string activeTab: "overview"

  signal refreshRequested()
  signal dashboardRequested()
  signal openConfigRequested()
  signal keySelected(string keyId)
  signal tabSelected(string tabId)

  readonly property color popupText: Commons.Color.popups.text
  readonly property color popupMuted: Commons.Color.muted
  readonly property color accentColor: Commons.Color.accent
  readonly property color warningColor: Commons.Color.warning
  readonly property color urgentColor: Commons.Color.urgent

  function formatUpdatedTime(tsMs) {
    if (!tsMs || tsMs <= 0) return ""
    const dt = new Date(tsMs)
    return dt.toLocaleTimeString(Qt.locale(Commons.I18n.formatLocale), Locale.ShortFormat)
  }

  function percentColor(remainingPct) {
    if (remainingPct <= panel.urgentPercent) return panel.urgentColor
    if (remainingPct <= panel.warnPercent) return panel.warningColor
    return panel.accentColor
  }

  spacing: Commons.Style.space(10)

  // ── Header row ──
  Item {
    width: parent.width
    height: Commons.Style.space(26)

    Row {
      anchors.left: parent.left
      anchors.verticalCenter: parent.verticalCenter
      spacing: Commons.Style.space(8)

      A0tIcon {
        iconSize: Commons.Style.space(18)
        iconColor: panel.accentColor
        anchors.verticalCenter: parent.verticalCenter
      }

      PlainText {
        text: panel.strings.t("title")
        font.pixelSize: Commons.Style.font.subtitle
        font.bold: true
        anchors.verticalCenter: parent.verticalCenter
      }

      Rectangle {
        anchors.verticalCenter: parent.verticalCenter
        radius: Math.max(Commons.Style.space(4), Commons.Style.cornerRadius)
        color: Commons.Style.selectedFill
        implicitWidth: modeLabel.implicitWidth + Commons.Style.space(10)
        implicitHeight: modeLabel.implicitHeight + Commons.Style.space(4)

        PlainText {
          id: modeLabel
          anchors.centerIn: parent
          text: panel.modeBadgeText
          font.pixelSize: Commons.Style.font.caption
          color: panel.severity === "error" || panel.severity === "urgent"
            ? panel.urgentColor
            : panel.popupText
        }
      }
    }

    Row {
      anchors.right: parent.right
      anchors.verticalCenter: parent.verticalCenter
      spacing: Commons.Style.space(4)

      Rectangle {
        width: Commons.Style.space(24)
        height: Commons.Style.space(24)
        radius: Math.max(Commons.Style.space(4), Commons.Style.cornerRadius)
        color: refreshArea.containsMouse ? Commons.Style.hoverFill : Commons.Style.normalFill

        PlainText {
          anchors.centerIn: parent
          text: "\u{F0450}"
          font.pixelSize: Commons.Style.font.body
          color: panel.refreshing ? panel.accentColor : panel.popupText
        }

        MouseArea {
          id: refreshArea
          anchors.fill: parent
          hoverEnabled: true
          cursorShape: Qt.PointingHandCursor
          onClicked: panel.refreshRequested()
        }
      }

      Rectangle {
        width: Commons.Style.space(24)
        height: Commons.Style.space(24)
        radius: Math.max(Commons.Style.space(4), Commons.Style.cornerRadius)
        color: dashArea.containsMouse ? Commons.Style.hoverFill : Commons.Style.normalFill

        PlainText {
          anchors.centerIn: parent
          text: "\u{F03CC}"
          font.pixelSize: Commons.Style.font.body
          color: panel.popupText
        }

        MouseArea {
          id: dashArea
          anchors.fill: parent
          hoverEnabled: true
          cursorShape: Qt.PointingHandCursor
          onClicked: panel.dashboardRequested()
        }
      }
    }
  }

  // ── Tab switcher (always shows Keys (N), including Keys (0)) ──
  Row {
    width: parent.width
    spacing: Commons.Style.space(6)

    Repeater {
      model: [
        { id: "overview", label: panel.strings.t("tab.overview") },
        {
          id: "keys",
          label: panel.strings.t("tab.keys").arg(Commons.I18n.formatNumber(panel.keyList.length, 0))
        },
        { id: "leaderboard", label: panel.strings.t("tab.leaderboard") }
      ]

      delegate: Rectangle {
        id: tabDelegate
        required property var modelData
        readonly property bool selected: panel.activeTab === tabDelegate.modelData.id
        height: Commons.Style.space(26)
        width: tabLabel.implicitWidth + Commons.Style.space(16)
        radius: Math.max(Commons.Style.space(4), Commons.Style.cornerRadius)
        color: tabDelegate.selected
          ? Commons.Style.selectedAccentFill
          : (tabMouse.containsMouse ? Commons.Style.hoverFill : Commons.Style.normalFill)
        border.width: tabDelegate.selected ? 1 : 0
        border.color: panel.accentColor

        PlainText {
          id: tabLabel
          anchors.centerIn: parent
          text: tabDelegate.modelData.label
          font.pixelSize: Commons.Style.font.bodySmall
          font.bold: tabDelegate.selected
          color: tabDelegate.selected ? panel.accentColor : panel.popupText
        }

        MouseArea {
          id: tabMouse
          anchors.fill: parent
          hoverEnabled: true
          cursorShape: Qt.PointingHandCursor
          onClicked: panel.tabSelected(tabDelegate.modelData.id)
        }
      }
    }
  }

  // ── Main scrollable body ──
  Flickable {
    id: bodyFlick
    width: parent.width
    height: Math.min(bodyStack.implicitHeight, Commons.Style.space(550))
    contentWidth: width
    contentHeight: bodyStack.implicitHeight
    clip: true
    boundsBehavior: Flickable.StopAtBounds

    Item {
      id: bodyStack
      width: bodyFlick.width
      implicitHeight: panel.activeTab === "overview"
        ? overviewCol.implicitHeight
        : (panel.activeTab === "keys" ? keysCol.implicitHeight : leaderboardCol.implicitHeight)

      // ==================== OVERVIEW TAB ====================
      Column {
        id: overviewCol
        visible: panel.activeTab === "overview"
        width: parent.width
        spacing: Commons.Style.space(10)

        // 1. API Credits card (shown only when an active key exists)
        Rectangle {
          visible: panel.activeKey !== null
          width: parent.width
          radius: Math.max(Commons.Style.space(6), Commons.Style.cornerRadius)
          color: Commons.Style.normalFill
          border.width: 1
          border.color: Commons.Style.normalBorderColor
          implicitHeight: creditsCol.implicitHeight + Commons.Style.space(16)

          Column {
            id: creditsCol
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.top: parent.top
            anchors.margins: Commons.Style.space(8)
            spacing: Commons.Style.space(6)

            Flow {
              visible: panel.showKeyBalance && panel.keyList.length > 1
              width: parent.width
              spacing: Commons.Style.space(4)

              Repeater {
                model: panel.keyList
                delegate: Rectangle {
                  id: chipDelegate
                  required property var modelData
                  readonly property bool isCurrent: panel.activeKey && panel.activeKey.id === chipDelegate.modelData.id
                  height: Commons.Style.space(22)
                  width: chipText.implicitWidth + Commons.Style.space(12)
                  radius: Math.max(Commons.Style.space(4), Commons.Style.cornerRadius)
                  color: chipDelegate.isCurrent
                    ? Commons.Style.selectedAccentFill
                    : (chipMouse.containsMouse ? Commons.Style.hoverFill : Commons.Style.selectedFill)
                  border.width: chipDelegate.isCurrent ? 1 : 0
                  border.color: panel.accentColor

                  PlainText {
                    id: chipText
                    anchors.centerIn: parent
                    text: chipDelegate.modelData.label
                    font.pixelSize: Commons.Style.font.caption
                    font.bold: chipDelegate.isCurrent
                    color: (!chipDelegate.modelData.ok || !chipDelegate.modelData.enabled
                      || (chipDelegate.modelData.status !== "" && chipDelegate.modelData.status !== "active"))
                      ? panel.urgentColor
                      : (chipDelegate.isCurrent ? panel.accentColor : panel.popupText)
                  }

                  MouseArea {
                    id: chipMouse
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: panel.keySelected(chipDelegate.modelData.id)
                  }
                }
              }
            }

            Column {
              visible: panel.activeKey !== null
              width: parent.width
              spacing: Commons.Style.space(6)

              Item {
                width: parent.width
                height: Commons.Style.space(28)

                PlainText {
                  anchors.left: parent.left
                  anchors.verticalCenter: parent.verticalCenter
                  text: panel.activeKey ? panel.activeKey.label + " · " + panel.strings.t("credits.remaining") : ""
                  font.pixelSize: Commons.Style.font.bodySmall
                  color: panel.popupMuted
                }

                PlainText {
                  anchors.right: parent.right
                  anchors.verticalCenter: parent.verticalCenter
                  text: panel.activeKey && panel.activeKey.ok && panel.activeKeyQuota
                    ? Model.formatMoney(panel.activeKeyQuota.remaining, false)
                    : "--"
                  font.pixelSize: Commons.Style.font.heading
                  font.bold: true
                  color: panel.activeKey && !panel.activeKey.ok ? panel.urgentColor : panel.popupText
                }
              }

              Rectangle {
                visible: panel.activeKey && panel.activeKey.ok
                width: parent.width
                height: Commons.Style.space(14)
                radius: Commons.Style.space(7)
                color: Commons.Style.selectedFill

                Rectangle {
                  width: panel.activeKeyQuota
                    ? Math.max(0, Math.min(parent.width, parent.width * (panel.activeKeyQuota.remainingPercent / 100)))
                    : 0
                  height: parent.height
                  radius: parent.radius
                  color: panel.activeKeyQuota ? panel.percentColor(panel.activeKeyQuota.remainingPercent) : panel.accentColor
                }

                PlainText {
                  anchors.centerIn: parent
                  text: panel.activeKeyQuota
                    ? Commons.I18n.formatNumber(Math.round(panel.activeKeyQuota.remainingPercent), 0) + "%"
                    : ""
                  font.pixelSize: Commons.Style.font.caption
                  font.bold: true
                  color: Commons.Color.background
                }
              }

              PlainText {
                visible: panel.activeKey && !panel.activeKey.ok
                width: parent.width
                wrapMode: Text.Wrap
                elide: Text.ElideNone
                color: panel.urgentColor
                font.pixelSize: Commons.Style.font.bodySmall
                text: panel.activeKey ? panel.strings.t("credits.keyError").arg(panel.activeKey.error) : ""
              }

              Column {
                visible: panel.activeKey && panel.activeKey.ok
                width: parent.width
                spacing: Commons.Style.space(3)

                Item {
                  width: parent.width
                  height: Commons.Style.space(18)
                  PlainText { anchors.left: parent.left; text: panel.strings.t("credits.spent"); color: panel.popupMuted; font.pixelSize: Commons.Style.font.bodySmall }
                  PlainText {
                    anchors.right: parent.right
                    font.pixelSize: Commons.Style.font.bodySmall
                    font.bold: true
                    text: panel.activeKeyQuota
                      ? panel.strings.t("credits.usedSummary")
                          .arg(Commons.I18n.formatNumber(Math.round(panel.activeKeyQuota.usedPercent), 0))
                          .arg(Model.formatMoney(panel.activeKeyQuota.spent, false))
                          .arg(Model.formatMoney(panel.activeKeyQuota.total, false))
                      : ""
                  }
                }

                Item {
                  width: parent.width
                  height: Commons.Style.space(18)
                  PlainText { anchors.left: parent.left; text: panel.strings.t("credits.scope"); color: panel.popupMuted; font.pixelSize: Commons.Style.font.bodySmall }
                  PlainText {
                    anchors.right: parent.right
                    font.pixelSize: Commons.Style.font.bodySmall
                    text: panel.activeKey ? Model.formatKeyCapSummary(panel.activeKey) : ""
                  }
                }

                Item {
                  width: parent.width
                  height: Commons.Style.space(18)
                  PlainText { anchors.left: parent.left; text: panel.strings.t("credits.status"); color: panel.popupMuted; font.pixelSize: Commons.Style.font.bodySmall }
                  PlainText {
                    anchors.right: parent.right
                    font.pixelSize: Commons.Style.font.bodySmall
                    color: panel.activeKey && panel.activeKey.enabled && panel.activeKey.status === "active"
                      ? panel.accentColor
                      : panel.urgentColor
                    text: panel.activeKey ? panel.activeKey.status : ""
                  }
                }
              }
            }
          }
        }

        // 2. Global API Data card
        Rectangle {
          visible: panel.globalData !== null
          width: parent.width
          radius: Math.max(Commons.Style.space(6), Commons.Style.cornerRadius)
          color: Commons.Style.normalFill
          border.width: 1
          border.color: Commons.Style.normalBorderColor
          implicitHeight: globalCol.implicitHeight + Commons.Style.space(16)

          Column {
            id: globalCol
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.top: parent.top
            anchors.margins: Commons.Style.space(8)
            spacing: Commons.Style.space(6)

            PlainText {
              width: parent.width
              text: panel.strings.t("global.title")
              font.pixelSize: Commons.Style.font.body
              font.bold: true
            }

            Item {
              width: parent.width
              height: Commons.Style.space(26)
              PlainText {
                anchors.left: parent.left
                anchors.verticalCenter: parent.verticalCenter
                text: panel.strings.t("global.multiplier")
                color: panel.popupMuted
                font.pixelSize: Commons.Style.font.bodySmall
              }
              PlainText {
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                text: panel.globalData
                  ? Commons.I18n.formatNumber(panel.globalData.realMultiplier, 2) + "x"
                  : "--"
                font.pixelSize: Commons.Style.font.heading
                font.bold: true
                color: panel.accentColor
              }
            }

            Item {
              width: parent.width
              height: Commons.Style.space(18)
              PlainText { anchors.left: parent.left; text: panel.strings.t("global.quota"); color: panel.popupMuted; font.pixelSize: Commons.Style.font.bodySmall }
              PlainText {
                anchors.right: parent.right
                font.pixelSize: Commons.Style.font.bodySmall
                font.bold: true
                text: panel.globalQuota
                  ? panel.strings.t("global.quotaPair")
                      .arg(Model.formatMoney(panel.globalQuota.remaining, true))
                      .arg(Model.formatMoney(panel.globalQuota.total, true))
                  : ""
              }
            }

            Rectangle {
              width: parent.width
              height: Commons.Style.space(12)
              radius: Commons.Style.space(6)
              color: Commons.Style.selectedFill

              Rectangle {
                width: panel.globalQuota
                  ? Math.max(0, Math.min(parent.width, parent.width * (panel.globalQuota.remainingPercent / 100)))
                  : 0
                height: parent.height
                radius: parent.radius
                color: panel.accentColor
              }

              PlainText {
                anchors.centerIn: parent
                text: panel.globalQuota
                  ? Commons.I18n.formatNumber(Math.round(panel.globalQuota.remainingPercent), 0) + "%"
                  : ""
                font.pixelSize: Commons.Style.font.caption
                font.bold: true
                color: Commons.Color.background
              }
            }

            Item {
              width: parent.width
              height: Commons.Style.space(18)
              PlainText { anchors.left: parent.left; text: panel.strings.t("global.resetCycle"); color: panel.popupMuted; font.pixelSize: Commons.Style.font.bodySmall }
              PlainText {
                anchors.right: parent.right
                font.pixelSize: Commons.Style.font.bodySmall
                text: panel.resetInfo
                  ? panel.strings.t("global.resetIn")
                      .arg(Commons.I18n.formatNumber(Math.round(panel.resetInfo.cyclePercent), 0))
                      .arg(panel.resetInfo.countdownText)
                  : ""
              }
            }

            Rectangle {
              width: parent.width
              height: Commons.Style.space(10)
              radius: Commons.Style.space(5)
              color: Commons.Style.selectedFill

              Rectangle {
                width: panel.resetInfo
                  ? Math.max(0, Math.min(parent.width, parent.width * (panel.resetInfo.cyclePercent / 100)))
                  : 0
                height: parent.height
                radius: parent.radius
                color: Commons.Util.alpha(panel.accentColor, 0.8)
              }
            }

            Item {
              width: parent.width
              height: Commons.Style.space(18)
              PlainText { anchors.left: parent.left; text: panel.strings.t("global.requests"); color: panel.popupMuted; font.pixelSize: Commons.Style.font.bodySmall }
              PlainText {
                anchors.right: parent.right
                font.pixelSize: Commons.Style.font.bodySmall
                font.bold: true
                text: panel.globalData ? Model.formatCompact(panel.globalData.requests) : ""
              }
            }

            Item {
              width: parent.width
              height: Commons.Style.space(18)
              PlainText { anchors.left: parent.left; text: panel.strings.t("global.tokens"); color: panel.popupMuted; font.pixelSize: Commons.Style.font.bodySmall }
              PlainText {
                anchors.right: parent.right
                font.pixelSize: Commons.Style.font.bodySmall
                font.bold: true
                text: panel.globalData
                  ? panel.strings.t("global.tokensPair")
                      .arg(Model.formatCompact(panel.globalData.tokensInput))
                      .arg(Model.formatCompact(panel.globalData.tokensOutput))
                  : ""
              }
            }

            Item {
              width: parent.width
              height: Commons.Style.space(18)
              PlainText { anchors.left: parent.left; text: panel.strings.t("global.totalStake"); color: panel.popupMuted; font.pixelSize: Commons.Style.font.bodySmall }
              PlainText {
                anchors.right: parent.right
                font.pixelSize: Commons.Style.font.bodySmall
                font.bold: true
                text: panel.globalData ? Model.formatCompact(panel.globalData.globalStake) : ""
              }
            }
          }
        }

        // 3. Wallet Info card
        Rectangle {
          visible: panel.walletData !== null
          width: parent.width
          radius: Math.max(Commons.Style.space(6), Commons.Style.cornerRadius)
          color: Commons.Style.normalFill
          border.width: 1
          border.color: Commons.Style.normalBorderColor
          implicitHeight: walletCol.implicitHeight + Commons.Style.space(16)

          Column {
            id: walletCol
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.top: parent.top
            anchors.margins: Commons.Style.space(8)
            spacing: Commons.Style.space(4)

            Item {
              width: parent.width
              height: Commons.Style.space(22)

              PlainText {
                anchors.left: parent.left
                anchors.verticalCenter: parent.verticalCenter
                text: panel.strings.t("wallet.title")
                font.pixelSize: Commons.Style.font.body
                font.bold: true
              }

              Rectangle {
                visible: panel.leaderboardData !== null
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                radius: Math.max(Commons.Style.space(4), Commons.Style.cornerRadius)
                color: Commons.Style.selectedAccentFill
                implicitWidth: rankBadgeText.implicitWidth + Commons.Style.space(10)
                implicitHeight: rankBadgeText.implicitHeight + Commons.Style.space(4)

                PlainText {
                  id: rankBadgeText
                  anchors.centerIn: parent
                  font.pixelSize: Commons.Style.font.caption
                  font.bold: true
                  color: panel.accentColor
                  text: {
                    if (!panel.leaderboardData) return ""
                    if (panel.leaderboardData.userRank !== null) {
                      return panel.strings.t("wallet.rankBadge")
                        .arg(Commons.I18n.formatNumber(panel.leaderboardData.userRank, 0))
                        .arg(Commons.I18n.formatNumber(panel.leaderboardData.totals.wallets, 0))
                        .arg(panel.leaderboardData.userTierTitle)
                    }
                    return panel.strings.t("wallet.rankOutside")
                      .arg("100")
                      .arg(Commons.I18n.formatNumber(panel.leaderboardData.totals.wallets, 0))
                  }
                }
              }
            }

            Item {
              width: parent.width
              height: Commons.Style.space(18)
              PlainText { anchors.left: parent.left; text: panel.strings.t("wallet.address"); color: panel.popupMuted; font.pixelSize: Commons.Style.font.bodySmall }
              PlainText {
                anchors.right: parent.right
                font.pixelSize: Commons.Style.font.bodySmall
                color: panel.accentColor
                text: panel.walletData ? Model.shortWallet(panel.walletData.address) : ""
              }
            }

            Item {
              width: parent.width
              height: Commons.Style.space(18)
              PlainText { anchors.left: parent.left; text: panel.strings.t("wallet.a0t"); color: panel.popupMuted; font.pixelSize: Commons.Style.font.bodySmall }
              PlainText {
                anchors.right: parent.right
                font.pixelSize: Commons.Style.font.bodySmall
                text: panel.walletData ? Model.formatA0T(panel.walletData.balanceA0T) : ""
              }
            }

            Item {
              width: parent.width
              height: Commons.Style.space(18)
              PlainText { anchors.left: parent.left; text: panel.strings.t("wallet.eth"); color: panel.popupMuted; font.pixelSize: Commons.Style.font.bodySmall }
              PlainText {
                anchors.right: parent.right
                font.pixelSize: Commons.Style.font.bodySmall
                text: panel.walletData ? Model.formatEth(panel.walletData.balanceEth) : ""
              }
            }

            Item {
              width: parent.width
              height: Commons.Style.space(18)
              PlainText { anchors.left: parent.left; text: panel.strings.t("wallet.staked"); color: panel.popupMuted; font.pixelSize: Commons.Style.font.bodySmall }
              PlainText {
                anchors.right: parent.right
                font.pixelSize: Commons.Style.font.bodySmall
                font.bold: true
                text: panel.walletData ? Model.formatA0T(panel.walletData.stakeSum) : ""
              }
            }

            Item {
              width: parent.width
              height: Commons.Style.space(18)
              PlainText { anchors.left: parent.left; text: panel.strings.t("wallet.score"); color: panel.popupMuted; font.pixelSize: Commons.Style.font.bodySmall }
              PlainText {
                anchors.right: parent.right
                font.pixelSize: Commons.Style.font.bodySmall
                font.bold: true
                text: panel.walletData ? Commons.I18n.formatNumber(Math.round(panel.walletData.stakeScore), 0) : ""
              }
            }
          }
        }
      }

      // ==================== KEYS TAB (always visible) ====================
      Column {
        id: keysCol
        visible: panel.activeTab === "keys"
        width: parent.width
        spacing: Commons.Style.space(8)

        // Empty state when no API keys are configured
        Rectangle {
          visible: panel.keyList.length === 0
          width: parent.width
          radius: Math.max(Commons.Style.space(6), Commons.Style.cornerRadius)
          color: Commons.Style.normalFill
          border.width: 1
          border.color: Commons.Style.normalBorderColor
          implicitHeight: keysEmptyCol.implicitHeight + Commons.Style.space(20)

          Column {
            id: keysEmptyCol
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.top: parent.top
            anchors.margins: Commons.Style.space(10)
            spacing: Commons.Style.space(8)

            PlainText {
              width: parent.width
              text: panel.strings.t("keys.emptyTitle")
              font.pixelSize: Commons.Style.font.body
              font.bold: true
            }

            PlainText {
              width: parent.width
              wrapMode: Text.Wrap
              elide: Text.ElideNone
              color: panel.popupMuted
              font.pixelSize: Commons.Style.font.bodySmall
              text: panel.strings.t("keys.emptyHint")
            }

            Rectangle {
              width: parent.width
              height: Commons.Style.space(30)
              radius: Math.max(Commons.Style.space(5), Commons.Style.cornerRadius)
              color: emptyConfigMouse.containsMouse ? Commons.Style.selectedAccentFill : Commons.Style.selectedFill
              border.width: 1
              border.color: panel.accentColor

              PlainText {
                anchors.centerIn: parent
                text: panel.strings.t("action.openConfig")
                font.pixelSize: Commons.Style.font.bodySmall
                font.bold: true
                color: panel.accentColor
              }

              MouseArea {
                id: emptyConfigMouse
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onClicked: panel.openConfigRequested()
              }
            }
          }
        }

        PlainText {
          visible: panel.keyList.length > 0
          width: parent.width
          text: panel.strings.t("keys.selectHint")
          color: panel.popupMuted
          font.pixelSize: Commons.Style.font.caption
        }

        Repeater {
          model: panel.keyList
          delegate: Rectangle {
            id: keyCardDelegate
            required property var modelData
            readonly property bool isCurrent: panel.activeKey && panel.activeKey.id === keyCardDelegate.modelData.id
            readonly property bool isInactive: !keyCardDelegate.modelData.ok
              || !keyCardDelegate.modelData.enabled
              || (keyCardDelegate.modelData.status !== "" && keyCardDelegate.modelData.status !== "active")
            readonly property var q: Model.computeKeyQuota(keyCardDelegate.modelData)

            width: keysCol.width
            radius: Math.max(Commons.Style.space(6), Commons.Style.cornerRadius)
            color: keyCardDelegate.isCurrent
              ? Commons.Style.selectedAccentFill
              : (keyCardArea.containsMouse ? Commons.Style.hoverFill : Commons.Style.normalFill)
            border.width: 1
            border.color: keyCardDelegate.isCurrent
              ? (keyCardDelegate.isInactive ? panel.urgentColor : panel.accentColor)
              : Commons.Style.normalBorderColor
            implicitHeight: keyCardCol.implicitHeight + Commons.Style.space(14)

            Column {
              id: keyCardCol
              anchors.left: parent.left
              anchors.right: parent.right
              anchors.top: parent.top
              anchors.margins: Commons.Style.space(7)
              spacing: Commons.Style.space(5)

              Item {
                width: parent.width
                height: Commons.Style.space(20)

                Row {
                  anchors.left: parent.left
                  anchors.verticalCenter: parent.verticalCenter
                  spacing: Commons.Style.space(6)

                  PlainText {
                    text: keyCardDelegate.modelData.label
                    font.bold: true
                    font.pixelSize: Commons.Style.font.body
                    color: keyCardDelegate.isInactive ? panel.urgentColor : panel.popupText
                  }

                  PlainText {
                    visible: keyCardDelegate.isInactive && keyCardDelegate.modelData.status !== ""
                    text: keyCardDelegate.modelData.status
                    color: panel.urgentColor
                    font.pixelSize: Commons.Style.font.caption
                    font.bold: true
                    anchors.verticalCenter: parent.verticalCenter
                  }

                  PlainText {
                    visible: keyCardDelegate.isCurrent
                    text: panel.strings.t("keys.onBar")
                    color: panel.accentColor
                    font.pixelSize: Commons.Style.font.caption
                    anchors.verticalCenter: parent.verticalCenter
                  }
                }

                PlainText {
                  anchors.right: parent.right
                  anchors.verticalCenter: parent.verticalCenter
                  font.bold: true
                  font.pixelSize: Commons.Style.font.subtitle
                  color: keyCardDelegate.isInactive ? panel.urgentColor : panel.popupText
                  text: keyCardDelegate.modelData.ok ? Model.formatMoney(keyCardDelegate.q.remaining, false) : "ERR"
                }
              }

              Rectangle {
                visible: keyCardDelegate.modelData.ok
                width: parent.width
                height: Commons.Style.space(8)
                radius: Commons.Style.space(4)
                color: Commons.Style.selectedFill

                Rectangle {
                  width: Math.max(0, Math.min(parent.width, parent.width * (keyCardDelegate.q.remainingPercent / 100)))
                  height: parent.height
                  radius: parent.radius
                  color: keyCardDelegate.isInactive ? panel.urgentColor : panel.percentColor(keyCardDelegate.q.remainingPercent)
                }
              }

              Item {
                width: parent.width
                height: Commons.Style.space(16)

                PlainText {
                  anchors.left: parent.left
                  font.pixelSize: Commons.Style.font.caption
                  color: !keyCardDelegate.modelData.ok ? panel.urgentColor : panel.popupMuted
                  text: keyCardDelegate.modelData.ok
                    ? panel.strings.t("credits.usedSummary")
                        .arg(Commons.I18n.formatNumber(Math.round(keyCardDelegate.q.usedPercent), 0))
                        .arg(Model.formatMoney(keyCardDelegate.q.spent, false))
                        .arg(Model.formatMoney(keyCardDelegate.q.total, false))
                    : keyCardDelegate.modelData.error
                }

                PlainText {
                  anchors.right: parent.right
                  font.pixelSize: Commons.Style.font.caption
                  color: panel.popupMuted
                  text: keyCardDelegate.modelData.ok ? Model.formatKeyCapSummary(keyCardDelegate.modelData) : keyCardDelegate.modelData.status
                }
              }
            }

            MouseArea {
              id: keyCardArea
              anchors.fill: parent
              hoverEnabled: true
              cursorShape: Qt.PointingHandCursor
              onClicked: panel.keySelected(keyCardDelegate.modelData.id)
            }
          }
        }

        // Always allow opening config.json directly from the Keys tab
        Rectangle {
          visible: panel.keyList.length > 0
          width: parent.width
          height: Commons.Style.space(28)
          radius: Math.max(Commons.Style.space(5), Commons.Style.cornerRadius)
          color: keysConfigMouse.containsMouse ? Commons.Style.hoverFill : Commons.Style.normalFill
          border.width: 1
          border.color: Commons.Style.normalBorderColor

          PlainText {
            anchors.centerIn: parent
            text: panel.strings.t("action.openConfig")
            font.pixelSize: Commons.Style.font.caption
            color: panel.popupText
          }

          MouseArea {
            id: keysConfigMouse
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: panel.openConfigRequested()
          }
        }
      }

      // ==================== LEADERBOARD TAB ====================
      Column {
        id: leaderboardCol
        visible: panel.activeTab === "leaderboard"
        width: parent.width
        spacing: Commons.Style.space(8)

        PlainText {
          visible: panel.leaderboardData !== null
          width: parent.width
          wrapMode: Text.Wrap
          elide: Text.ElideNone
          color: panel.popupMuted
          font.pixelSize: Commons.Style.font.caption
          text: panel.leaderboardData
            ? panel.strings.t("leaderboard.totals")
                .arg(Commons.I18n.formatNumber(panel.leaderboardData.totals.wallets, 0))
                .arg(Model.formatCompact(panel.leaderboardData.totals.stake))
                .arg(Model.formatCompact(panel.leaderboardData.totals.score))
                .arg(Model.formatDuration(panel.leaderboardData.totals.avgLockSeconds))
            : ""
        }

        Rectangle {
          visible: panel.leaderboardData !== null && panel.walletData !== null
          width: parent.width
          radius: Math.max(Commons.Style.space(5), Commons.Style.cornerRadius)
          color: Commons.Style.selectedAccentFill
          border.width: 1
          border.color: panel.accentColor
          implicitHeight: yourRankText.implicitHeight + Commons.Style.space(10)

          PlainText {
            id: yourRankText
            anchors.fill: parent
            anchors.margins: Commons.Style.space(5)
            wrapMode: Text.Wrap
            elide: Text.ElideNone
            font.pixelSize: Commons.Style.font.bodySmall
            font.bold: true
            color: panel.accentColor
            text: {
              if (!panel.leaderboardData) return ""
              if (panel.leaderboardData.userRank !== null) {
                return panel.strings.t("leaderboard.yourRank")
                  .arg(Commons.I18n.formatNumber(panel.leaderboardData.userRank, 0))
                  .arg(Commons.I18n.formatNumber(panel.leaderboardData.totals.wallets, 0))
                  .arg(panel.leaderboardData.userTierTitle)
              }
              return panel.strings.t("leaderboard.yourRankOutside")
                .arg(Commons.I18n.formatNumber(panel.leaderboardData.totals.wallets, 0))
            }
          }
        }

        PlainText {
          visible: panel.leaderboardData === null || panel.leaderboardData.entries.length === 0
          width: parent.width
          color: panel.popupMuted
          text: panel.strings.t("leaderboard.empty")
        }

        ListView {
          visible: panel.leaderboardData !== null && panel.leaderboardData.entries.length > 0
          width: parent.width
          height: Math.min(
            Commons.Style.space(340),
            (panel.leaderboardData ? panel.leaderboardData.entries.length : 0) * Commons.Style.space(42)
          )
          clip: true
          spacing: Commons.Style.space(4)
          model: panel.leaderboardData ? panel.leaderboardData.entries : []

          delegate: Rectangle {
            id: lbDelegate
            required property var modelData
            readonly property bool isUser: panel.walletData !== null
              && lbDelegate.modelData.address.toLowerCase() === panel.walletData.address.toLowerCase()

            width: ListView.view ? ListView.view.width : parent.width
            height: Commons.Style.space(38)
            radius: Math.max(Commons.Style.space(4), Commons.Style.cornerRadius)
            color: lbDelegate.isUser ? Commons.Style.selectedAccentFill : Commons.Style.normalFill
            border.width: lbDelegate.isUser ? 1 : 0
            border.color: panel.accentColor

            Item {
              anchors.fill: parent
              anchors.leftMargin: Commons.Style.space(8)
              anchors.rightMargin: Commons.Style.space(8)

              Column {
                anchors.left: parent.left
                anchors.verticalCenter: parent.verticalCenter
                width: parent.width * 0.58
                spacing: Commons.Style.space(1)

                PlainText {
                  width: parent.width
                  font.pixelSize: Commons.Style.font.bodySmall
                  font.bold: lbDelegate.isUser || lbDelegate.modelData.rank <= 3
                  color: lbDelegate.isUser ? panel.accentColor : panel.popupText
                  text: "#" + lbDelegate.modelData.rank + "  " + (lbDelegate.modelData.nickname !== "" ? lbDelegate.modelData.nickname : Model.shortWallet(lbDelegate.modelData.address))
                }

                PlainText {
                  width: parent.width
                  font.pixelSize: Commons.Style.font.caption
                  color: panel.popupMuted
                  text: lbDelegate.modelData.tierTitle + " · " + Model.formatDuration(lbDelegate.modelData.avgLockSeconds)
                }
              }

              Column {
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                width: parent.width * 0.38
                spacing: Commons.Style.space(1)

                PlainText {
                  width: parent.width
                  horizontalAlignment: Text.AlignRight
                  font.pixelSize: Commons.Style.font.bodySmall
                  font.bold: true
                  text: Model.formatCompact(lbDelegate.modelData.totalScore)
                }

                PlainText {
                  width: parent.width
                  horizontalAlignment: Text.AlignRight
                  font.pixelSize: Commons.Style.font.caption
                  color: panel.popupMuted
                  text: Model.formatCompact(lbDelegate.modelData.totalStake) + " A0T"
                }
              }
            }
          }
        }
      }
    }
  }

  // ── Error / Warning banner ──
  PlainText {
    visible: panel.snapshot.error !== "" || panel.snapshot.warnings.length > 0
    width: parent.width
    wrapMode: Text.Wrap
    elide: Text.ElideNone
    font.pixelSize: Commons.Style.font.caption
    color: panel.snapshot.error !== "" ? panel.urgentColor : panel.warningColor
    text: panel.snapshot.error !== ""
      ? panel.snapshot.error
      : (panel.snapshot.warnings.length > 0 ? panel.snapshot.warnings[0] : "")
  }

  // ── Footer ──
  Item {
    width: parent.width
    height: Commons.Style.space(16)

    PlainText {
      anchors.left: parent.left
      anchors.verticalCenter: parent.verticalCenter
      font.pixelSize: Commons.Style.font.caption
      color: panel.popupMuted
      text: panel.refreshing
        ? panel.strings.t("footer.loading")
        : (panel.snapshot.fetchedAtMs > 0
            ? panel.strings.t("footer.updated").arg(panel.formatUpdatedTime(panel.snapshot.fetchedAtMs))
            : panel.strings.t("footer.notLoaded"))
    }

    PlainText {
      anchors.right: parent.right
      anchors.verticalCenter: parent.verticalCenter
      font.pixelSize: Commons.Style.font.caption
      color: panel.popupMuted
      text: panel.snapshot.apiHost
    }
  }
}
