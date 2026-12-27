package gh.gfs.app

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import gh.gfs.app.update.AppUpdates
import gh.gfs.app.update.Installer
import gh.gfs.core.ReleaseApi
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

/** Finding, postponing and downloading a newer version (ADR-0010). The "app files" here are text: "gfs 6" is version 6. */
@RunWith(AndroidJUnit4::class)
class AppUpdatesTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val web = MockWebServer()
    private var offered = 6
    private var file = "gfs 6"
    private var downloads = 0
    private var clock = 1_000_000L
    private val installed = mutableListOf<String>()
    private val updates = AppUpdates(context, ReleaseApi({ web.url("/").toString() }), object : Installer {
        override val installedVersion = 5L
        override fun versionOf(apk: File) = apk.readText().removePrefix("gfs ").toLongOrNull()
        override fun install(apk: File) { installed += apk.readText() }
    }, CoroutineScope(Dispatchers.IO), { clock })

    @Before fun start() {
        web.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest) = when (request.path) {
                "/api/v1/app/latest" -> if (offered == 0) MockResponse().setResponseCode(404)
                    else MockResponse().setBody("""{"versionCode":$offered,"versionName":"0.$offered","sizeBytes":5,"notes":null}""")
                "/api/v1/app/versions/$offered" -> { downloads++; MockResponse().setBody(file) }
                else -> MockResponse().setResponseCode(404)
            }
        }
        web.start()
    }
    @After fun stop() = web.shutdown()

    private fun check() = runBlocking { updates.check() }
    private fun update() {
        updates.start()
        val end = System.currentTimeMillis() + 5_000
        while (updates.available.value?.progress != null) { check(System.currentTimeMillis() < end) { "Timed out" }; Thread.sleep(5) }
    }

    @Test fun `nothing is shown when this is the newest version, none is published, or there is no connection`() {
        for (v in listOf(0, 4, 5)) { offered = v; check(); assertNull(updates.available.value) }
        web.shutdown()
        check()
        assertNull(updates.available.value)
    }

    @Test fun `Later hides the prompt for a day but keeps the update on offer, and a newer version asks again`() {
        check()
        assertTrue(updates.available.value!!.prompt)
        updates.later()
        check()
        assertFalse(updates.available.value!!.prompt)
        offered = 7
        check()
        assertTrue(updates.available.value!!.prompt)
        offered = 6
        clock += 25 * 60 * 60 * 1000L
        check()
        assertTrue(updates.available.value!!.prompt)
    }

    @Test fun `one tap downloads and opens the installer, and a second try does not download again`() {
        check()
        update()
        assertEquals(listOf("gfs 6"), installed)
        assertNull(updates.available.value!!.problem)
        update()
        assertEquals(2, installed.size)
        assertEquals(1, downloads)
    }

    @Test fun `a cut-off download or a wrong file is never installed`() {
        check()
        for (bad in listOf("gfs", "gfs 5")) {
            file = bad
            update()
            assertNotNull(updates.available.value!!.problem)
        }
        assertTrue(installed.isEmpty())
        file = "gfs 6"
        update()
        assertEquals(listOf("gfs 6"), installed)
    }
}
