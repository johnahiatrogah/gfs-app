package gh.gfs.app.ui

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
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
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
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
        if (BuildConfig.DEBUG) {
            if (server.trim().toHttpUrlOrNull() == null) { message = "The server address must look like http://192.168.1.20:3000"; return }
            container.sessions.setServerUrl(server)
        }
        busy = true
        scope.launch {
            message = if (creating) container.register(email, password, name, contact) else container.signIn(email, password)
            busy = false
        }
    }

    FormScreen(if (creating) "Create an account" else "GFS sign in", onCancel) {
        Text(if (creating) "For members of the public who want to report a threat to the forest."
            else "Report illegal mining, illegal logging and forest fires, even without a signal.")
        if (creating) OutlinedTextField(name, { name = it }, Modifier.fillMaxWidth(), label = { Text("Your name") }, singleLine = true)
        OutlinedTextField(email, { email = it }, Modifier.fillMaxWidth(), label = { Text("Email") }, singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email))
        OutlinedTextField(password, { password = it }, Modifier.fillMaxWidth(), label = { Text("Password") }, singleLine = true,
            supportingText = if (creating) ({ Text("At least 8 characters") }) else null,
            visualTransformation = PasswordVisualTransformation(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password))
        if (creating) OutlinedTextField(contact, { contact = it }, Modifier.fillMaxWidth(), label = { Text("Phone number (optional)") },
            supportingText = { Text("Only supervisors can see it. Rangers never see who sent a tip.") }, singleLine = true)
        message?.let { Problems(listOf(it)) }
        Button(::go, Modifier.fillMaxWidth(), enabled = !busy && email.isNotBlank() && password.isNotEmpty()) {
            Text(if (busy) "Please wait" else if (creating) "Create account" else "Sign in")
        }
        TextButton({ creating = !creating; message = null }) {
            Text(if (creating) "I already have an account" else "New here? Create an account to send tips")
        }
        if (!creating) Text("Rangers: request your account on the GFS website. A supervisor approves it.")
        if (BuildConfig.DEBUG) OutlinedTextField(server, { server = it }, Modifier.fillMaxWidth(), label = { Text("Server address (test build only)") },
            singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri))
    }
}
