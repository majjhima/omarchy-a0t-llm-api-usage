import QtQuick
import QtQuick.Shapes
import qs.Commons as Commons

// Monochrome vector icon modeled after Agent Zero's round favicon:
// solid round disc with the Agent Zero A-chevron and base trapezoid cut out.
Shape {
  id: root

  property color iconColor: Commons.Color.foreground
  property real iconSize: 16

  width: iconSize
  height: iconSize
  implicitWidth: iconSize
  implicitHeight: iconSize
  antialiasing: true
  smooth: true

  ShapePath {
    strokeColor: "transparent"
    strokeWidth: 0
    fillColor: root.iconColor
    fillRule: ShapePath.OddEvenFill

    PathSvg {
      path: "M 12,0.8 A 11.2,11.2 0 1,0 12,23.2 A 11.2,11.2 0 1,0 12,0.8 Z "
        + "M 12,3.6 L 4.6,17.6 L 7.3,17.6 L 12,8.6 L 16.7,17.6 L 19.4,17.6 Z "
        + "M 10.2,15.2 L 13.8,15.2 L 15.1,17.6 L 8.9,17.6 Z"
    }
  }

  transform: Scale {
    xScale: root.width / 24.0
    yScale: root.height / 24.0
  }
}
