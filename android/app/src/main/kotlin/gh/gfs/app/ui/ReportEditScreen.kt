package gh.gfs.app.ui

import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import android.Manifest
import android.location.Location
import gh.gfs.app.AppContainer
import gh.gfs.core.LocationSource
import gh.gfs.core.MAX_PHOTOS
import gh.gfs.core.ThreatType
import gh.gfs.core.locationFlag
import kotlinx.coroutines.launch

/** Write or continue a draft. Works fully offline; every change is saved on the phone within half a second. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ReportEditScreen(container: AppContainer, data: AppContainer.UserData, localId: String, startWith: ThreatType?, onDone: () -> Unit) {
    val vm = viewModel(key = localId) { ReportEditViewModel(localId, startWith, data.store, data.reports, container.photos, container.appScope) }
    val sectors by remember(data) { data.store.observeSectors() }.collectAsStateWithLifecycle(emptyList())
    val leave = { vm.saveNow(); onDone() }
    BackHandler(onBack = leave)
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { vm.saveNow() } // the app went to the background

    FormScreen("Report a threat", leave, bottom = {
        Problems(vm.problems)
        MainButton("Send report", enabled = !vm.busy) { vm.submit { container.scheduler.syncNow(); onDone() } }
        Text("No signal? Send it anyway. It goes out by itself later.", Modifier.fillMaxWidth(), color = InkSoft,
            style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center)
    }) {
        val d = vm.draft ?: return@FormScreen
        SectionTitle("What did you see?")
        ThreatButtons(d.threatType) { t -> vm.edit { copy(threatType = t) } }
        Input(d.description, { text -> vm.edit { copy(description = text) } }, "Describe it", minLines = 3, hint = "${d.description.length} of 2000")

        SectionTitle("Photos (up to $MAX_PHOTOS)")
        PhotoPicker(container, vm)

        SectionTitle("Where?")
        val lat = d.latitude; val lng = d.longitude
        if (lat == null || lng == null) LocationButton(container, "Use my location") { l ->
            vm.edit { copy(latitude = l.latitude, longitude = l.longitude, accuracyM = l.accuracy.toDouble().takeIf { l.hasAccuracy() }, locationSource = LocationSource.GPS) }
        }
        val flag = locationFlagLabel(locationFlag(lat != null, d.locationSource, d.accuracyM))
        PlaceCard(if (lat != null && lng != null) "%.5f, %.5f".format(lat, lng) else null, flag + (d.accuracyM?.let { ", within ${it.toInt()} m" } ?: "")) {
            if (lat != null) IconButton({ vm.edit { copy(latitude = null, longitude = null, accuracyM = null, locationSource = null) } }) {
                Icon(Icons.Close, "Remove position", tint = InkSoft)
            }
        }
        if (sectors.isNotEmpty()) {
            Text("Forest sector", style = MaterialTheme.typography.labelLarge)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                sectors.forEach { s ->
                    FilterChip(d.sectorId == s.id, { vm.edit { copy(sectorId = if (sectorId == s.id) null else s.id) } }, label = { Text(s.name) },
                        modifier = Modifier.heightIn(min = 44.dp), shape = CircleShape,
                        colors = FilterChipDefaults.filterChipColors(containerColor = Color.White, selectedContainerColor = Green, selectedLabelColor = Color.White))
                }
            }
        }
        Input(d.landmark.orEmpty(), { text -> vm.edit { copy(landmark = text) } }, "Landmark, such as a river or village")
        TextButton({ vm.delete(onDone) }) { Text("Delete draft", color = MaterialTheme.colorScheme.error) }
    }
}

/** Take a photo with the camera, or upload one that is already on the phone. */
@Composable
private fun PhotoPicker(container: AppContainer, vm: ReportEditViewModel) {
    val paths = vm.draft?.photoPaths.orEmpty()
    // Remembered across a restart: on a 2 GB phone Android may close our app while the camera is open.
    var cameraFile by rememberSaveable { mutableStateOf<String?>(null) }
    val camera = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { taken ->
        cameraFile?.let { if (taken) vm.addCameraPhoto(it) else container.photos.delete(it) }
        cameraFile = null
    }
    val gallery = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(MAX_PHOTOS)) { vm.addPickedPhotos(it) }

    if (paths.isNotEmpty()) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        paths.forEachIndexed { i, path ->
            Column { Photo(path, i + 1); TextButton({ vm.removePhoto(path) }) { Text("Remove") } }
        }
    }
    if (paths.size < MAX_PHOTOS) Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        PhotoButton("Take photo", Icons.Camera, !vm.busy) {
            val (path, uri) = container.photos.newCameraFile()
            cameraFile = path
            // Fails only on a phone with no camera app.
            runCatching { camera.launch(uri) }.onFailure { container.photos.delete(path); cameraFile = null; vm.show("No camera app was found.") }
        }
        PhotoButton("Upload photo", Icons.Picture, !vm.busy) { gallery.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }
    }
    vm.photoMessage?.let { Text(it) }
}

@Composable
private fun RowScope.PhotoButton(text: String, icon: ImageVector, enabled: Boolean, onClick: () -> Unit) {
    Surface(onClick, Modifier.weight(1f), enabled, CardShape, color = Color(0xFFE2F1E7), contentColor = Green) {
        Column(Modifier.padding(vertical = 16.dp), Arrangement.spacedBy(6.dp), Alignment.CenterHorizontally) {
            Icon(icon, null, Modifier.size(28.dp))
            Text(text, style = MaterialTheme.typography.labelLarge)
        }
    }
}

/** A position and how good it is, with room for one button. */
@Composable
fun PlaceCard(position: String?, note: String?, action: @Composable () -> Unit = {}) = Surface(Modifier.fillMaxWidth(), shape = CardShape, color = Color.White) {
    Row(Modifier.padding(14.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
        IconTile(Icons.Pin, if (position != null) Green else InkSoft, if (position != null) Mint else Track)
        Column(Modifier.weight(1f)) {
            if (position != null) Text(position, style = MaterialTheme.typography.titleSmall)
            if (note != null) Text(note, style = MaterialTheme.typography.bodyMedium, color = InkSoft)
        }
        action()
    }
}

/** Asks for permission at the moment it is needed, then reads one position. */
@Composable
fun LocationButton(container: AppContainer, label: String, onLocation: (Location) -> Unit) {
    val scope = rememberCoroutineScope()
    var searching by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    fun read() {
        searching = true
        message = null
        scope.launch {
            val fix = container.location.current()
            searching = false
            if (fix != null) onLocation(fix) else message = "No position found. Check that location is on, move to open sky and try again, or describe the place."
        }
    }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { granted ->
        if (granted.values.any { it }) read() else message = "Location is not allowed. You can still pick a sector or type a landmark."
    }
    SoftButton(if (searching) "Finding your position" else label, Modifier.fillMaxWidth(), Icons.Pin, enabled = !searching) {
        if (container.location.hasPermission()) read()
        else ask.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION))
    }
    message?.let { Text(it) }
}
