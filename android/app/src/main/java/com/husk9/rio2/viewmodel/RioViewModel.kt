package com.husk9.rio2.viewmodel

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.google.gson.Gson
import com.google.gson.reflect.TypeToken
import com.husk9.rio2.data.AppDatabase
import com.husk9.rio2.data.ConversationEntity
import com.husk9.rio2.network.*
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import okhttp3.ResponseBody
import java.io.BufferedReader
import java.io.InputStreamReader

data class ChatMessage(
    val id: String,
    val role: String, // "user" or "model"
    val text: String,
    val isStreaming: Boolean = false,
    val groundingSources: List<GroundingSource> = emptyList(),
    val searchQueries: List<String> = emptyList()
)

data class GroundingSource(
    val title: String,
    val uri: String
)

data class Conversation(
    val id: String,
    val title: String,
    val createdAt: Long,
    val updatedAt: Long,
    val messages: List<ChatMessage>,
    val gemId: String? = null,
    val isPinned: Boolean = false
)

data class AIStudioConfig(
    val temperature: Float = 1.0f,
    val topP: Float = 0.95f,
    val maxOutputTokens: Int = 8192,
    val systemInstruction: String = "You are Husk9, powered by Rio 2.0 Ultra and Husk9 AI Studio. Provide supreme, complete, and production-ready code, games, and applications.",
    val responseMimeType: String = "text/plain",
    val thinkingBudget: Int = 0,
    val safetyThreshold: String = "BLOCK_NONE",
    val enableGoogleSearch: Boolean = false,
    val enableCodeExecution: Boolean = false,
    val stopSequences: List<String> = emptyList(),
    val fewShotExamples: List<FewShotExampleDto> = emptyList()
)

class RioViewModel(application: Application) : AndroidViewModel(application) {
    private val dao = AppDatabase.getDatabase(application).conversationDao()
    private val api = RioApiService.create()
    private val gson = Gson()

    val conversations: StateFlow<List<Conversation>> = dao.getAllConversations()
        .map { list ->
            list.map { entity ->
                val type = object : TypeToken<List<ChatMessage>>() {}.type
                val msgs: List<ChatMessage> = gson.fromJson(entity.messagesJson, type) ?: emptyList()
                Conversation(
                    id = entity.id,
                    title = entity.title,
                    createdAt = entity.createdAt,
                    updatedAt = entity.updatedAt,
                    messages = msgs,
                    gemId = entity.gemId,
                    isPinned = entity.isPinned
                )
            }
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    var activeChatId by mutableStateOf<String?>(null)
    var modelType by mutableStateOf("rio-ultra")
    var isGenerating by mutableStateOf(false)
    var aiStudioConfig by mutableStateOf(AIStudioConfig())
    var isAIStudioDrawerOpen by mutableStateOf(false)
    var layoutView by mutableStateOf("workspace") // "workspace" or "chat-focus"

    fun startNewChat(gemId: String? = null) {
        val newId = "conv-" + System.currentTimeMillis()
        val newConv = Conversation(
            id = newId,
            title = "New conversation",
            createdAt = System.currentTimeMillis(),
            updatedAt = System.currentTimeMillis(),
            messages = emptyList(),
            gemId = gemId
        )
        viewModelScope.launch {
            saveConversationToDb(newConv)
            activeChatId = newId
        }
    }

    fun sendMessage(prompt: String) {
        if (prompt.isBlank() || isGenerating) return
        var currentId = activeChatId
        if (currentId == null) {
            val newId = "conv-" + System.currentTimeMillis()
            val newConv = Conversation(
                id = newId,
                title = prompt.take(30),
                createdAt = System.currentTimeMillis(),
                updatedAt = System.currentTimeMillis(),
                messages = emptyList()
            )
            viewModelScope.launch {
                saveConversationToDb(newConv)
                activeChatId = newId
            }
            currentId = newId
        }

        val userMsg = ChatMessage(
            id = "msg-" + System.currentTimeMillis(),
            role = "user",
            text = prompt
        )

        val modelMsgId = "msg-" + (System.currentTimeMillis() + 1)
        val modelMsg = ChatMessage(
            id = modelMsgId,
            role = "model",
            text = "",
            isStreaming = true
        )

        viewModelScope.launch {
            val currentConv = dao.getConversationById(currentId!!)
            val type = object : TypeToken<List<ChatMessage>>() {}.type
            val existingMsgs: MutableList<ChatMessage> = if (currentConv != null) {
                gson.fromJson(currentConv.messagesJson, type) ?: mutableListOf()
            } else {
                mutableListOf()
            }

            existingMsgs.add(userMsg)
            existingMsgs.add(modelMsg)
            updateConversationMessages(currentId, existingMsgs)

            isGenerating = true
            try {
                val chatReq = ChatRequestDto(
                    messages = existingMsgs.dropLast(1).map { ChatMessageDto(it.role, it.text) },
                    modelType = modelType,
                    gemPersona = "default",
                    customSystemInstruction = aiStudioConfig.systemInstruction,
                    aiStudioConfig = AIStudioConfigDto(
                        temperature = aiStudioConfig.temperature,
                        topP = aiStudioConfig.topP,
                        maxOutputTokens = aiStudioConfig.maxOutputTokens,
                        systemInstruction = aiStudioConfig.systemInstruction,
                        responseMimeType = aiStudioConfig.responseMimeType,
                        thinkingBudget = aiStudioConfig.thinkingBudget,
                        safetyThreshold = aiStudioConfig.safetyThreshold,
                        enableGoogleSearch = aiStudioConfig.enableGoogleSearch,
                        enableCodeExecution = aiStudioConfig.enableCodeExecution,
                        stopSequences = aiStudioConfig.stopSequences,
                        fewShotExamples = aiStudioConfig.fewShotExamples
                    )
                )

                val response = api.streamChat(chatReq)
                if (response.isSuccessful && response.body() != null) {
                    val body: ResponseBody = response.body()!!
                    val reader = BufferedReader(InputStreamReader(body.byteStream()))
                    var accumulatedText = ""
                    val sources = mutableListOf<GroundingSource>()
                    val queries = mutableListOf<String>()

                    var line = reader.readLine()
                    while (line != null) {
                        if (line.startsWith("data: ")) {
                            val dataStr = line.substring(6).trim()
                            if (dataStr == "[DONE]") break
                            try {
                                val json = com.google.gson.JsonParser.parseString(dataStr).asJsonObject
                                if (json.has("text")) {
                                    accumulatedText += json.get("text").asString
                                }
                                if (json.has("groundingSources")) {
                                    val arr = json.getAsJsonArray("groundingSources")
                                    for (elem in arr) {
                                        val obj = elem.asJsonObject
                                        sources.add(GroundingSource(obj.get("title")?.asString ?: "", obj.get("uri")?.asString ?: ""))
                                    }
                                }
                                if (json.has("searchQueries")) {
                                    val arr = json.getAsJsonArray("searchQueries")
                                    for (elem in arr) {
                                        queries.add(elem.asString)
                                    }
                                }

                                // Update message live in DB
                                val updatedList = existingMsgs.toMutableList()
                                val idx = updatedList.indexOfFirst { it.id == modelMsgId }
                                if (idx != -1) {
                                    updatedList[idx] = ChatMessage(
                                        id = modelMsgId,
                                        role = "model",
                                        text = accumulatedText,
                                        isStreaming = true,
                                        groundingSources = sources.distinct(),
                                        searchQueries = queries.distinct()
                                    )
                                    updateConversationMessages(currentId, updatedList)
                                }
                            } catch (e: Exception) {
                                // ignore parse error
                            }
                        }
                        line = reader.readLine()
                    }

                    // Finalize streaming
                    val finalList = existingMsgs.toMutableList()
                    val idx = finalList.indexOfFirst { it.id == modelMsgId }
                    if (idx != -1) {
                        finalList[idx] = ChatMessage(
                            id = modelMsgId,
                            role = "model",
                            text = accumulatedText,
                            isStreaming = false,
                            groundingSources = sources.distinct(),
                            searchQueries = queries.distinct()
                        )
                        updateConversationMessages(currentId, finalList)
                    }

                    // Generate title if first message
                    if (existingMsgs.size <= 2) {
                        try {
                            val titleRes = api.generateTitle(TitleRequestDto(prompt))
                            val conv = dao.getConversationById(currentId)
                            if (conv != null) {
                                dao.insertConversation(conv.copy(title = titleRes.title, updatedAt = System.currentTimeMillis()))
                            }
                        } catch (e: Exception) {
                            // ignore title error
                        }
                    }
                }
            } catch (e: Exception) {
                val finalList = existingMsgs.toMutableList()
                val idx = finalList.indexOfFirst { it.id == modelMsgId }
                if (idx != -1) {
                    finalList[idx] = ChatMessage(
                        id = modelMsgId,
                        role = "model",
                        text = accumulatedText.ifEmpty { "Error connecting to Rio 2.0 Ultra backend: ${e.message}" },
                        isStreaming = false
                    )
                    updateConversationMessages(currentId, finalList)
                }
            } finally {
                isGenerating = false
            }
        }
    }

    private suspend fun saveConversationToDb(conv: Conversation) {
        val entity = ConversationEntity(
            id = conv.id,
            title = conv.title,
            createdAt = conv.createdAt,
            updatedAt = conv.updatedAt,
            gemId = conv.gemId,
            isPinned = conv.isPinned,
            messagesJson = gson.toJson(conv.messages)
        )
        dao.insertConversation(entity)
    }

    private suspend fun updateConversationMessages(convId: String, messages: List<ChatMessage>) {
        val conv = dao.getConversationById(convId) ?: return
        val entity = conv.copy(
            updatedAt = System.currentTimeMillis(),
            messagesJson = gson.toJson(messages)
        )
        dao.insertConversation(entity)
    }

    fun deleteConversation(id: String) {
        viewModelScope.launch {
            dao.deleteConversation(id)
            if (activeChatId == id) {
                activeChatId = null
            }
        }
    }

    fun clearAllChats() {
        viewModelScope.launch {
            dao.clearAll()
            activeChatId = null
        }
    }
}
