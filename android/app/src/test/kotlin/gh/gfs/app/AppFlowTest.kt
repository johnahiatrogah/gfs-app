package gh.gfs.app

import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.ConnectivityManager
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.work.Configuration
import androidx.work.testing.WorkManagerTestInitHelper
import gh.gfs.app.ui.MainActivity
import gh.gfs.core.LocalState
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.ExternalResource
import org.junit.rules.RuleChain
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.ShadowNetwork
import java.io.File

/**
 * The whole app on a simulated Android 10 phone (720 x 1480), against a small fake server.
 * Set GFS_SCREENSHOTS to a folder to save a picture of each step.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "w360dp-h740dp-xhdpi")
@OptIn(ExperimentalTestApi::class)
class AppFlowTest {
    private val app get() = ApplicationProvider.getApplicationContext<GfsApplication>()
    private val web = MockWebServer()
    private var offline = false
    private var closed = false // a supervisor has closed the ranger's own report
    private val received = mutableListOf<RecordedRequest>()
    private val compose = createAndroidComposeRule<MainActivity>()

    // WorkManager must be ready before the activity starts.
    private val work = object : ExternalResource() {
        override fun before() = WorkManagerTestInitHelper.initializeTestWorkManager(app, Configuration.Builder().build())
    }
    @get:Rule val rules: RuleChain = RuleChain.outerRule(work).around(compose)

    @Before fun startServer() {
        web.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                if (offline) return MockResponse().setResponseCode(503).setBody("""{"code":"DOWN","message":"Down"}""")
                synchronized(received) { received += request }
                val path = request.path!!.removePrefix("/api/v1").substringBefore('?')
                return MockResponse().setHeader("Content-Type", "application/json").setBody(when {
                    path == "/auth/login" -> """{"accessToken":"t1","expiresIn":3600,"role":"RANGER","userId":"usr_kofi","name":"Kofi Boateng"}"""
                    path == "/me" -> """{"id":"usr_kofi","email":"kofi@gfs.test","name":"Kofi Boateng","role":"RANGER","postId":"post_atewa"}"""
                    path == "/app/latest" -> """{"versionCode":999,"versionName":"9.9.0","sizeBytes":8200000,"notes":"Reports open faster."}"""
                    path == "/sectors" -> """{"items":[{"id":"sec_n","name":"Atewa North","postId":"post_atewa","postName":"Atewa"},{"id":"sec_b","name":"Bia East","postId":"post_bia","postName":"Bia"}]}"""
                    path == "/incidents" -> """{"incidentId":"inc_1","status":"REPORTED","version":1,"locationFlag":"MISSING"}"""
                    path == "/assignments/asg_7" -> """{"assignmentId":"asg_7","status":"IN_PROGRESS","version":3}"""
                    path == "/sync" && closed -> """{"changes":[{"recordType":"INCIDENT","recordId":"inc_1","operation":"UPSERT","version":5,"data":{"id":"inc_1","threatType":"FIRE","status":"CLOSED","outcome":"CONFIRMED","version":5,"description":"Thick smoke on the ridge above the cocoa farms","locationFlag":"MISSING","observedAt":"2026-12-21T09:30:00Z","source":"RANGER","reportedByMe":true}}],"nextCursor":"3","hasMore":false}"""
                    path == "/sync" -> if (request.path!!.contains("cursor")) """{"changes":[],"nextCursor":"2","hasMore":false}""" else """{"changes":[
                        {"recordType":"INCIDENT","recordId":"inc_7","operation":"UPSERT","version":2,"data":{"id":"inc_7","threatType":"MINING","status":"ASSIGNED","version":2,"description":"Fresh pits and a water pump beside the Birim river","latitude":6.21,"longitude":-0.57,"locationFlag":"OK","observedAt":"2026-12-20T09:30:00Z","source":"PUBLIC","reportedByMe":false,"assignmentId":"asg_7","photoIds":["p1"]}},
                        {"recordType":"ASSIGNMENT","recordId":"asg_7","operation":"UPSERT","version":2,"data":{"id":"asg_7","incidentId":"inc_7","status":"ASSIGNED","findings":null,"assignedAt":"2026-12-20T10:00:00Z"}}],"nextCursor":"2","hasMore":false}"""
                    else -> return MockResponse().setResponseCode(404).setBody("""{"code":"NOT_FOUND","message":"$path"}""")
                })
            }
        }
        web.start()
    }
    @After fun stopServer() = web.shutdown()

    private fun sync() = runBlocking { app.container.sync() }
    private fun waitFor(text: String) = compose.waitUntilAtLeastOneExists(hasText(text, substring = true), 5_000)
    private fun tap(text: String) = compose.onNodeWithText(text).performScrollTo().performClick()
    /** For a button that never scrolls away. */
    private fun press(text: String) = compose.onNodeWithText(text).performClick()
    private fun shot(name: String) {
        val dir = System.getenv("GFS_SCREENSHOTS")?.ifBlank { null } ?: return
        compose.waitForIdle()
        File(dir).mkdirs()
        compose.runOnUiThread {
            val view = compose.activity.window.decorView
            val picture = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { view.draw(Canvas(it)) }
            File(dir, "$name.png").outputStream().use { picture.compress(Bitmap.CompressFormat.PNG, 100, it) }
        }
    }

    @Test fun `a ranger signs in, reports offline, and the report arrives once the connection is back`() {
        compose.onNodeWithText("Server address (test build only)").performScrollTo().performTextReplacement(web.url("/").toString())
        compose.onNodeWithText("Email").performScrollTo().performTextInput("kofi@gfs.test")
        compose.onNodeWithText("Password").performTextInput("Passw0rd!")
        shot("1-sign-in")
        tap("Sign in")
        waitFor("No reports yet")
        sync()

        offline = true
        compose.onNodeWithText("Fire").performClick()
        waitFor("What did you see?")
        compose.onNodeWithText("Fire").assertIsSelected() // chosen on the home screen
        press("Send report")
        waitFor("Describe what you saw")
        compose.onNodeWithText("Describe it").performScrollTo().performTextInput("Thick smoke on the ridge above the cocoa farms")
        shot("2-report")
        compose.onNodeWithText("Bia East").assertDoesNotExist() // another post's sector
        tap("Atewa North")
        compose.onNodeWithText("Landmark, such as a river or village").performScrollTo().performTextInput("Near the old bridge")
        shot("3-report-location")
        press("Send report")
        waitFor("Waiting to send")
        shot("4-waiting-offline")
        assertTrue(sync()!!.shouldRetry)

        offline = false
        sync()
        waitFor("Reported")
        shot("5-received")
        val posts = synchronized(received) { received.filter { it.path == "/api/v1/incidents" } }
        assertEquals(1, posts.size)
        assertTrue(posts.single().getHeader("Idempotency-Key")!!.length >= 8)

        compose.onNodeWithText("Cases").performClick()
        waitFor("Suspected mining")
        shot("6-cases")
        compose.onNodeWithText("Suspected mining").performClick()
        waitFor("Start investigating")
        shot("7-case")
        press("Start investigating")
        waitFor("Submit findings")
        sync()
        compose.waitUntilDoesNotExist(hasText("Waiting to send", substring = true), 5_000)
        compose.onNodeWithText("Investigating").assert(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, "Now"))
        shot("8-findings")

        // Nobody taps Sync: the connection returns and the change comes in by itself.
        closed = true
        val networks = app.getSystemService(ConnectivityManager::class.java)
        val callbacks = shadowOf(networks).networkCallbacks.toList()
        compose.runOnUiThread { callbacks.forEach { it.onAvailable(ShadowNetwork.newInstance(1)) } }
        compose.onNodeWithContentDescription("Back").performClick()
        waitFor("Finished") // Cases tab
        waitFor("Update available") // the connection also brought news of a newer version
        waitFor("GFS 9.9.0, 8.2 MB")
        shot("11-update")
        compose.onNodeWithText("Later").performClick()
        compose.waitUntilDoesNotExist(hasText("Update available"), 5_000)
        compose.onNodeWithText("Finished").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("My reports").performClick()
        waitFor("Reported, now closed")
        shot("9-closed")
        compose.onNodeWithText("Reported, now closed").performScrollTo().performClick()
        waitFor("Progress")
        shot("10-my-report")
    }

    @Test fun `a draft is saved when the person leaves the screen`() {
        app.container.sessions.signedIn(gh.gfs.core.LoginResponse("t", 1, "PUBLIC", "usr_yaa", "Yaa"), "yaa@gfs.test")
        waitFor("No reports yet")
        compose.onNodeWithText("Fire").performClick()
        waitFor("What did you see?")
        compose.onNodeWithText("Describe it").performScrollTo().performTextInput("Chainsaws at night")
        compose.onNodeWithContentDescription("Back").performClick()
        waitFor("Chainsaws at night")
        val saved = runBlocking { app.container.userData(app.container.sessions.session.value!!).store.reports().single() }
        assertEquals(LocalState.DRAFT, saved.state)
    }
}
