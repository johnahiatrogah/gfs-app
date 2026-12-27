package gh.gfs.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import gh.gfs.app.update.AppUpdates
import gh.gfs.app.update.Update

/** "Update available", on the home and sign-in screens only, so it never covers a report that is being written. */
@Composable
fun UpdatePrompt(updates: AppUpdates) {
    val update by updates.available.collectAsStateWithLifecycle()
    update?.takeIf { it.prompt }?.let { UpdateDialog(it, updates::start, updates::later) }
}

@Composable
private fun UpdateDialog(update: Update, onUpdate: () -> Unit, onLater: () -> Unit) {
    val progress = update.progress
    AlertDialog(
        onDismissRequest = { if (progress == null) onLater() },
        title = { Text("Update available") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("GFS ${update.release.versionName}, %.1f MB. Your reports and drafts stay on this phone.".format(update.release.sizeBytes / 1e6))
                update.release.notes?.takeIf { it.isNotBlank() }?.let { Field("What is new", it) }
                if (progress != null) {
                    LinearProgressIndicator({ progress }, Modifier.fillMaxWidth(), color = Leaf, trackColor = Track)
                    Text("Downloading, ${(progress * 100).toInt()}%")
                } else Text("Android then asks you to confirm.", color = InkSoft)
                update.problem?.let { Problems(listOf(it)) }
            }
        },
        confirmButton = { if (progress == null) Button(onUpdate) { Text(if (update.problem == null) "Update" else "Try again") } },
        dismissButton = { if (progress == null) TextButton(onLater) { Text("Later") } },
    )
}
