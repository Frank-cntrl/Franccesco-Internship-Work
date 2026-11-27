# Stack Patterns: Video & Encryption

Patterns for real-time video encryption and upload in Witness.

## Encryption Architecture

### Key Hierarchy

```
User Password (entered at login)
     │
     ▼ Argon2id (memory-hard KDF)
Master Key (derived, never stored)
     │
     ├──▶ Private Key Encryption Key
     │         │
     │         ▼
     │    Encrypted Private Key (stored on server)
     │
     └──▶ Video Key (random per-recording)
               │
               ├──▶ Chunk Keys (HKDF from video key + index)
               │         │
               │         ▼
               │    Encrypted Chunks (AES-256-GCM)
               │
               └──▶ Wrapped Video Keys (for each contact)
                         │
                         ▼
                    Stored on server (per share)
```

### Algorithm Specifications

| Purpose | Algorithm | Parameters |
|---------|-----------|------------|
| Password → Master Key | Argon2id | m=64MB, t=3, p=1 |
| Master Key → Chunk Key | HKDF-SHA256 | salt=chunk_index |
| Chunk Encryption | AES-256-GCM | 12-byte nonce, 16-byte tag |
| Key Exchange | X25519 | 32-byte keys |
| Key Wrapping | XChaCha20-Poly1305 | Via libsodium sealed box |
| Signing | Ed25519 | For device attestation |

## Chunk Format

```
┌────────────────────────────────────────────────────────┐
│  Nonce (12 bytes)  │  Ciphertext (variable)  │  Tag    │
│                    │  (encrypted video data) │ (16 B)  │
└────────────────────────────────────────────────────────┘

Total overhead: 28 bytes per chunk (negligible for video)
```

### Encoding/Decoding

```kotlin
// Encoding (before upload)
fun encodeChunk(nonce: ByteArray, ciphertext: ByteArray): ByteArray {
    require(nonce.size == 12) { "Nonce must be 12 bytes" }
    return nonce + ciphertext // ciphertext includes GCM tag
}

// Decoding (after download)
fun decodeChunk(data: ByteArray): Pair<ByteArray, ByteArray> {
    require(data.size > 12) { "Data too short" }
    val nonce = data.copyOfRange(0, 12)
    val ciphertext = data.copyOfRange(12, data.size)
    return nonce to ciphertext
}
```

## Key Derivation

### Password to Master Key (Argon2id)

```kotlin
// Using a library like com.password4j or similar
fun deriveMasterKey(password: String, salt: ByteArray): ByteArray {
    val argon2 = Argon2Factory.create(Argon2Factory.Argon2Types.ARGON2id)
    return argon2.hash(
        iterations = 3,
        memory = 65536, // 64 MB
        parallelism = 1,
        password = password.toCharArray(),
        salt = salt
    ).rawHash // 32 bytes
}
```

### Video Key to Chunk Key (HKDF)

```kotlin
// Using javax.crypto or a library
fun deriveChunkKey(videoKey: ByteArray, chunkIndex: Int): SecretKey {
    val hkdf = HKDF.fromHmacSha256()
    val info = "witness-chunk-$chunkIndex".toByteArray()
    val derived = hkdf.expand(videoKey, info, 32)
    return SecretKeySpec(derived, "AES")
}
```

## Encryption Implementation

### Per-Chunk Encryption

```kotlin
class ChunkEncryptor {
    private val secureRandom = SecureRandom()

    fun encrypt(plaintext: ByteArray, videoKey: ByteArray, chunkIndex: Int): ByteArray {
        // Derive chunk-specific key
        val chunkKey = deriveChunkKey(videoKey, chunkIndex)

        // Generate random nonce (CRITICAL: must be unique per encryption)
        val nonce = ByteArray(12)
        secureRandom.nextBytes(nonce)

        // Encrypt with AES-GCM
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        val spec = GCMParameterSpec(128, nonce) // 128-bit tag
        cipher.init(Cipher.ENCRYPT_MODE, chunkKey, spec)

        val ciphertext = cipher.doFinal(plaintext)

        // Return nonce || ciphertext (ciphertext includes tag)
        return nonce + ciphertext
    }

    fun decrypt(encrypted: ByteArray, videoKey: ByteArray, chunkIndex: Int): ByteArray {
        require(encrypted.size > 28) { "Encrypted data too short" }

        val nonce = encrypted.copyOfRange(0, 12)
        val ciphertext = encrypted.copyOfRange(12, encrypted.size)

        val chunkKey = deriveChunkKey(videoKey, chunkIndex)

        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        val spec = GCMParameterSpec(128, nonce)
        cipher.init(Cipher.DECRYPT_MODE, chunkKey, spec)

        return cipher.doFinal(ciphertext)
    }
}
```

### Video Key Generation

```kotlin
fun generateVideoKey(): ByteArray {
    val key = ByteArray(32)
    SecureRandom().nextBytes(key)
    return key
}
```

## Key Wrapping (for Contacts)

Using libsodium's sealed box (X25519 + XChaCha20-Poly1305):

```kotlin
// Using libsodium-jni or similar
fun wrapVideoKey(videoKey: ByteArray, contactPublicKey: ByteArray): ByteArray {
    return Sodium.cryptoBoxSeal(videoKey, contactPublicKey)
}

fun unwrapVideoKey(wrappedKey: ByteArray, myPrivateKey: ByteArray, myPublicKey: ByteArray): ByteArray {
    return Sodium.cryptoBoxSealOpen(wrappedKey, myPublicKey, myPrivateKey)
}
```

## Real-Time Recording Pipeline

### Architecture

```
Camera (30 fps frames)
     │
     ▼
MediaCodec Encoder (H.264/HEVC)
     │
     ├──────────────────────────────────┐
     │                                  │
     ▼                                  ▼
Local File Writer              Chunk Buffer (5-10 sec)
(continuous backup)                    │
     │                                  ▼
     │                          Encrypt Chunk
     │                                  │
     │                                  ▼
     │                          Upload Queue
     │                                  │
     ▼                                  ▼
Local .mp4 file               Cloud Storage (R2)
```

### Chunking Strategy

```kotlin
class ChunkManager(
    private val chunkDurationMs: Long = 5000, // 5 seconds
    private val onChunkReady: suspend (ByteArray, Int) -> Unit
) {
    private var buffer = ByteArrayOutputStream()
    private var chunkIndex = 0
    private var chunkStartTime = 0L

    suspend fun addFrame(frame: ByteArray, timestampMs: Long) {
        if (chunkStartTime == 0L) {
            chunkStartTime = timestampMs
        }

        buffer.write(frame)

        // Check if chunk duration reached
        if (timestampMs - chunkStartTime >= chunkDurationMs) {
            flushChunk()
        }
    }

    private suspend fun flushChunk() {
        val chunkData = buffer.toByteArray()
        if (chunkData.isNotEmpty()) {
            onChunkReady(chunkData, chunkIndex)
            chunkIndex++
            buffer = ByteArrayOutputStream()
            chunkStartTime = 0L
        }
    }

    suspend fun finalize() {
        flushChunk() // Flush remaining data
    }
}
```

### First Chunk Priority

```kotlin
class AdaptiveChunkManager {
    private var isFirstChunk = true

    fun getChunkDuration(): Long {
        return if (isFirstChunk) {
            isFirstChunk = false
            2000L // 2 seconds for first chunk (get to cloud fast)
        } else {
            5000L // 5 seconds for subsequent chunks
        }
    }
}
```

## Upload Queue

### Queue with Persistence

```kotlin
class UploadQueue(private val db: AppDatabase) {

    suspend fun enqueue(videoId: String, chunkIndex: Int, encryptedData: ByteArray) {
        // Persist to local database
        db.chunkDao().insert(PendingChunk(
            videoId = videoId,
            chunkIndex = chunkIndex,
            data = encryptedData,
            status = ChunkStatus.PENDING,
            createdAt = System.currentTimeMillis()
        ))
    }

    suspend fun processQueue() {
        val pending = db.chunkDao().getPending()
        for (chunk in pending) {
            try {
                uploadChunk(chunk)
                db.chunkDao().updateStatus(chunk.id, ChunkStatus.UPLOADED)
            } catch (e: IOException) {
                db.chunkDao().updateStatus(chunk.id, ChunkStatus.FAILED)
                // Will retry on next processQueue call
            }
        }
    }

    suspend fun getProgress(videoId: String): UploadProgress {
        val total = db.chunkDao().countByVideo(videoId)
        val uploaded = db.chunkDao().countUploadedByVideo(videoId)
        return UploadProgress(uploaded, total)
    }
}
```

### Retry with Exponential Backoff

```kotlin
suspend fun uploadWithRetry(
    chunk: PendingChunk,
    maxRetries: Int = 3
): Result<Unit> {
    var lastException: Exception? = null
    var delay = 1000L // Start with 1 second

    repeat(maxRetries) { attempt ->
        try {
            uploadChunk(chunk)
            return Result.success(Unit)
        } catch (e: IOException) {
            lastException = e
            if (attempt < maxRetries - 1) {
                delay(delay)
                delay *= 2 // Exponential backoff
            }
        }
    }

    return Result.failure(lastException ?: Exception("Upload failed"))
}
```

## Security Checklist

### CRITICAL Requirements

- [ ] **Unique nonce per encryption** — Reusing nonces with GCM is catastrophic
- [ ] **SecureRandom for all crypto** — Never use Random()
- [ ] **Keys in secure storage** — Android Keystore, not SharedPreferences
- [ ] **Zero keys after use** — Where possible, zero sensitive memory
- [ ] **No keys in logs** — Check all logging for key leaks
- [ ] **Verify before trust** — Always verify GCM tag

### Common Crypto Mistakes

| Mistake | Why It's Bad | Correct Approach |
|---------|--------------|------------------|
| Reusing nonces | Complete loss of confidentiality | Generate fresh random nonce |
| ECB mode | Patterns visible in ciphertext | Use GCM (authenticated) |
| No authentication | Malleable ciphertext | GCM provides auth |
| Weak random | Predictable keys | SecureRandom only |
| Storing plaintext keys | Exposed on device access | Use Keystore |
| Ignoring tag verification | Allows tampering | GCM auto-verifies |
| Using MD5/SHA1 for keys | Too fast, collision issues | Argon2id for passwords |

## Video Format Reference

| Setting | Recommended | Notes |
|---------|-------------|-------|
| Codec | H.264 (AVC) | Wide compatibility |
| Profile | High | Good quality/size ratio |
| Resolution | 1080p (1920x1080) | Balance of quality and size |
| Frame Rate | 30 fps | Standard for evidence |
| Bitrate | 8-10 Mbps | ~60 MB/minute |
| Container | MP4 (local) | Encrypted chunks for upload |
| Audio | AAC, 128 kbps | Included in chunks |
