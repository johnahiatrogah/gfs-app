package gh.gfs.app.ui

import android.graphics.Bitmap
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import gh.gfs.app.device.loadThumbnail
import gh.gfs.core.ThreatType

/** The curved green header. With a [threat] it also shows that threat's icon. */
@Composable
fun Header(title: String, onBack: (() -> Unit)?, subtitle: String? = null, threat: ThreatType? = null, action: @Composable () -> Unit = {}) {
    Column(Modifier.fillMaxWidth().clip(HeaderShape).background(Forest).padding(start = 8.dp, end = 16.dp, top = 8.dp, bottom = 18.dp)) {
        // With an icon the title needs the width, so Back gets its own line.
        if (onBack != null && threat != null) BackButton(onBack)
        Row(Modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
            if (onBack != null && threat == null) BackButton(onBack)
            if (threat != null) {
                Spacer(Modifier.width(12.dp))
                ThreatIcon(threat, 56.dp)
            }
            Column(Modifier.weight(1f).padding(horizontal = if (threat == null && onBack != null) 4.dp else 12.dp)) {
                Text(title, Modifier.semantics { heading() }, color = Color.White,
                    style = if (onBack == null) MaterialTheme.typography.headlineMedium else MaterialTheme.typography.titleLarge)
                if (subtitle != null) Text(subtitle, color = Mint, style = MaterialTheme.typography.bodyMedium)
            }
            action()
        }
    }
}

@Composable
private fun BackButton(onBack: () -> Unit) = IconButton(onBack) { Icon(Icons.Back, "Back", tint = Color.White) }

/** A header, one scrolling column, and optionally the main button on a curved sheet that stays in reach. */
@Composable
fun FormScreen(
    title: String, onBack: (() -> Unit)?, subtitle: String? = null, threat: ThreatType? = null,
    bottom: (@Composable ColumnScope.() -> Unit)? = null, content: @Composable ColumnScope.() -> Unit,
) {
    Column(Modifier.fillMaxSize()) {
        Header(title, onBack, subtitle, threat)
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 18.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp), content = content)
        if (bottom != null) Surface(Modifier.fillMaxWidth(), shape = SheetShape, color = Color.White) {
            Column(Modifier.padding(horizontal = 20.dp, vertical = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp), content = bottom)
        }
    }
}

@Composable
fun WhiteCard(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) =
    Surface(modifier.fillMaxWidth(), shape = CardShape, color = Color.White) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp), content = content)
    }

@Composable
fun Notice(text: String, modifier: Modifier = Modifier, action: String? = null, onAction: () -> Unit = {}) {
    Row(modifier.fillMaxWidth().clip(CardShape).background(Warning).padding(horizontal = 16.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(text, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
        if (action != null) TextButton(onAction) { Text(action) }
    }
}

@Composable
fun MainButton(text: String, enabled: Boolean = true, onClick: () -> Unit) =
    Button(onClick, Modifier.fillMaxWidth().heightIn(min = 56.dp), enabled) { Text(text, style = MaterialTheme.typography.titleMedium) }

@Composable
fun SoftButton(text: String, modifier: Modifier = Modifier, icon: ImageVector? = null, enabled: Boolean = true, onClick: () -> Unit) =
    FilledTonalButton(onClick, modifier.heightIn(min = 48.dp), enabled) {
        if (icon != null) {
            Icon(icon, null, Modifier.size(20.dp))
            Spacer(Modifier.width(8.dp))
        }
        Text(text)
    }

@Composable
fun Input(
    value: String, onChange: (String) -> Unit, label: String, minLines: Int = 1, hint: String? = null,
    keyboard: KeyboardOptions = KeyboardOptions.Default, shown: VisualTransformation = VisualTransformation.None,
) = OutlinedTextField(value, onChange, Modifier.fillMaxWidth(), label = { Text(label) }, minLines = minLines, singleLine = minLines == 1,
    supportingText = hint?.let { { Text(it) } }, keyboardOptions = keyboard, visualTransformation = shown, shape = FieldShape,
    colors = OutlinedTextFieldDefaults.colors(focusedContainerColor = Color.White, unfocusedContainerColor = Color.White, unfocusedBorderColor = Line))

@Composable
fun Field(label: String, value: String) = Column {
    Text(label, style = MaterialTheme.typography.labelMedium, color = InkSoft)
    Text(value, style = MaterialTheme.typography.bodyLarge)
}

@Composable
fun SectionTitle(text: String) = Text(text, Modifier.semantics { heading() }, style = MaterialTheme.typography.titleMedium)

@Composable
fun Problems(problems: List<String>) = problems.forEach {
    Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium)
}

/** A square with an icon in it: the threat, or a neutral page while a draft has no threat yet. */
@Composable
fun ThreatIcon(threat: ThreatType?, size: Dp) =
    IconTile(threat?.let(Icons::of) ?: Icons.Reports, threat?.look?.color ?: InkSoft, threat?.look?.background ?: Track, size)

@Composable
fun IconTile(icon: ImageVector, color: Color, background: Color, size: Dp = 44.dp) =
    Box(Modifier.size(size).clip(RoundedCornerShape(size * .3f)).background(background), Alignment.Center) {
        Icon(icon, null, Modifier.size(size * .56f), tint = color)
    }

/** Mining, logging or fire as three large buttons. On the home screen nothing is selected and a tap starts a report. */
@Composable
fun ThreatButtons(selected: ThreatType?, onPick: (ThreatType) -> Unit) =
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        ThreatType.entries.forEach { ThreatButton(it, it == selected) { onPick(it) } }
    }

@Composable
private fun RowScope.ThreatButton(threat: ThreatType, selected: Boolean, onClick: () -> Unit) {
    val look = threat.look
    Surface(Modifier.weight(1f).clip(CardShape).selectable(selected, role = Role.Button, onClick = onClick), shape = CardShape,
        color = if (selected) look.background else Color.White, border = BorderStroke(2.dp, if (selected) look.color else Color.White)) {
        Column(Modifier.padding(vertical = 12.dp), Arrangement.spacedBy(8.dp), Alignment.CenterHorizontally) {
            IconTile(Icons.of(threat), look.color, look.background, 46.dp)
            Text(look.name, style = MaterialTheme.typography.labelLarge)
        }
    }
}

/** How far a report has come, as a bar cut in steps. The words beside it say the same. */
@Composable
fun StepBar(reached: Int, total: Int) = Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
    repeat(total) { Box(Modifier.weight(1f).height(5.dp).clip(CircleShape).background(if (it < reached) Leaf else Track)) }
}

/** The same steps written out, one under the other. */
@Composable
fun Timeline(progress: Progress, note: String? = null) = WhiteCard {
    SectionTitle("Progress")
    Column {
        progress.steps.forEachIndexed { i, step ->
            val finished = progress.reached == progress.steps.size
            val now = i == progress.reached - 1 && !finished
            val done = i < progress.reached && !now
            val last = i == progress.steps.lastIndex
            Row(Modifier.height(IntrinsicSize.Min).semantics(mergeDescendants = true) {
                stateDescription = if (done) "Done" else if (now) "Now" else "Not yet"
            }, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    when {
                        done -> Box(Modifier.size(26.dp).background(Leaf, CircleShape), Alignment.Center) { Icon(Icons.Check, null, Modifier.size(16.dp), tint = Color.White) }
                        now -> Box(Modifier.size(26.dp).background(Gold, CircleShape), Alignment.Center) { Box(Modifier.size(12.dp).background(Forest, CircleShape)) }
                        else -> Box(Modifier.size(26.dp).background(Track, CircleShape), Alignment.Center) { Box(Modifier.size(22.dp).background(Color.White, CircleShape)) }
                    }
                    if (!last) Box(Modifier.width(2.dp).weight(1f).background(if (done) Leaf else Track))
                }
                Column(Modifier.padding(top = 2.dp, bottom = if (last) 0.dp else 16.dp)) {
                    Text(step, fontWeight = if (done || now) FontWeight.Bold else FontWeight.Normal, color = if (done || now) Ink else InkSoft)
                    if (note != null && i == progress.reached - 1) Text(note, style = MaterialTheme.typography.bodyMedium, color = InkSoft)
                }
            }
        }
    }
}

// Drawn once on a 390 wide sheet, measured from the bottom, and scaled to the phone.
private val hills = listOf(
    Color(0xFF2F7650) to "M0 -70 C60 -120 110 -104 160 -78 S270 -130 390 -74 V0 H0z",
    Color(0xFF1F5A3C) to "M0 -38 C80 -84 140 -52 210 -46 S330 -84 390 -46 V0 H0z",
    Color(0xFF123C2B) to "M0 -14 C90 -40 200 -8 390 -28 V0 H0z",
).map { (color, path) -> color to PathParser().parsePathString(path).toPath() }
private val tree = PathParser().parsePathString("M0 -78 l15 33 h-5 l10 45 h-40 l10 -45 h-5z").toPath()
private val trees = listOf(18f to 1f, 52f to .75f, 300f to .9f, 338f to 1.2f, 372f to .85f)

/** Hills, trees and a low sun, drawn by the app so it adds nothing to the download. */
@Composable
fun ForestScene(modifier: Modifier) = Canvas(modifier.background(Forest)) {
    val unit = size.width / 390f
    drawContext.transform.translate(0f, size.height)
    scale(unit, Offset.Zero) {
        drawCircle(Gold, 30f, Offset(292f, -118f))
        hills.forEach { (color, path) -> drawPath(path, color) }
        trees.forEach { (x, s) ->
            drawContext.transform.translate(x, 0f)
            scale(s, Offset.Zero) { drawPath(tree, Color(0xFF0C2A1F)) }
            drawContext.transform.translate(-x, 0f)
        }
    }
    drawContext.transform.translate(0f, -size.height)
}

@Composable
fun Photo(path: String, number: Int) {
    val bitmap by produceState<Bitmap?>(null, path) { value = loadThumbnail(path) }
    Box(Modifier.size(96.dp).clip(FieldShape).background(Track)) {
        bitmap?.let { Image(it.asImageBitmap(), "Photo $number", Modifier.fillMaxSize(), contentScale = ContentScale.Crop) }
    }
}
