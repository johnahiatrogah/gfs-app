package gh.gfs.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import gh.gfs.app.AppContainer
import gh.gfs.app.BuildConfig
import kotlinx.coroutines.launch
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

/** Sign in, or create a local-user account. [knownEmail] is set when an expired sign-in is being renewed. */
@Composable
fun SignInScreen(container: AppContainer, knownEmail: String?, onCancel: (() -> Unit)?) {
    val scope = rememberCoroutineScope()
    var creating by rememberSaveable { mutableStateOf(false) }
    var email by rememberSaveable { mutableStateOf(knownEmail.orEmpty()) }
    var password by remember { mutableStateOf("") } // never written to saved state
    var name by rememberSaveable { mutableStateOf("") }
    var contact by rememberSaveable { mutableStateOf("") }
    var server by rememberSaveable { mutableStateOf(container.sessions.serverUrl) }
    var message by rememberSaveable { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }

    fun go() {
        if (BuildConfig.TEST_BUILD) {
            if (server.trim().toHttpUrlOrNull() == null) { message = "The server address must look like http://192.168.1.20:3000"; return }
            container.sessions.setServerUrl(server)
        }
        busy = true
        scope.launch {
            message = if (creating) container.register(email, password, name, contact) else container.signIn(email, password)
            busy = false
        }
    }

    // Hills behind, and the form on a white curved sheet over them. The whole screen scrolls when the keyboard is open.
    Box(Modifier.fillMaxSize().background(Color.White).verticalScroll(rememberScrollState())) {
        ForestScene(Modifier.fillMaxWidth().height(290.dp))
        Column {
            Column(Modifier.fillMaxWidth().heightIn(min = 244.dp).padding(horizontal = 24.dp, vertical = 20.dp)) {
                if (onCancel != null) IconButton(onCancel, Modifier.offset(x = (-12).dp)) { Icon(Icons.Back, "Back", tint = Color.White) }
                Text("GFS", color = Gold, style = MaterialTheme.typography.headlineLarge)
                Text(if (creating) "Create an account" else "Protect the forest around you", Modifier.widthIn(max = 250.dp).semantics { heading() },
                    color = Color.White, style = MaterialTheme.typography.headlineSmall)
            }
            Column(Modifier.fillMaxWidth().clip(SheetShape).background(Color.White).padding(24.dp), Arrangement.spacedBy(12.dp)) {
                if (creating) {
                    Text("For members of the public who want to report a threat to the forest.")
                    Input(name, { name = it }, "Your name")
                }
                Input(email, { email = it }, "Email", keyboard = KeyboardOptions(keyboardType = KeyboardType.Email))
                Input(password, { password = it }, "Password", hint = if (creating) "At least 8 characters" else null,
                    keyboard = KeyboardOptions(keyboardType = KeyboardType.Password), shown = PasswordVisualTransformation())
                if (creating) Input(contact, { contact = it }, "Phone number (optional)", hint = "Only supervisors can see it. Rangers never see who sent a tip.")
                message?.let { Problems(listOf(it)) }
                MainButton(if (busy) "Please wait" else if (creating) "Create account" else "Sign in",
                    enabled = !busy && email.isNotBlank() && password.isNotEmpty(), onClick = ::go)
                SoftButton(if (creating) "I already have an account" else "New here? Create an account", Modifier.fillMaxWidth()) {
                    creating = !creating
                    message = null
                }
                if (!creating) Text("Rangers request an account on the GFS website. A supervisor approves it.", Modifier.fillMaxWidth(),
                    color = InkSoft, style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center)
                if (BuildConfig.TEST_BUILD) Input(server, { server = it }, "Server address (test build only)", keyboard = KeyboardOptions(keyboardType = KeyboardType.Uri))
            }
        }
    }
}
