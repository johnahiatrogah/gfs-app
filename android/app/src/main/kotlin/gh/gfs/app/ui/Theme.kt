package gh.gfs.app.ui

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import gh.gfs.app.R

// The look of the app in one place. The design is drawn in docs/images/android-app.png.
val Forest = Color(0xFF174534) // headers
val Green = Color(0xFF1F5A3C) // buttons and links
val Leaf = Color(0xFF2F8A56) // progress
val Mint = Color(0xFFD5EBDC) // selected, soft buttons
val Paper = Color(0xFFEFF4EC) // behind the cards
val Ink = Color(0xFF14231B)
val InkSoft = Color(0xFF56655B)
val Line = Color(0xFFC9D5C9)
val Track = Color(0xFFDCE5DB) // steps not reached yet
val Gold = Color(0xFFF2C14E)
val Amber = Color(0xFF9A4B06) // waiting
val Warning = Color(0xFFFBEDCB)

val CardShape = RoundedCornerShape(20.dp)
val FieldShape = RoundedCornerShape(16.dp)
val HeaderShape = RoundedCornerShape(bottomStart = 36.dp, bottomEnd = 36.dp)
val SheetShape = RoundedCornerShape(topStart = 36.dp, topEnd = 36.dp)

private val colors = lightColorScheme(
    primary = Green, onPrimary = Color.White,
    primaryContainer = Mint, onPrimaryContainer = Ink,
    secondary = Green, onSecondary = Color.White,
    secondaryContainer = Mint, onSecondaryContainer = Green,
    background = Paper, onBackground = Ink,
    surface = Color.White, onSurface = Ink, onSurfaceVariant = InkSoft,
    surfaceContainer = Color.White, surfaceContainerHigh = Color.White, surfaceContainerHighest = Color.White,
    outline = Color(0xFF7C8A7F), outlineVariant = Line,
    error = Color(0xFFA3261B),
)

/** One variable font file covers every weight. Letters it lacks, such as the Twi open e and o, come from the phone's own font. */
@OptIn(ExperimentalTextApi::class)
private val jakarta = FontFamily(listOf(400, 500, 600, 700, 800).map {
    Font(R.font.plus_jakarta_sans, FontWeight(it), variationSettings = FontVariation.Settings(FontVariation.weight(it)))
})

private val type = Typography().run {
    fun TextStyle.gfs(weight: Int = 400) = copy(fontFamily = jakarta, fontWeight = FontWeight(weight))
    copy(
        headlineLarge = headlineLarge.gfs(800), headlineMedium = headlineMedium.gfs(800), headlineSmall = headlineSmall.gfs(800),
        titleLarge = titleLarge.gfs(800), titleMedium = titleMedium.gfs(700), titleSmall = titleSmall.gfs(700),
        bodyLarge = bodyLarge.gfs(), bodyMedium = bodyMedium.gfs(), bodySmall = bodySmall.gfs(),
        labelLarge = labelLarge.gfs(700), labelMedium = labelMedium.gfs(600), labelSmall = labelSmall.gfs(600),
    )
}

@Composable
fun GfsTheme(content: @Composable () -> Unit) = MaterialTheme(colorScheme = colors, typography = type, content = content)
