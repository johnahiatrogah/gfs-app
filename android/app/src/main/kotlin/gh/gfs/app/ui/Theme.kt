package gh.gfs.app.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

// Same colours as web/css/style.css, so both clients look like one product.
val Green = Color(0xFF1F5130)
val Gold = Color(0xFFF2C14E)
val Warning = Color(0xFFFBE9C8)

private val colors = lightColorScheme(
    primary = Green, onPrimary = Color.White,
    primaryContainer = Color(0xFFD3ECD9), onPrimaryContainer = Color(0xFF1D211C),
    secondary = Green, onSecondary = Color.White,
    secondaryContainer = Color(0xFFD3ECD9), onSecondaryContainer = Color(0xFF1D211C),
    background = Color(0xFFF5F6F3), onBackground = Color(0xFF1D211C),
    surface = Color(0xFFF5F6F3), onSurface = Color(0xFF1D211C), onSurfaceVariant = Color(0xFF5D665A),
    surfaceContainer = Color(0xFFEEF3EC), surfaceContainerHigh = Color.White, surfaceContainerHighest = Color.White,
    outline = Color(0xFF7C8578), outlineVariant = Color(0xFFD6DAD2),
    error = Color(0xFFA3261B),
)

@Composable
fun GfsTheme(content: @Composable () -> Unit) = MaterialTheme(colorScheme = colors, content = content)
