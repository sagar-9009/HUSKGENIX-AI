package com.husk9.rio2

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import com.husk9.rio2.ui.screen.MainChatScreen
import com.husk9.rio2.ui.theme.Husk9Rio2Theme
import com.husk9.rio2.viewmodel.RioViewModel

class MainActivity : ComponentActivity() {
    private val viewModel: RioViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            Husk9Rio2Theme {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = androidx.compose.material3.MaterialTheme.colorScheme.background
                ) {
                    MainChatScreen(viewModel = viewModel)
                }
            }
        }
    }
}
