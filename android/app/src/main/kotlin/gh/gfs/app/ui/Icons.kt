package gh.gfs.app.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.dp
import gh.gfs.core.ThreatType

/** Line icons on a 24 by 24 grid. The few we need, instead of the large Material icons library. */
object Icons {
    val Back = icon("back", "M15 5l-7 7 7 7")
    val Check = icon("check", "m5 12.5 4.5 4.5L19 7.5", width = 2.6f)
    val Close = icon("close", "M7 7l10 10M17 7 7 17")
    val Camera = icon("camera", "M4 8h3.5L9 5.5h6L16.5 8H20v11H4z", circle(12f, 13f, 3.3f))
    val Picture = icon("picture", "M6 5h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z", "m5 17 5-5 4 4 2-2 3.5 3.5", circle(15.5f, 9f, 1.2f))
    val Pin = icon("pin", "M12 21c4-4.5 6.5-7.5 6.5-11a6.5 6.5 0 0 0-13 0c0 3.5 2.5 6.5 6.5 11z", circle(12f, 10f, 2.3f))
    val Reports = icon("reports", "M6 4h12v16H6z", "M9 9h6M9 13h6")
    val Cases = icon("cases", "M4 8h16v11H4z", "M9 8V5h6v3")
    val Sent = icon("sent", "M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 11.5 3.3 3.3 0 0 1 17.5 18z", "m9.5 13.5 2 2 3.5-3.5")
    val Waiting = icon("waiting", circle(12f, 12f, 8f), "M12 7.5V12l3 2")

    private val mining = icon("mining", "M4 20 14.5 9.5", "M8 4c5 0 9.5 2 12 8-3-2.5-5-3.5-7.5-3.700", "M12.5 8.3 15.700 11.5")
    private val logging = icon("logging", "M12 3 6 11h3l-4 6h14l-4-6h3z", "M12 17v4")
    private val fire = icon("fire", "M12 3c1 4 5.5 6 5.5 11a5.5 5.5 0 0 1-11 0c0-2 1-3.5 2-4.5.5 1.5 1.5 2 2 2C10 8.5 11 5.5 12 3z")

    fun of(threat: ThreatType) = when (threat) {
        ThreatType.MINING -> mining
        ThreatType.LOGGING -> logging
        ThreatType.FIRE -> fire
    }

    private fun circle(x: Float, y: Float, r: Float) = "M${x - r} ${y}a$r $r 0 1 0 ${2 * r} 0a$r $r 0 1 0 ${-2 * r} 0z"

    private fun icon(name: String, vararg paths: String, width: Float = 1.8f) = ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f).apply {
        paths.forEach {
            addPath(addPathNodes(it), stroke = SolidColor(Color.Black), strokeLineWidth = width,
                strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round)
        }
    }.build()
}

/** The colours and short name of a threat, the same on every screen so it is recognised without reading. */
class ThreatLook(val name: String, val color: Color, val background: Color)

val ThreatType.look: ThreatLook
    get() = when (this) {
        ThreatType.MINING -> ThreatLook("Mining", Color(0xFF87560B), Color(0xFFFBEDCB))
        ThreatType.LOGGING -> ThreatLook("Logging", Color(0xFF256B43), Color(0xFFDDF0E3))
        ThreatType.FIRE -> ThreatLook("Fire", Color(0xFFC2410C), Color(0xFFFDE7DB))
    }
