package gh.gfs.app.ui

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import gh.gfs.app.GfsApplication

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val container = (application as GfsApplication).container
        setContent { GfsTheme { GfsApp(container) } }
    }
}
