package com.husk9.rio2.network

import com.google.gson.JsonObject
import okhttp3.ResponseBody
import retrofit2.Response
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Streaming

data class ChatMessageDto(
    val role: String,
    val text: String,
    val images: List<ImageAttachmentDto>? = null
)

data class ImageAttachmentDto(
    val name: String,
    val mimeType: String,
    val data: String
)

data class FewShotExampleDto(
    val id: String,
    val input: String,
    val output: String
)

data class AIStudioConfigDto(
    val temperature: Float,
    val topP: Float,
    val maxOutputTokens: Int,
    val systemInstruction: String,
    val responseMimeType: String,
    val thinkingBudget: Int,
    val safetyThreshold: String,
    val enableGoogleSearch: Boolean,
    val enableCodeExecution: Boolean,
    val stopSequences: List<String>,
    val fewShotExamples: List<FewShotExampleDto>,
    val jsonSchemaPreset: String? = null,
    val customJsonSchema: String? = null
)

data class ChatRequestDto(
    val messages: List<ChatMessageDto>,
    val modelType: String,
    val gemPersona: String,
    val customSystemInstruction: String?,
    val aiStudioConfig: AIStudioConfigDto
)

data class TitleRequestDto(
    val prompt: String
)

data class TitleResponseDto(
    val title: String
)

data class ModifyRequestDto(
    val content: String,
    val style: String
)

data class ModifyResponseDto(
    val modifiedText: String
)

interface RioApiService {
    @Streaming
    @POST("api/rio/chat")
    suspend fun streamChat(@Body request: ChatRequestDto): Response<ResponseBody>

    @POST("api/rio/generate-title")
    suspend fun generateTitle(@Body request: TitleRequestDto): TitleResponseDto

    @POST("api/rio/modify")
    suspend fun modifyResponse(@Body request: ModifyRequestDto): ModifyResponseDto

    @GET("api/health")
    suspend fun checkHealth(): JsonObject

    companion object {
        const val BASE_URL = "https://ais-dev-nl35dvemtyopfrtosmfc6x-391267807737.asia-northeast1.run.app/"
        
        fun create(): RioApiService {
            val retrofit = Retrofit.Builder()
                .baseUrl(BASE_URL)
                .addConverterFactory(GsonConverterFactory.create())
                .build()
            return retrofit.create(RioApiService::class.java)
        }
    }
}
