package gh.gfs.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Looper
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import gh.gfs.app.data.GfsDatabase
import gh.gfs.app.data.RoomLocalStore
import gh.gfs.app.device.PhotoFiles
import gh.gfs.app.ui.ReportEditViewModel
import gh.gfs.core.ReportService
import gh.gfs.core.Role
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.GraphicsMode
import java.io.File
import java.time.Duration

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class PhotoFilesTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val photos = PhotoFiles(context)

    private fun picture(path: String, w: Int, h: Int) = File(path).outputStream().use {
        Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888).compress(Bitmap.CompressFormat.JPEG, 95, it)
    }

    @Test fun `a camera photo is shrunk and the original removed`() = runBlocking {
        val (path, _) = photos.newCameraFile()
        picture(path, 4000, 3000)
        val small = photos.importCamera(path)!!
        val size = BitmapFactory.decodeFile(small)
        assertEquals(1280 to 960, size.width to size.height)
        assertFalse(File(path).exists())
        assertTrue(photos.read(small)!!.isNotEmpty())
    }

    @Test fun `an uploaded photo is copied and the person's own file stays`() = runBlocking {
        val own = File(context.cacheDir, "holiday.jpg").path
        picture(own, 800, 600)
        val copy = photos.importPicked(Uri.fromFile(File(own)))!!
        assertTrue(File(own).exists())
        assertEquals(800, BitmapFactory.decodeFile(copy).width)
    }

    @Test fun `a file that is not a picture is refused`() = runBlocking {
        val f = File(context.cacheDir, "notes.jpg").apply { writeText("not a picture") }
        assertNull(photos.importPicked(Uri.fromFile(f)))
    }

    @Test fun `camera and uploaded photos land in the saved draft, three at most`() = runBlocking {
        val db = GfsDatabase.open(context, "photos")
        val store = RoomLocalStore(db)
        val vm = ReportEditViewModel("d1", null, store, ReportService(store, { Role.PUBLIC }), photos, CoroutineScope(Dispatchers.IO))
        fun waitUntil(done: () -> Boolean) {
            val end = System.currentTimeMillis() + 10_000
            while (!done()) { check(System.currentTimeMillis() < end) { "Timed out" }; shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(20)); Thread.sleep(10) }
        }
        // Not newCameraFile(): FileProvider remembers the first test's folder, and each test gets its own.
        val camera = File(context.cacheDir, "camera.jpg").path
        picture(camera, 1600, 1200)
        vm.addCameraPhoto(camera)
        waitUntil { vm.draft?.photoPaths?.size == 1 && !vm.busy }
        vm.addPickedPhotos((1..3).map { i -> File(context.cacheDir, "$i.jpg").also { picture(it.path, 640, 480) }.let(Uri::fromFile) })
        waitUntil { vm.draft?.photoPaths?.size == 3 && !vm.busy }
        assertEquals("Only 3 photos fit in one report.", vm.photoMessage)
        waitUntil { runBlocking { store.report("d1")?.photoPaths == vm.draft!!.photoPaths } }
        db.close()
    }
}
