# Stack Patterns: Android/Kotlin

Patterns and conventions for Android development in Witness.

## Project Structure

```
app/src/main/
├── java/com/witness/app/
│   ├── MainActivity.kt          # Entry point
│   ├── data/                    # Data layer
│   │   ├── local/              # Room DB, SharedPreferences
│   │   ├── remote/             # API client, DTOs
│   │   └── repository/         # Repository implementations
│   ├── domain/                  # Business logic
│   │   ├── model/              # Domain models
│   │   ├── usecase/            # Use cases
│   │   └── repository/         # Repository interfaces
│   ├── crypto/                  # Encryption layer
│   │   ├── KeyManager.kt       # Keystore operations
│   │   ├── ChunkEncryptor.kt   # AES-GCM encryption
│   │   └── KeyDerivation.kt    # Argon2, HKDF
│   ├── recording/               # Camera/recording
│   │   ├── RecordingService.kt # Foreground service
│   │   ├── ChunkManager.kt     # Chunk lifecycle
│   │   └── Encoder.kt          # MediaCodec wrapper
│   ├── upload/                  # Upload pipeline
│   │   ├── UploadWorker.kt     # WorkManager job
│   │   ├── UploadQueue.kt      # Queue management
│   │   └── ChunkUploader.kt    # HTTP upload
│   └── ui/                      # Presentation
│       ├── screens/            # Compose screens
│       ├── viewmodel/          # ViewModels
│       └── components/         # Reusable composables
└── res/
    └── ...
```

## Coroutines Patterns

### Proper Scope Management

```kotlin
// ✅ GOOD: ViewModel-scoped
class RecordingViewModel : ViewModel() {
    fun startRecording() {
        viewModelScope.launch {
            recordingUseCase.start()
        }
    }
}

// ✅ GOOD: Service-scoped with SupervisorJob
class RecordingService : Service() {
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    override fun onDestroy() {
        serviceScope.cancel()
        super.onDestroy()
    }
}

// ❌ BAD: GlobalScope (never cleaned up)
GlobalScope.launch { /* don't do this */ }
```

### Structured Concurrency for Recording

```kotlin
// Recording + Upload running in parallel
suspend fun recordAndUpload() = coroutineScope {
    val recordingJob = launch { recordToFile() }
    val uploadJob = launch { uploadChunks() }

    // Both complete or both cancel
}
```

### Flow for Reactive Streams

```kotlin
// Upload progress as Flow
fun observeUploadProgress(): Flow<UploadProgress> = flow {
    uploadQueue.forEach { chunk ->
        emit(UploadProgress.Uploading(chunk.index))
        uploadChunk(chunk)
        emit(UploadProgress.Completed(chunk.index))
    }
}.flowOn(Dispatchers.IO)

// Collecting in UI
viewModel.uploadProgress
    .onEach { progress -> updateUI(progress) }
    .launchIn(viewModelScope)
```

## State Management

### Sealed Classes for States

```kotlin
sealed class RecordingState {
    object Idle : RecordingState()

    data class Recording(
        val startTime: Long,
        val recordedDuration: Duration,
        val syncedDuration: Duration
    ) : RecordingState()

    data class Stopping(val reason: StopReason) : RecordingState()

    data class Error(
        val message: String,
        val recoverable: Boolean
    ) : RecordingState()
}

enum class StopReason { USER_STOPPED, STORAGE_FULL, ERROR }
```

### StateFlow for UI State

```kotlin
class RecordingViewModel : ViewModel() {
    private val _state = MutableStateFlow<RecordingState>(RecordingState.Idle)
    val state: StateFlow<RecordingState> = _state.asStateFlow()

    fun startRecording() {
        _state.value = RecordingState.Recording(
            startTime = System.currentTimeMillis(),
            recordedDuration = Duration.ZERO,
            syncedDuration = Duration.ZERO
        )
    }
}
```

## Camera/Recording Patterns

### CameraX Setup

```kotlin
class CameraManager(private val context: Context) {
    private var camera: Camera? = null
    private var videoCapture: VideoCapture<Recorder>? = null

    suspend fun startCamera(lifecycleOwner: LifecycleOwner, previewView: PreviewView) {
        val cameraProvider = ProcessCameraProvider.getInstance(context).await()

        val preview = Preview.Builder().build().also {
            it.setSurfaceProvider(previewView.surfaceProvider)
        }

        val recorder = Recorder.Builder()
            .setQualitySelector(QualitySelector.from(Quality.FHD))
            .build()
        videoCapture = VideoCapture.withOutput(recorder)

        cameraProvider.unbindAll()
        camera = cameraProvider.bindToLifecycle(
            lifecycleOwner,
            CameraSelector.DEFAULT_BACK_CAMERA,
            preview,
            videoCapture
        )
    }
}
```

### Foreground Service for Recording

```kotlin
class RecordingService : Service() {
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val notification = createNotification()
        startForeground(NOTIFICATION_ID, notification)

        startRecording()
        return START_STICKY
    }

    private fun createNotification(): Notification {
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("Recording")
            .setContentText("Witness is recording and uploading")
            .setSmallIcon(R.drawable.ic_record)
            .setOngoing(true)
            .build()
    }
}
```

## Encryption Patterns

### Android Keystore Usage

```kotlin
class KeyManager(private val context: Context) {
    private val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

    fun generateDeviceKeyPair(): KeyPair {
        val spec = KeyGenParameterSpec.Builder(
            DEVICE_KEY_ALIAS,
            KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_VERIFY
        )
            .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
            .setDigests(KeyProperties.DIGEST_SHA256)
            .setUserAuthenticationRequired(false) // For background operation
            .build()

        return KeyPairGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_EC,
            "AndroidKeyStore"
        ).apply {
            initialize(spec)
        }.generateKeyPair()
    }

    fun sign(data: ByteArray): ByteArray {
        val privateKey = keyStore.getKey(DEVICE_KEY_ALIAS, null) as PrivateKey
        return Signature.getInstance("SHA256withECDSA").run {
            initSign(privateKey)
            update(data)
            sign()
        }
    }
}
```

### AES-GCM Encryption

```kotlin
class ChunkEncryptor {
    fun encrypt(plaintext: ByteArray, key: SecretKey): EncryptedChunk {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key)

        val nonce = cipher.iv // Auto-generated 12-byte nonce
        val ciphertext = cipher.doFinal(plaintext)

        return EncryptedChunk(
            nonce = nonce,
            ciphertext = ciphertext
        )
    }

    fun decrypt(chunk: EncryptedChunk, key: SecretKey): ByteArray {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        val spec = GCMParameterSpec(128, chunk.nonce)
        cipher.init(Cipher.DECRYPT_MODE, key, spec)

        return cipher.doFinal(chunk.ciphertext)
    }
}
```

## Network Patterns

### Retrofit/OkHttp Setup

```kotlin
object ApiClient {
    private val okHttpClient = OkHttpClient.Builder()
        .addInterceptor(AuthInterceptor())
        .connectTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(60, TimeUnit.SECONDS) // Longer for uploads
        .build()

    val api: WitnessApi = Retrofit.Builder()
        .baseUrl(BuildConfig.API_BASE_URL)
        .client(okHttpClient)
        .addConverterFactory(MoshiConverterFactory.create())
        .build()
        .create(WitnessApi::class.java)
}

class AuthInterceptor : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val token = SessionManager.getToken() ?: return chain.proceed(chain.request())

        val request = chain.request().newBuilder()
            .addHeader("Authorization", "Bearer $token")
            .build()
        return chain.proceed(request)
    }
}
```

### Chunk Upload with Progress

```kotlin
suspend fun uploadChunk(
    videoId: String,
    chunkIndex: Int,
    data: ByteArray,
    onProgress: (Float) -> Unit
): Result<Unit> = withContext(Dispatchers.IO) {
    try {
        val requestBody = object : RequestBody() {
            override fun contentType() = "application/octet-stream".toMediaType()
            override fun contentLength() = data.size.toLong()
            override fun writeTo(sink: BufferedSink) {
                var uploaded = 0
                val buffer = ByteArray(8192)
                ByteArrayInputStream(data).use { input ->
                    var read: Int
                    while (input.read(buffer).also { read = it } != -1) {
                        sink.write(buffer, 0, read)
                        uploaded += read
                        onProgress(uploaded.toFloat() / data.size)
                    }
                }
            }
        }

        api.uploadChunk(videoId, chunkIndex, requestBody)
        Result.success(Unit)
    } catch (e: Exception) {
        Result.failure(e)
    }
}
```

## WorkManager for Background Upload

```kotlin
class ChunkUploadWorker(
    context: Context,
    params: WorkerParameters
) : CoroutineWorker(context, params) {

    override suspend fun doWork(): Result {
        val videoId = inputData.getString("video_id") ?: return Result.failure()
        val chunkIndex = inputData.getInt("chunk_index", -1)
        if (chunkIndex < 0) return Result.failure()

        return try {
            val chunk = chunkRepository.getChunk(videoId, chunkIndex)
            uploadService.uploadChunk(videoId, chunkIndex, chunk.data)
            chunkRepository.markUploaded(videoId, chunkIndex)
            Result.success()
        } catch (e: IOException) {
            if (runAttemptCount < 3) Result.retry() else Result.failure()
        }
    }
}

// Enqueue upload
fun enqueueChunkUpload(videoId: String, chunkIndex: Int) {
    val request = OneTimeWorkRequestBuilder<ChunkUploadWorker>()
        .setInputData(workDataOf(
            "video_id" to videoId,
            "chunk_index" to chunkIndex
        ))
        .setConstraints(Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build())
        .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
        .build()

    WorkManager.getInstance(context).enqueue(request)
}
```

## Common Pitfalls

| Pitfall | Problem | Solution |
|---------|---------|----------|
| GlobalScope | Memory leaks, no cancellation | Use viewModelScope, lifecycleScope |
| Blocking main thread | ANR | Use withContext(Dispatchers.IO) |
| Missing null checks | NPE crashes | Use Kotlin nullability properly |
| Hardcoded strings | No i18n, hard to test | Use string resources |
| Missing permissions | Runtime crashes | Check before using camera/storage |
| No error handling | Silent failures | Use Result<T> or sealed classes |
| Ignoring lifecycle | Crashes, leaks | Make lifecycle-aware |
