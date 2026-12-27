package gh.gfs.app.ui

import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import gh.gfs.app.device.PhotoFiles
import gh.gfs.core.LocalReport
import gh.gfs.core.LocalState
import gh.gfs.core.LocalStore
import gh.gfs.core.MAX_PHOTOS
import gh.gfs.core.ReportService
import gh.gfs.core.ThreatType
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * The draft being written. Keeps it in memory for the screen and saves it to the phone as it changes, so a
 * flat battery costs at most the last half second of typing (Q2). A draft nobody typed in is not saved.
 */
class ReportEditViewModel(
    private val localId: String,
    private val startWith: ThreatType?, // the threat button that opened a new report
    private val store: LocalStore,
    private val reports: ReportService,
    private val photos: PhotoFiles,
    private val appScope: CoroutineScope,
) : ViewModel() {
    var draft by mutableStateOf<LocalReport?>(null)
        private set
    var problems by mutableStateOf(emptyList<String>())
        private set
    var photoMessage by mutableStateOf<String?>(null)
        private set
    var busy by mutableStateOf(false)
        private set

    private var changed = false
    private var finished = false // submitted or deleted: a late save must not bring the draft back
    private var pendingSave: Job? = null
    private val saving = Mutex()

    private val loading = viewModelScope.launch {
        draft = store.report(localId)?.takeIf { it.state == LocalState.DRAFT } ?: reports.newDraft().copy(localId = localId, threatType = startWith)
    }

    fun edit(change: LocalReport.() -> LocalReport) {
        draft = draft?.change() ?: return
        changed = true
        problems = emptyList() // checked again on the next send
        pendingSave?.cancel()
        pendingSave = viewModelScope.launch { delay(500); saveNow() }
    }

    /** Runs in the app's scope, so it finishes even though the screen is closing. */
    fun saveNow() {
        val snapshot = draft ?: return
        if (!changed) return
        changed = false
        appScope.launch { saving.withLock { if (!finished) reports.saveDraft(snapshot) } }
    }

    fun submit(onQueued: () -> Unit) {
        val snapshot = draft ?: return
        busy = true
        pendingSave?.cancel()
        viewModelScope.launch {
            saving.withLock {
                problems = reports.submit(snapshot)
                finished = problems.isEmpty()
            }
            busy = false
            if (finished) onQueued() else saveNow()
        }
    }

    fun delete(onDeleted: () -> Unit) {
        pendingSave?.cancel()
        viewModelScope.launch {
            saving.withLock {
                finished = true
                store.deleteReport(localId)
                draft?.photoPaths?.forEach(photos::delete)
            }
            onDeleted()
        }
    }

    fun addCameraPhoto(path: String) = addPhotos(1) { listOf(photos.importCamera(path)) }
    fun addPickedPhotos(uris: List<Uri>) = addPhotos(uris.size) { room -> uris.take(room).map { photos.importPicked(it) } }

    private fun addPhotos(count: Int, import: suspend (room: Int) -> List<String?>) {
        if (count == 0) return
        busy = true
        photoMessage = "Preparing photo"
        viewModelScope.launch {
            loading.join() // after a restart the camera result can arrive before the draft is loaded
            val room = MAX_PHOTOS - draft!!.photoPaths.size
            val added = import(room)
            edit { copy(photoPaths = photoPaths + added.filterNotNull()) }
            saveNow()
            photoMessage = when {
                null in added -> "A photo could not be read. Try another one."
                count > room -> "Only $MAX_PHOTOS photos fit in one report."
                else -> null
            }
            busy = false
        }
    }

    fun removePhoto(path: String) {
        edit { copy(photoPaths = photoPaths - path) }
        saveNow()
        photos.delete(path)
    }

    fun show(message: String) { photoMessage = message }
}
