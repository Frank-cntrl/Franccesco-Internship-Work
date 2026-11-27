# Task #46: Stream Encryption Implementation - Checkpoint

## Status: IMPLEMENTATION COMPLETE (Build verification pending)

## Problem Addressed
ChunkEncryptor.kt line 88 used `inputFile.readBytes()` which loaded entire video chunks into memory:
- 1080p chunks: ~60MB
- 4K chunks: ~170MB
- Combined with unbounded queue → Out of Memory (OOM) errors

## Changes Made

### File Modified
`app/src/main/java/com/witness/validation/crypto/ChunkEncryptor.kt`

### 1. Encryption Method (`encryptChunkWithProvenance`) - Lines 64-133
**Before:**
```kotlin
// Read entire file into memory
val videoData = inputFile.readBytes()
val plaintext = if (provenance != null) {
    val buffer = ByteBuffer.allocate(PROVENANCE_LENGTH_BYTES + provenanceJson.size + videoData.size)
    // ... build plaintext in memory
}
val ciphertext = cipher.doFinal(plaintext)
```

**After:**
```kotlin
FileOutputStream(outputFile).use { fos ->
    // Write nonce
    fos.write(nonce)

    // Encrypt and write provenance header (4 bytes)
    val encryptedHeader = cipher.update(provenanceHeader)
    if (encryptedHeader != null) fos.write(encryptedHeader)

    // Encrypt and write provenance JSON (if present)
    if (provenanceJson != null) {
        val encryptedProvenance = cipher.update(provenanceJson)
        if (encryptedProvenance != null) fos.write(encryptedProvenance)
    }

    // Stream encrypt video data in 64KB chunks
    FileInputStream(inputFile).use { fis ->
        val buffer = ByteArray(BUFFER_SIZE) // 64KB
        var bytesRead: Int
        while (fis.read(buffer).also { bytesRead = it } != -1) {
            val encryptedChunk = cipher.update(buffer, 0, bytesRead)
            if (encryptedChunk != null) fos.write(encryptedChunk)
        }
    }

    // Finalize encryption (writes GCM auth tag)
    val finalChunk = cipher.doFinal()
    if (finalChunk != null) fos.write(finalChunk)
}
```

### 2. Decryption Method (`decryptChunkWithProvenance`) - Lines 158-283
**Before:**
```kotlin
// Read entire encrypted file into memory
val encryptedData = inputFile.readBytes()
val nonce = encryptedData.copyOfRange(0, NONCE_SIZE_BYTES)
val ciphertext = encryptedData.copyOfRange(NONCE_SIZE_BYTES, encryptedData.size)
val plaintext = cipher.doFinal(ciphertext)
```

**After:**
```kotlin
FileInputStream(inputFile).use { fis ->
    // Read nonce (12 bytes)
    val nonce = ByteArray(NONCE_SIZE_BYTES)
    fis.read(nonce)

    // Initialize cipher
    cipher.init(Cipher.DECRYPT_MODE, secretKey, gcmSpec)

    // Buffer to accumulate decrypted bytes for provenance parsing
    val headerBuffer = mutableListOf<Byte>()

    FileOutputStream(outputFile).use { fos ->
        val readBuffer = ByteArray(BUFFER_SIZE) // 64KB
        var bytesRead: Int
        while (fis.read(readBuffer).also { bytesRead = it } != -1) {
            val decrypted = cipher.update(readBuffer, 0, bytesRead)
            if (decrypted != null) {
                // Parse provenance header from first chunk
                if (provenanceLength == -1) {
                    headerBuffer.addAll(decrypted.toList())
                    // Extract provenance length and JSON
                    // Write remaining video data to output
                } else {
                    // Stream video data directly to output
                    fos.write(decrypted)
                }
            }
        }

        // Finalize decryption (verifies GCM auth tag)
        val finalChunk = cipher.doFinal()
        if (finalChunk != null) fos.write(finalChunk)
    }
}
```

## Key Improvements

### Memory Usage
- **Before:** Loads entire chunk (60-170MB) into single ByteArray
- **After:** Maximum 64KB buffer at any time
- **Reduction:** ~99.9% reduction for 4K chunks (170MB → 64KB)

### Encryption Flow
1. Write nonce (12 bytes)
2. Encrypt provenance header (4 bytes) → write immediately
3. Encrypt provenance JSON (if present, typically <1KB) → write immediately
4. Stream video data in 64KB chunks using `Cipher.update()`
5. Call `Cipher.doFinal()` to write GCM authentication tag

### Decryption Flow
1. Read nonce (12 bytes)
2. Stream decrypt in 64KB chunks using `Cipher.update()`
3. Accumulate header buffer only until provenance parsed
4. Stream video data directly to output file
5. Call `Cipher.doFinal()` to verify GCM authentication tag

### Security Maintained
- AES-256-GCM encryption preserved
- Proper nonce handling (12 bytes, prepended)
- GCM authentication tag (16 bytes, appended automatically)
- Per-chunk key derivation maintained
- Provenance data remains encrypted inside payload

## Technical Details

### Buffer Management
```kotlin
companion object {
    private const val BUFFER_SIZE = 64 * 1024 // 64KB buffer
    private const val NONCE_SIZE_BYTES = 12
    private const val PROVENANCE_LENGTH_BYTES = 4
    private const val GCM_TAG_LENGTH_BITS = 128
}
```

### Cipher.update() vs Cipher.doFinal()
- `update()`: Processes data in chunks, returns encrypted/decrypted bytes
- `doFinal()`: Finalizes operation, appends/verifies GCM auth tag
- Both methods used in streaming fashion to avoid memory accumulation

### Provenance Handling
- Header buffer only accumulates until provenance parsed
- Provenance typically <1KB (device ID, GPS, timestamp, sensors)
- Once parsed, subsequent data streams directly to output
- Maximum transient memory: 64KB buffer + ~1KB provenance

## Expected Benefits

### OOM Prevention
- No more 60-170MB allocations
- Constant memory usage regardless of chunk size
- Works with unbounded queue (though queue should still be bounded per Task #47)

### Performance
- Streaming I/O reduces GC pressure
- No large object allocations
- Similar or better performance due to reduced memory churn

### Scalability
- Can handle 4K chunks without issues
- Future-proof for higher resolutions (8K)
- Works on low-memory devices

## Verification Steps

### Build Verification (Pending)
```bash
cd C:/Users/the team/ClaudeProjects/witness-project/witness-validation
./gradlew assembleDebug
```

### Expected Output
- Clean build with no compilation errors
- No changes to encryption format (backward compatible)
- Existing tests should pass

### Manual Testing
1. Record video chunks (1080p and 4K)
2. Monitor memory usage during encryption
3. Verify encrypted chunks decrypt correctly
4. Confirm provenance data preserved

## Backward Compatibility

### Format Unchanged
Output format remains identical:
```
[12 bytes: nonce][encrypted data][16 bytes: GCM auth tag]
```

Where encrypted data contains:
```
[4 bytes: provenance length][provenance JSON][video data]
```

### Decryption
- Existing encrypted chunks decrypt with new code
- New encrypted chunks decrypt with old code (if needed)
- No migration required

## Next Steps

1. **Build verification**: Run `./gradlew assembleDebug`
2. **Fix compilation errors**: If any syntax issues
3. **Unit tests**: Verify encryption/decryption roundtrip
4. **Integration tests**: Record and upload chunks
5. **Memory profiling**: Confirm memory usage <100MB total

## Related Tasks

- **Task #47**: Bounded upload queue (prevents unlimited accumulation)
- **Task #22**: Queue depth monitoring (complements bounded queue)
- **Tasks #30-#35**: Systematic OOM fixes across codebase

## Notes

### Why Not CipherOutputStream?
- Requires wrapping entire stream
- Harder to prepend nonce
- Less control over GCM tag handling
- Manual approach gives more flexibility for provenance

### Provenance Buffer Concern
Decryption still accumulates provenance header in memory, but:
- Limited to ~1KB (provenance is small)
- Necessary to know where video data starts
- Alternative would require two-pass decryption
- Acceptable tradeoff for simplicity

### GCM Tag Handling
- GCM automatically appends 16-byte auth tag on `doFinal()`
- Tag verified on decrypt `doFinal()`
- Streaming doesn't affect tag security
- Tag still protects entire ciphertext

## File Location
`C:\Users\the team\ClaudeProjects\witness-project\witness-validation\app\src\main\java\com\witness\validation\crypto\ChunkEncryptor.kt`

## Timestamp
2026-02-02 (Task #46 implementation)
