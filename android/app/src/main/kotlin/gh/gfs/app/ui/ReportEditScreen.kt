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
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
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
fun ReportEditScreen(container: AppContainer, data: AppContainer.UserData, localId: String, onDone: () -> Unit) {
    val vm = viewModel(key = localId) { ReportEditViewModel(localId, data.store, data.reports, container.photos, container.appScope) }
    val sectors by remember(data) { data.store.observeSectors() }.collectAsStateWithLifecycle(emptyList())
    val leave = { vm.saveNow(); onDone() }
    BackHandler(onBack = leave)
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { vm.saveNow() } // the app went to the background

    FormScreen("Report a threat", leave) {
        val d = vm.draft ?: return@FormScreen
        SectionTitle("What did you see?")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            ThreatType.entries.forEach { t ->
                FilterChip(d.threatType == t, { vm.edit { copy(threatType = t) } }, label = { Text(t.label) })
            }
        }
        OutlinedTextField(d.description, { text -> vm.edit { copy(description = text) } }, Modifier.fillMaxWidth(),
            label = { Text("Describe it") }, minLines = 4, supportingText = { Text("${d.description.length} of 2000") })

        SectionTitle("Photos (up to $MAX_PHOTOS)")
        PhotoPicker(container, vm)

        SectionTitle("Where?")
        LocationButton(container, "Use my location") { l ->
            vm.edit { copy(latitude = l.latitude, longitude = l.longitude, accuracyM = l.accuracy.toDouble().takeIf { l.hasAccuracy() }, locationSource = LocationSource.GPS) }
        }
        if (d.latitude != null) {
            Text("%.5f, %.5f".format(d.latitude, d.longitude) + (d.accuracyM?.let { ", within ${it.toInt()} m" } ?: ""))
            TextButton({ vm.edit { copy(latitude = null, longitude = null, accuracyM = null, locationSource = null) } }) { Text("Remove position") }
        }
        Text(locationFlagLabel(locationFlag(d.latitude != null, d.locationSource, d.accuracyM)))
        if (sectors.isNotEmpty()) {
            Text("Forest sector")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                sectors.forEach { s ->
                    FilterChip(d.sectorId == s.id, { vm.edit { copy(sectorId = if (sectorId == s.id) null else s.id) } }, label = { Text(s.name) })
                }
            }
        }
        OutlinedTextField(d.landmark.orEmpty(), { text -> vm.edit { copy(landmark = text) } }, Modifier.fillMaxWidth(),
            label = { Text("Landmark, such as a river or village") })

        Problems(vm.problems)
        Button({ vm.submit { container.scheduler.syncNow(); onDone() } }, Modifier.fillMaxWidth(), enabled = !vm.busy) { Text("Send report") }
        Text("No signal? Send it anyway. It waits on this phone and goes out when there is a connection.")
        TextButton({ vm.delete(onDone) }) { Text("Delete draft") }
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

    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        paths.forEachIndexed { i, path ->
            Column { Photo(path, i + 1); TextButton({ vm.removePhoto(path) }) { Text("Remove") } }
        }
    }
    if (paths.size < MAX_PHOTOS) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        OutlinedButton({
            val (path, uri) = container.photos.newCameraFile()
            cameraFile = path
            // Fails only on a phone with no camera app.
            runCatching { camera.launch(uri) }.onFailure { container.photos.delete(path); cameraFile = null; vm.show("No camera app was found.") }
        }, enabled = !vm.busy) { Text("Take photo") }
        OutlinedButton({ gallery.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }, enabled = !vm.busy) {
            Text("Upload photo")
        }
    }
    vm.photoMessage?.let { Text(it) }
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
    OutlinedButton({
        if (container.location.hasPermission()) read()
        else ask.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION))
    }, enabled = !searching) { Text(if (searching) "Finding your position" else label) }
    message?.let { Text(it) }
}
