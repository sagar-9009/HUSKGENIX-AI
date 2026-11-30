package com.husk9.rio2.ui.screen

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.husk9.rio2.ui.components.BlueFuturisticHuskyLogo
import com.husk9.rio2.viewmodel.ChatMessage
import com.husk9.rio2.viewmodel.RioViewModel
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MainChatScreen(viewModel: RioViewModel) {
    var drawerState = rememberDrawerState(initialValue = DrawerValue.Closed)
    val scope = rememberCoroutineScope()
    val conversations by viewModel.conversations.collectAsState()
    val activeConv = conversations.find { it.id == viewModel.activeChatId }
    val listState = rememberLazyListState()
    var inputText by remember { mutableStateOf("") }
    var showAIStudioDrawer by remember { mutableStateOf(false) }
    var showGetCodeDialog by remember { mutableStateOf(false) }
    var showCreateAppModal by remember { mutableStateOf(false) }

    // Auto scroll when messages update
    LaunchedEffect(activeConv?.messages?.size) {
        if (activeConv?.messages?.isNotEmpty() == true) {
            listState.animateScrollToItem(activeConv.messages.size - 1)
        }
    }

    ModalNavigationDrawer(
        drawerState = drawerState,
        drawerContent = {
            ModalDrawerSheet(
                modifier = Modifier.width(300.dp),
                containerColor = Color(0xFF161718)
            ) {
                Column(modifier = Modifier.fillMaxSize().padding(16.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            BlueFuturisticHuskyLogo(28.dp)
                            Text("Husk9", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                        }
                        IconButton(onClick = { viewModel.startNewChat() }) {
                            Icon(androidx.compose.material.icons.Icons.Default.Add, contentDescription = "New Chat", tint = Color.Cyan)
                        }
                    }

                    Spacer(modifier = Modifier.height(16.dp))

                    Button(
                        onClick = {
                            viewModel.startNewChat()
                            scope.launch { drawerState.close() }
                        },
                        modifier = Modifier.fillMaxWidth(),
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF2563EB))
                    ) {
                        Text("+ New Chat", color = Color.White)
                    }

                    Spacer(modifier = Modifier.height(12.dp))

                    Text("Recent Conversations", color = Color(0xFF888B94), fontSize = 12.sp, fontWeight = FontWeight.Bold)

                    Spacer(modifier = Modifier.height(8.dp))

                    LazyColumn(modifier = Modifier.weight(1f)) {
                        items(conversations) { conv ->
                            val isSelected = conv.id == viewModel.activeChatId
                            Surface(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 4.dp),
                                color = if (isSelected) Color(0xFF282A2C) else Color.Transparent,
                                shape = RoundedCornerShape(10.dp),
                                onClick = {
                                    viewModel.activeChatId = conv.id
                                    scope.launch { drawerState.close() }
                                }
                            ) {
                                Text(
                                    text = conv.title,
                                    color = if (isSelected) Color.White else Color(0xFFCCCCCC),
                                    fontSize = 13.sp,
                                    modifier = Modifier.padding(12.dp),
                                    maxLines = 1
                                )
                            }
                        }
                    }

                    Divider(color = Color.White.copy(alpha = 0.1f))

                    Row(
                        modifier = Modifier.fillMaxWidth().padding(top = 12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        TextButton(onClick = { viewModel.clearAllChats() }) {
                            Text("Clear History", color = Color(0xFFFF5555), fontSize = 12.sp)
                        }
                    }
                }
            }
        }
    ) {
        Scaffold(
            topBar = {
                TopAppBar(
                    title = {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            BlueFuturisticHuskyLogo(24.dp)
                            Text(
                                text = when(viewModel.modelType) {
                                    "rio-ultra" -> "Rio 2.0 Ultra"
                                    "google-ai-studio" -> "Husk9 AI Studio"
                                    "rio-thinking" -> "Rio 2.0 Thinking"
                                    "rio-flash" -> "Rio 2.0 Flash"
                                    else -> "Rio 1.0"
                                },
                                color = Color.White,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    },
                    navigationIcon = {
                        IconButton(onClick = { scope.launch { drawerState.open() } }) {
                            Icon(androidx.compose.material.icons.Icons.Default.Menu, contentDescription = "Menu", tint = Color.White)
                        }
                    },
                    actions = {
                        TextButton(onClick = { showAIStudioDrawer = true }) {
                            Text("AI Studio", color = Color(0xFF00E5FF), fontSize = 12.sp, fontWeight = FontWeight.Bold)
                        }
                    },
                    colors = TopAppBarDefaults.topAppBarColors(containerColor = Color(0xFF131314))
                )
            },
            bottomBar = {
                Surface(
                    color = Color(0xFF161718),
                    modifier = Modifier.fillMaxWidth(),
                    tonalElevation = 8.dp
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        OutlinedTextField(
                            value = inputText,
                            onValueChange = { inputText = it },
                            placeholder = { Text("Ask Rio 2.0 Ultra anything...", color = Color(0xFF71767B)) },
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(24.dp),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = Color(0xFF00E5FF),
                                unfocusedBorderColor = Color.White.copy(alpha = 0.15f),
                                focusedTextColor = Color.White,
                                unfocusedTextColor = Color.White,
                                cursorColor = Color(0xFF00E5FF)
                            ),
                            maxLines = 4
                        )

                        Button(
                            onClick = {
                                val text = inputText
                                inputText = ""
                                viewModel.sendMessage(text)
                            },
                            enabled = inputText.isNotBlank() && !viewModel.isGenerating,
                            shape = RoundedCornerShape(24.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF2563EB))
                        ) {
                            Text("Send", color = Color.White, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            },
            containerColor = Color(0xFF131314)
        ) { padding ->
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
            ) {
                val messages = activeConv?.messages ?: emptyList()
                if (messages.isEmpty()) {
                    // Welcome View
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(24.dp),
                        verticalArrangement = Arrangement.Center,
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        BlueFuturisticHuskyLogo(64.dp)
                        Spacer(modifier = Modifier.height(16.dp))
                        Text(
                            text = "Hello, Husky",
                            color = Color.White,
                            fontSize = 28.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            text = "Powered by Rio 2.0 Ultra & Husk9 AI Studio. Build any app, 3D games with high graphics, and create without limits.",
                            color = Color(0xFF888B94),
                            fontSize = 14.sp,
                            textAlign = androidx.compose.ui.text.style.TextAlign.Center
                        )
                    }
                } else {
                    LazyColumn(
                        state = listState,
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(horizontal = 16.dp),
                        verticalArrangement = Arrangement.spacedBy(16.dp)
                    ) {
                        items(messages) { msg ->
                            val isUser = msg.role == "user"
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = if (isUser) Arrangement.End else Arrangement.Start
                            ) {
                                Surface(
                                    shape = RoundedCornerShape(20.dp),
                                    color = if (isUser) Color(0xFF2B2C2E) else Color(0xFF1E1F20),
                                    modifier = Modifier.widthIn(max = 320.dp)
                                ) {
                                    Column(modifier = Modifier.padding(14.dp)) {
                                        Text(
                                            text = msg.text.ifEmpty { "Thinking..." },
                                            color = Color.White,
                                            fontSize = 14.sp
                                        )

                                        if (msg.groundingSources.isNotEmpty()) {
                                            Spacer(modifier = Modifier.height(8.dp))
                                            Text(
                                                text = "Sources: ${msg.groundingSources.size} web links",
                                                color = Color(0xFF00E5FF),
                                                fontSize = 11.sp
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
