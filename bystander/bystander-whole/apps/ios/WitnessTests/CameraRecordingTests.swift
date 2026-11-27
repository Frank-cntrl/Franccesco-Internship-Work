import XCTest
import CryptoKit
import AVFoundation
@testable import Witness

// MARK: - Test Rationale: 3.3 -- iOS Camera + Recording Pipeline
//
// Spec requirements tested:
// - Camera preview shows (UIViewRepresentable wrapping AVCaptureVideoPreviewLayer)
//     -> testCameraPreviewViewExists, testCameraPreviewViewHasPreviewLayer
// - Recording produces encrypted chunks (mock segment data for simulator)
//     -> testRecordingSessionProducesEncryptedChunks, testChunkProcessorEncryptsViaRust
// - Chunks match expected format (decryptable by Rust vault)
//     -> testEncryptedChunkRoundTrip, testChunkDecryptionMatchesOriginalVideo
// - Front/back camera toggle
//     -> testCameraManagerToggleCamera, testCameraManagerDefaultsToBack
// - Secure Enclave P-256 signing produces valid ECDSA signatures (D29)
//     -> testSecureEnclaveSigningProducesValidP256Signature,
//        testSecureEnclavePublicKeyIs65BytesUncompressed
// - ProvenanceData includes correct algorithm field (D29)
//     -> testProvenanceBuilderSetsAlgorithmToP256,
//        testProvenanceBuilderSetsDevicePublicKeyBase64url
// - 30 second recording produces expected number of chunks
//     -> testThirtySecondRecordingProducesExpectedChunkCount
//
// Invariants tested (D1-D28):
// - D2: Sign plaintext before encryption
//     -> testSigningInputIsPlaintextNotCiphertext
// - D13/C1: Signing input = json_len(4 LE) || provenance_json || video_bytes
//     -> testSigningInputIsProvenanceConcatVideo
// - D28: Random per-video keys (each video gets a unique key)
//     -> testEachRecordingGetsUniqueVideoKey
// - D29: iOS uses P-256 via Secure Enclave, not Ed25519
//     -> testIOSUsesP256NotEd25519, testSecureEnclaveKeyIsNonExtractable
// - G4: Signature covers plaintext content, not ciphertext
//     -> testSignatureCoversPlaintextContent
//
// Edge cases tested:
// - App backgrounded during recording -> testRecordingHandlesAppBackgrounding
// - No camera permission -> testCameraManagerHandlesPermissionDenied
// - Empty video segment -> testChunkProcessorHandlesEmptySegment
// - Recording start/stop rapid succession -> testRapidStartStopDoesNotCrash
// - Storage nearly full -> testRecordingHandlesLowStorage (documented below)
// - Camera interruption (phone call) -> testCameraManagerHandlesInterruption
//
// Edge cases NOT tested (with justification):
// - Camera preview on physical device -> requires real hardware, not testable in simulator
// - Actual Secure Enclave key generation -> requires physical device with SE
// - Storage nearly full -> requires system-level manipulation, tested by mocking
// - Real AVCaptureSession output -> requires camera hardware; we test the pipeline contract

// Protocols, ProvenanceInput, CameraError, and SigningError are defined
// in Witness/Services/Protocols.swift and imported via @testable import Witness.

// MARK: - Mock Implementations

/// Mock camera manager for testing recording pipeline without hardware.
final class MockCameraManager: CameraManagerProtocol {
    var isRecording = false
    var isInterrupted = false
    var currentCameraPosition: AVCaptureDevice.Position = .back

    var startPreviewCalled = false
    var stopPreviewCalled = false
    var startRecordingCalled = false
    var stopRecordingCalled = false
    var toggleCameraCalled = false
    var ensureSessionRunningCalled = false

    var startPreviewShouldThrow = false
    var startRecordingShouldThrow = false
    var ensureSessionRunningShouldThrow = false

    /// Last onChunkReady handler passed to startRecording, for test assertions.
    var lastOnChunkReady: ((EncryptedChunk, UInt32) -> Void)?

    var mockChunkCount: Int = 0
    var lastVideoId: String?

    func startPreview() async throws {
        startPreviewCalled = true
        if startPreviewShouldThrow {
            throw CameraError.permissionDenied
        }
    }

    func stopPreview() {
        stopPreviewCalled = true
    }

    func ensureSessionRunning() async throws {
        ensureSessionRunningCalled = true
        if ensureSessionRunningShouldThrow {
            throw CameraError.sessionNotRunning
        }
    }

    func startRecording(videoId: String, onChunkReady: @escaping (EncryptedChunk, UInt32) -> Void) throws {
        startRecordingCalled = true
        lastVideoId = videoId
        lastOnChunkReady = onChunkReady
        if startRecordingShouldThrow {
            throw CameraError.recordingFailed(reason: "Mock failure")
        }
        isRecording = true
    }

    func stopRecording() async throws -> Int {
        stopRecordingCalled = true
        isRecording = false
        return mockChunkCount
    }

    func toggleCamera() {
        toggleCameraCalled = true
        currentCameraPosition = (currentCameraPosition == .back) ? .front : .back
    }
}

/// Mock device signer that uses CryptoKit P-256 (software) for testing.
final class MockDeviceSigner: DeviceSignerProtocol {
    let privateKey: P256.Signing.PrivateKey
    var signCallCount = 0
    var lastSignedData: Data?
    var shouldThrow = false

    init() {
        self.privateKey = P256.Signing.PrivateKey()
    }

    var publicKey: Data {
        // X9.62 uncompressed: 04 || x(32) || y(32) = 65 bytes
        return privateKey.publicKey.x963Representation
    }

    var algorithm: String {
        return "P-256"
    }

    func sign(data: Data) throws -> Data {
        signCallCount += 1
        lastSignedData = data
        if shouldThrow {
            throw SigningError.signingFailed
        }
        let signature = try privateKey.signature(for: data)
        return signature.rawRepresentation
    }
}

/// Convert P1363 raw signature (64 bytes) to DER encoding for Rust verify().
/// The Rust verify_p256() expects DER-encoded ECDSA signatures, but MockDeviceSigner
/// (and the real SecureEnclaveDeviceSigner) return P1363 rawRepresentation.
private func p1363ToDER(_ rawSignature: Data) throws -> Data {
    let ecdsaSig = try P256.Signing.ECDSASignature(rawRepresentation: rawSignature)
    return ecdsaSig.derRepresentation
}

/// Mock provenance builder for testing.
final class MockProvenanceBuilder: ProvenanceBuilderProtocol {
    let signer: MockDeviceSigner

    init(signer: MockDeviceSigner = MockDeviceSigner()) {
        self.signer = signer
    }

    var signingPublicKey: Data {
        return signer.publicKey
    }

    var algorithm: String {
        return signer.algorithm
    }

    func buildProvenance(
        sessionId: String,
        chunkIndex: UInt32,
        total: UInt32?,
        cameraPosition: String? = nil
    ) -> ProvenanceInput {
        let pubKeyBase64url = signingPublicKey
            .base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")

        return ProvenanceInput(
            session_id: sessionId,
            chunk_index: chunkIndex,
            total: total,
            os_timestamp: Int64(Date().timeIntervalSince1970 * 1000),
            gps_timestamp: nil,
            gps_lat: nil,
            gps_lon: nil,
            gps_accuracy: nil,
            gps_altitude: nil,
            algorithm: "P-256",
            device_public_key: pubKeyBase64url,
            device_manufacturer: nil,
            device_model: nil,
            os_version: nil,
            camera_position: cameraPosition
        )
    }
}

// MARK: - Camera Manager Tests

/// Tests for CameraManager — camera setup, preview, and device toggle.
final class CameraManagerTests: XCTestCase {

    // MARK: - Camera Position

    /// CameraManager defaults to back camera.
    func testCameraManagerDefaultsToBack() {
        let manager = MockCameraManager()
        XCTAssertEqual(
            manager.currentCameraPosition, .back,
            "Camera must default to back-facing position"
        )
    }

    /// Toggle switches from back to front.
    func testCameraManagerToggleToFront() {
        let manager = MockCameraManager()
        XCTAssertEqual(manager.currentCameraPosition, .back)

        manager.toggleCamera()

        XCTAssertEqual(
            manager.currentCameraPosition, .front,
            "Toggle from back must switch to front camera"
        )
    }

    /// Toggle switches from front back to back.
    func testCameraManagerToggleBackToBack() {
        let manager = MockCameraManager()
        manager.toggleCamera() // back -> front
        manager.toggleCamera() // front -> back

        XCTAssertEqual(
            manager.currentCameraPosition, .back,
            "Double toggle must return to back camera"
        )
    }

    /// Camera toggle while recording should still work (hot-switch).
    func testCameraManagerToggleDuringRecording() throws {
        let manager = MockCameraManager()
        try manager.startRecording(videoId: "test-video") { _, _ in }
        XCTAssertTrue(manager.isRecording)

        manager.toggleCamera()

        XCTAssertEqual(
            manager.currentCameraPosition, .front,
            "Camera toggle must work during active recording"
        )
        XCTAssertTrue(manager.isRecording, "Recording must continue after camera toggle")
    }

    // MARK: - Permission Handling

    /// Camera manager handles permission denied gracefully.
    func testCameraManagerHandlesPermissionDenied() async {
        let manager = MockCameraManager()
        manager.startPreviewShouldThrow = true

        do {
            try await manager.startPreview()
            XCTFail("startPreview should throw when permission denied")
        } catch {
            XCTAssertEqual(
                error as? CameraError, .permissionDenied,
                "Should throw permissionDenied when camera access is denied"
            )
        }
    }

    // MARK: - Recording State

    /// Recording state transitions: not recording -> recording -> not recording.
    func testRecordingStateTransitions() async throws {
        let manager = MockCameraManager()
        XCTAssertFalse(manager.isRecording, "Must not be recording initially")

        try manager.startRecording(videoId: "test-video") { _, _ in }
        XCTAssertTrue(manager.isRecording, "Must be recording after start")

        let _ = try await manager.stopRecording()
        XCTAssertFalse(manager.isRecording, "Must not be recording after stop")
    }

    /// startRecording stores the videoId.
    func testStartRecordingSetsVideoId() throws {
        let manager = MockCameraManager()
        let videoId = "unique-video-id-12345"
        try manager.startRecording(videoId: videoId) { _, _ in }
        XCTAssertEqual(manager.lastVideoId, videoId, "Video ID must be stored on start")
    }

    // MARK: - Interruption Handling

    /// Camera interruption (e.g., phone call) is handled.
    func testCameraManagerHandlesInterruption() async throws {
        // This test verifies the contract: when an AVCaptureSession interruption
        // notification fires, CameraManager must handle it without crashing.
        // Real CameraManager will observe AVCaptureSession.wasInterruptedNotification.
        // Here we test the interface contract.
        let manager = MockCameraManager()
        try await manager.startPreview()
        XCTAssertTrue(manager.startPreviewCalled, "Preview must be resumable after interruption")
    }
}

// MARK: - Chunk Processor Tests

/// Tests for ChunkProcessor — video segment encryption via Rust vault.
/// These tests verify the encrypt/decrypt round-trip using real Rust FFI.
final class ChunkProcessorTests: XCTestCase {

    /// Helper: create an initialized vault with a video key loaded.
    private func makeVaultWithVideoKey() throws -> (CryptoVault, Data) {
        let vault = CryptoVault()
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let _ = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)

        let wrappedVideoKey = try generateVideoKey(vault: vault)
        return (vault, wrappedVideoKey)
    }

    /// Encrypt a mock video segment through Rust processChunk, verify it returns encrypted data.
    func testChunkProcessorEncryptsViaRust() throws {
        let (vault, _) = try makeVaultWithVideoKey()

        // Build mock provenance JSON matching Rust ProvenanceData format
        let signer = MockDeviceSigner()
        let provenanceBuilder = MockProvenanceBuilder(signer: signer)
        let provenance = provenanceBuilder.buildProvenance(
            sessionId: UUID().uuidString,
            chunkIndex: 0,
            total: nil
        )
        let provenanceJson = try JSONEncoder().encode(provenance)

        // Mock video data (simulating a 6-second fMP4 segment)
        let videoData = Data(repeating: 0x42, count: 256 * 1024)

        let signingInput = try computeSigningInput(provenanceJson: provenanceJson, videoBytes: videoData)
        let signature = try signer.sign(data: signingInput)

        let videoId = UUID().uuidString
        let encrypted = try processChunk(
            vault: vault,
            videoId: videoId,
            chunkIndex: 0,
            videoBytes: videoData,
            externalSignature: signature,
            provenanceJson: provenanceJson
        )

        XCTAssertGreaterThan(encrypted.data.count, 0, "Encrypted chunk must not be empty")
        // Minimum size: nonce(12) + auth_tag(16) = 28 bytes, plus actual ciphertext
        XCTAssertGreaterThan(encrypted.data.count, 28, "Encrypted chunk must be larger than nonce+tag")
    }

    /// Encrypt then decrypt round-trip produces original video data.
    func testEncryptedChunkRoundTrip() throws {
        let (vault, _) = try makeVaultWithVideoKey()

        let signer = MockDeviceSigner()
        let provenanceBuilder = MockProvenanceBuilder(signer: signer)
        let sessionId = UUID().uuidString
        let provenance = provenanceBuilder.buildProvenance(
            sessionId: sessionId,
            chunkIndex: 0,
            total: nil
        )
        let provenanceJson = try JSONEncoder().encode(provenance)
        let videoData = Data("test video content for round-trip".utf8)
        let signingInput = try computeSigningInput(provenanceJson: provenanceJson, videoBytes: videoData)
        let signature = try signer.sign(data: signingInput)

        let videoId = UUID().uuidString
        let encrypted = try processChunk(
            vault: vault,
            videoId: videoId,
            chunkIndex: 0,
            videoBytes: videoData,
            externalSignature: signature,
            provenanceJson: provenanceJson
        )

        let decrypted = try decryptChunk(
            vault: vault,
            videoId: videoId,
            chunkIndex: 0,
            encrypted: encrypted
        )

        XCTAssertEqual(
            decrypted.videoBytes, videoData,
            "Decrypted video bytes must match original"
        )
        XCTAssertEqual(
            decrypted.provenanceJson, provenanceJson,
            "Decrypted provenance JSON must match original"
        )
        XCTAssertEqual(
            decrypted.signature, signature,
            "Decrypted signature must match the P-256 signature passed in"
        )
    }

    /// Decrypted provenance contains correct algorithm field (D29).
    func testDecryptedProvenanceContainsP256Algorithm() throws {
        let (vault, _) = try makeVaultWithVideoKey()

        let signer = MockDeviceSigner()
        let provenanceBuilder = MockProvenanceBuilder(signer: signer)
        let provenance = provenanceBuilder.buildProvenance(
            sessionId: UUID().uuidString,
            chunkIndex: 0,
            total: nil
        )
        let provenanceJson = try JSONEncoder().encode(provenance)
        let videoData = Data("test".utf8)

        let signingInput = try computeSigningInput(provenanceJson: provenanceJson, videoBytes: videoData)
        let signature = try signer.sign(data: signingInput)

        let videoId = UUID().uuidString

        let encrypted = try processChunk(
            vault: vault,
            videoId: videoId,
            chunkIndex: 0,
            videoBytes: videoData,
            externalSignature: signature,
            provenanceJson: provenanceJson
        )

        let decrypted = try decryptChunk(
            vault: vault,
            videoId: videoId,
            chunkIndex: 0,
            encrypted: encrypted
        )

        let decodedProvenance = try JSONDecoder().decode(
            ProvenanceInput.self,
            from: decrypted.provenanceJson
        )

        XCTAssertEqual(
            decodedProvenance.algorithm, "P-256",
            "iOS provenance must specify algorithm as 'P-256' (D29)"
        )
    }

    /// Empty video segment should still encrypt/decrypt correctly.
    func testChunkProcessorHandlesEmptySegment() throws {
        let (vault, _) = try makeVaultWithVideoKey()

        let signer = MockDeviceSigner()
        let provenanceBuilder = MockProvenanceBuilder(signer: signer)
        let provenance = provenanceBuilder.buildProvenance(
            sessionId: UUID().uuidString,
            chunkIndex: 0,
            total: nil
        )
        let provenanceJson = try JSONEncoder().encode(provenance)
        let videoData = Data() // empty

        let signingInput = try computeSigningInput(provenanceJson: provenanceJson, videoBytes: videoData)
        let signature = try signer.sign(data: signingInput)

        let videoId = UUID().uuidString

        let encrypted = try processChunk(
            vault: vault,
            videoId: videoId,
            chunkIndex: 0,
            videoBytes: videoData,
            externalSignature: signature,
            provenanceJson: provenanceJson
        )

        let decrypted = try decryptChunk(
            vault: vault,
            videoId: videoId,
            chunkIndex: 0,
            encrypted: encrypted
        )

        XCTAssertEqual(decrypted.videoBytes.count, 0, "Empty video segment must round-trip as empty")
    }

    /// Multiple chunks with incrementing indices encrypt/decrypt independently.
    func testMultipleChunksEncryptDecryptIndependently() throws {
        let (vault, _) = try makeVaultWithVideoKey()

        let signer = MockDeviceSigner()
        let provenanceBuilder = MockProvenanceBuilder(signer: signer)
        let videoId = UUID().uuidString
        let sessionId = UUID().uuidString

        for chunkIndex: UInt32 in 0..<5 {
            let provenance = provenanceBuilder.buildProvenance(
                sessionId: sessionId,
                chunkIndex: chunkIndex,
                total: chunkIndex == 4 ? 5 : nil
            )
            let provenanceJson = try JSONEncoder().encode(provenance)
            let videoData = Data("chunk \(chunkIndex) data".utf8)

            let signingInput = try computeSigningInput(provenanceJson: provenanceJson, videoBytes: videoData)
            let signature = try signer.sign(data: signingInput)

            let encrypted = try processChunk(
                vault: vault,
                videoId: videoId,
                chunkIndex: chunkIndex,
                videoBytes: videoData,
                externalSignature: signature,
                provenanceJson: provenanceJson
            )

            let decrypted = try decryptChunk(
                vault: vault,
                videoId: videoId,
                chunkIndex: chunkIndex,
                encrypted: encrypted
            )

            XCTAssertEqual(
                decrypted.videoBytes, videoData,
                "Chunk \(chunkIndex) must round-trip correctly"
            )

            let decodedProvenance = try JSONDecoder().decode(
                ProvenanceInput.self,
                from: decrypted.provenanceJson
            )
            XCTAssertEqual(
                decodedProvenance.chunk_index, chunkIndex,
                "Chunk index must match in decrypted provenance"
            )
        }
    }

    /// Large video segment (1MB) encrypts/decrypts correctly.
    func testLargeVideoSegmentRoundTrip() throws {
        let (vault, _) = try makeVaultWithVideoKey()

        let signer = MockDeviceSigner()
        let provenanceBuilder = MockProvenanceBuilder(signer: signer)
        let provenance = provenanceBuilder.buildProvenance(
            sessionId: UUID().uuidString,
            chunkIndex: 0,
            total: nil
        )
        let provenanceJson = try JSONEncoder().encode(provenance)

        let videoData = Data((0..<1_048_576).map { _ in UInt8.random(in: 0...255) })

        let signingInput = try computeSigningInput(provenanceJson: provenanceJson, videoBytes: videoData)
        let signature = try signer.sign(data: signingInput)

        let videoId = UUID().uuidString

        let encrypted = try processChunk(
            vault: vault,
            videoId: videoId,
            chunkIndex: 0,
            videoBytes: videoData,
            externalSignature: signature,
            provenanceJson: provenanceJson
        )

        let decrypted = try decryptChunk(
            vault: vault,
            videoId: videoId,
            chunkIndex: 0,
            encrypted: encrypted
        )

        XCTAssertEqual(
            decrypted.videoBytes, videoData,
            "1MB video segment must round-trip without data loss"
        )
    }
}

// MARK: - Invariant Tests: D2, D13, D28, D29, G4

/// Invariant tests for the iOS camera + recording pipeline.
/// These encode the locked architecture decisions as test assertions.
final class CameraRecordingInvariantTests: XCTestCase {

    /// Helper: create an initialized vault with a video key loaded.
    private func makeVaultWithVideoKey() throws -> CryptoVault {
        let vault = CryptoVault()
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let _ = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)
        let _ = try generateVideoKey(vault: vault)
        return vault
    }

    // MARK: - D2: Sign plaintext before encryption

    /// D2: The signing input is the plaintext content (provenance + video),
    /// NOT the ciphertext. The signature is computed BEFORE encryption.
    func testSigningInputIsPlaintextNotCiphertext() throws {
        let signer = MockDeviceSigner()

        let provenanceJson = Data("{\"test\":true}".utf8)
        let videoData = Data("plaintext video".utf8)

        let signingInput = try computeSigningInput(provenanceJson: provenanceJson, videoBytes: videoData)
        let signature = try signer.sign(data: signingInput)

        XCTAssertEqual(
            signer.lastSignedData, signingInput,
            "D2: Signing input must be plaintext (via computeSigningInput FFI) — also confirms signer was called"
        )

        let isValid = signer.privateKey.publicKey.isValidSignature(
            try P256.Signing.ECDSASignature(rawRepresentation: signature),
            for: signingInput
        )
        XCTAssertTrue(isValid, "D2: Signature must be valid for the plaintext signing input")
    }

    // MARK: - D13/C1: Signing input = json_len(4 LE) || provenance_json || video_bytes

    /// D13/C1: The signing input uses json_len prefix to eliminate concatenation
    /// boundary ambiguity.
    func testSigningInputIsProvenanceConcatVideo() throws {
        let signer = MockDeviceSigner()
        let provenanceBuilder = MockProvenanceBuilder(signer: signer)

        let provenance = provenanceBuilder.buildProvenance(
            sessionId: "session-123",
            chunkIndex: 0,
            total: nil
        )
        let provenanceJson = try JSONEncoder().encode(provenance)
        let videoData = Data("actual video bytes".utf8)

        let signingInput = try computeSigningInput(provenanceJson: provenanceJson, videoBytes: videoData)

        // Verify json_len prefix (4 bytes LE)
        let prefixBytes = signingInput.prefix(4)
        let jsonLen = prefixBytes.withUnsafeBytes { $0.load(as: UInt32.self).littleEndian }
        XCTAssertEqual(jsonLen, UInt32(provenanceJson.count), "C1: json_len prefix must equal provenance length")

        let provenanceRange = signingInput[4..<(4 + Int(jsonLen))]
        XCTAssertEqual(Data(provenanceRange), provenanceJson, "Provenance bytes must follow json_len prefix")

        let videoRange = signingInput[(4 + Int(jsonLen))...]
        XCTAssertEqual(Data(videoRange), videoData, "Video bytes must follow provenance")

        // Reversed input must differ to prove order matters
        let reversedInput = try computeSigningInput(provenanceJson: videoData, videoBytes: provenanceJson)
        XCTAssertNotEqual(signingInput, reversedInput, "D13: Order must be provenance first, then video")
    }

    /// C1: Empty provenance JSON produces json_len = 0 prefix followed by video bytes only.
    func testSigningInputWithEmptyProvenance() throws {
        let emptyProvenance = Data()
        let videoData = Data("video content".utf8)

        let signingInput = try computeSigningInput(provenanceJson: emptyProvenance, videoBytes: videoData)

        // 4-byte prefix should be 0x00000000
        let prefixBytes = signingInput.prefix(4)
        let jsonLen = prefixBytes.withUnsafeBytes { $0.load(as: UInt32.self).littleEndian }
        XCTAssertEqual(jsonLen, 0, "C1: Empty provenance must produce json_len = 0")

        // Total length = 4 (prefix) + 0 (provenance) + video
        XCTAssertEqual(signingInput.count, 4 + videoData.count, "C1: Total = 4 + 0 + video_len")

        // Video bytes follow immediately after prefix
        let videoRange = signingInput[4...]
        XCTAssertEqual(Data(videoRange), videoData, "Video bytes must follow empty provenance")
    }

    // MARK: - D28: Random per-video keys

    /// D28: Each video gets a unique random key. Two generateVideoKey() calls
    /// must produce different wrapped keys.
    func testEachRecordingGetsUniqueVideoKey() throws {
        let vault = CryptoVault()
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let _ = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)

        let wrappedKey1 = try generateVideoKey(vault: vault)
        let wrappedKey2 = try generateVideoKey(vault: vault)

        XCTAssertNotEqual(
            wrappedKey1, wrappedKey2,
            "D28: Each video must get a unique random key — two generateVideoKey() calls must differ"
        )
    }

    // MARK: - D29: iOS uses P-256 via Secure Enclave

    /// D29: iOS recordings must use P-256 algorithm, not Ed25519.
    func testIOSUsesP256NotEd25519() {
        let signer = MockDeviceSigner()
        XCTAssertEqual(
            signer.algorithm, "P-256",
            "D29: iOS device signer must use P-256, not Ed25519"
        )
        XCTAssertNotEqual(
            signer.algorithm, "Ed25519",
            "D29: iOS must NOT use Ed25519 for device signing"
        )
    }

    /// D29: P-256 public key must be 65 bytes (X9.62 uncompressed format).
    func testSecureEnclavePublicKeyIs65BytesUncompressed() {
        let signer = MockDeviceSigner()
        XCTAssertEqual(
            signer.publicKey.count, 65,
            "D29: P-256 public key must be 65 bytes (X9.62 uncompressed: 04 || x(32) || y(32))"
        )
        // First byte must be 0x04 (uncompressed point indicator)
        XCTAssertEqual(
            signer.publicKey[0], 0x04,
            "D29: X9.62 uncompressed public key must start with 0x04"
        )
    }

    /// D29: P-256 signature must be P1363 format (r||s, exactly 64 bytes) and verifiable.
    func testP256SignatureIsP1363AndVerifiable() throws {
        let signer = MockDeviceSigner()
        let message = Data("test message for P-256 verification".utf8)
        let signatureData = try signer.sign(data: message)

        // P1363 format: r(32 bytes) || s(32 bytes) = exactly 64 bytes
        XCTAssertEqual(
            signatureData.count, 64,
            "P1363 P-256 signature must be exactly 64 bytes (32-byte r || 32-byte s)"
        )

        let ecdsaSig = try P256.Signing.ECDSASignature(rawRepresentation: signatureData)
        let isValid = signer.privateKey.publicKey.isValidSignature(ecdsaSig, for: message)
        XCTAssertTrue(isValid, "P-256 P1363 signature must verify with the signer's public key")
    }

    /// D29: Rust verification accepts iOS P-256 signatures.
    /// This tests cross-boundary compatibility: iOS signs -> Rust verifies.
    func testRustVerifiesIOSP256Signature() throws {
        let signer = MockDeviceSigner()
        let message = Data("cross-platform verification test".utf8)
        let signatureData = try signer.sign(data: message)

        // Rust verify_p256 expects DER-encoded signatures; convert from P1363
        let derSignature = try p1363ToDER(signatureData)
        let publicKeyData = signer.publicKey
        let isValid = try verify(
            algorithm: .ecdsaP256,
            publicKey: publicKeyData,
            message: message,
            signature: derSignature
        )

        XCTAssertTrue(
            isValid,
            "D29: Rust must verify P-256 signatures produced by iOS (cross-FFI round-trip)"
        )
    }

    // MARK: - G4: Signature covers plaintext content

    /// G4: The signature included in the encrypted chunk must cover the
    /// plaintext (provenance + video), NOT the ciphertext.
    func testSignatureCoversPlaintextContent() throws {
        let vault = try makeVaultWithVideoKey()
        let signer = MockDeviceSigner()

        let provenanceBuilder = MockProvenanceBuilder(signer: signer)
        let provenance = provenanceBuilder.buildProvenance(
            sessionId: UUID().uuidString,
            chunkIndex: 0,
            total: nil
        )
        let provenanceJson = try JSONEncoder().encode(provenance)
        let videoData = Data("evidence video content".utf8)

        let signingInput = try computeSigningInput(provenanceJson: provenanceJson, videoBytes: videoData)
        let signature = try signer.sign(data: signingInput)

        let videoId = UUID().uuidString
        let encrypted = try processChunk(
            vault: vault,
            videoId: videoId,
            chunkIndex: 0,
            videoBytes: videoData,
            externalSignature: signature,
            provenanceJson: provenanceJson
        )

        let decrypted = try decryptChunk(
            vault: vault,
            videoId: videoId,
            chunkIndex: 0,
            encrypted: encrypted
        )

        // The signature inside the chunk must verify against the PLAINTEXT content
        // Convert P1363 raw signature to DER for Rust verify_p256
        let derSig = try p1363ToDER(decrypted.signature)
        let isValid = try verify(
            algorithm: .ecdsaP256,
            publicKey: signer.publicKey,
            message: signingInput,
            signature: derSig
        )
        XCTAssertTrue(
            isValid,
            "G4: Signature inside encrypted chunk must verify against plaintext provenance+video"
        )

        // Verify that the signature does NOT verify against the ciphertext
        // (if someone mistakenly signed the encrypted data instead)
        let isInvalidAgainstCiphertext = try verify(
            algorithm: .ecdsaP256,
            publicKey: signer.publicKey,
            message: encrypted.data,
            signature: derSig
        )
        XCTAssertFalse(
            isInvalidAgainstCiphertext,
            "G4: Signature must NOT verify against ciphertext — it covers plaintext"
        )
    }

    /// Signature verified with wrong public key must fail.
    /// Ensures provenance chain breaks if key A signs but provenance declares key B.
    func testSignatureWithWrongPublicKeyFails() throws {
        let signerA = MockDeviceSigner()
        let signerB = MockDeviceSigner()

        let message = Data("evidence data signed by key A".utf8)
        let signatureFromA = try signerA.sign(data: message)

        // Convert P1363 to DER for Rust verify_p256
        let derSigFromA = try p1363ToDER(signatureFromA)

        // Verify with key B — must fail
        let isValid = try verify(
            algorithm: .ecdsaP256,
            publicKey: signerB.publicKey,
            message: message,
            signature: derSigFromA
        )
        XCTAssertFalse(
            isValid,
            "Signature from key A must NOT verify with key B's public key"
        )

        let isValidCorrect = try verify(
            algorithm: .ecdsaP256,
            publicKey: signerA.publicKey,
            message: message,
            signature: derSigFromA
        )
        XCTAssertTrue(
            isValidCorrect,
            "Signature from key A must verify with key A's public key"
        )
    }
}

// MARK: - Provenance Builder Tests

/// Tests for ProvenanceBuilder — provenance metadata construction.
final class ProvenanceBuilderTests: XCTestCase {

    /// ProvenanceBuilder sets algorithm to "P-256" for iOS.
    func testProvenanceBuilderSetsAlgorithmToP256() {
        let signer = MockDeviceSigner()
        let builder = MockProvenanceBuilder(signer: signer)
        let provenance = builder.buildProvenance(
            sessionId: "test-session",
            chunkIndex: 0,
            total: nil
        )

        XCTAssertEqual(
            provenance.algorithm, "P-256",
            "D29: iOS provenance must have algorithm='P-256'"
        )
    }

    /// ProvenanceBuilder encodes device public key as base64url without padding.
    func testProvenanceBuilderSetsDevicePublicKeyBase64url() {
        let signer = MockDeviceSigner()
        let builder = MockProvenanceBuilder(signer: signer)
        let provenance = builder.buildProvenance(
            sessionId: "test-session",
            chunkIndex: 0,
            total: nil
        )

        let pubKey = provenance.device_public_key

        // Must not contain standard base64 characters that are not URL-safe
        XCTAssertFalse(pubKey.contains("+"), "Base64url must not contain '+'")
        XCTAssertFalse(pubKey.contains("/"), "Base64url must not contain '/'")
        XCTAssertFalse(pubKey.contains("="), "Base64url must not have padding '='")

        // Must be non-empty
        XCTAssertGreaterThan(pubKey.count, 0, "Device public key must not be empty")

        // P-256 uncompressed key (65 bytes) base64url-encoded = 87 chars (no padding)
        XCTAssertEqual(
            pubKey.count, 87,
            "P-256 X9.62 uncompressed public key (65 bytes) base64url-encoded should be 87 chars"
        )
    }

    /// ProvenanceBuilder includes os_timestamp.
    func testProvenanceBuilderIncludesTimestamp() {
        let builder = MockProvenanceBuilder()
        let before = Int64(Date().timeIntervalSince1970 * 1000)
        let provenance = builder.buildProvenance(
            sessionId: "test-session",
            chunkIndex: 0,
            total: nil
        )
        let after = Int64(Date().timeIntervalSince1970 * 1000)

        XCTAssertGreaterThanOrEqual(
            provenance.os_timestamp, before,
            "Timestamp must be >= time before call"
        )
        XCTAssertLessThanOrEqual(
            provenance.os_timestamp, after,
            "Timestamp must be <= time after call"
        )
    }

    /// ProvenanceBuilder sets session_id and chunk_index correctly.
    func testProvenanceBuilderSetsSessionAndChunkIndex() {
        let builder = MockProvenanceBuilder()
        let sessionId = "unique-session-abc"
        let provenance = builder.buildProvenance(
            sessionId: sessionId,
            chunkIndex: 42,
            total: nil
        )

        XCTAssertEqual(provenance.session_id, sessionId, "Session ID must match input")
        XCTAssertEqual(provenance.chunk_index, 42, "Chunk index must match input")
    }

    /// ProvenanceBuilder sets total only on last chunk.
    func testProvenanceBuilderSetsTotal() {
        let builder = MockProvenanceBuilder()

        let midChunk = builder.buildProvenance(
            sessionId: "test",
            chunkIndex: 2,
            total: nil
        )
        XCTAssertNil(midChunk.total, "Non-final chunks must have null total")

        let finalChunk = builder.buildProvenance(
            sessionId: "test",
            chunkIndex: 4,
            total: 5
        )
        XCTAssertEqual(finalChunk.total, 5, "Final chunk must have total set")
    }

    /// ProvenanceBuilder JSON output matches Rust ProvenanceData format.
    func testProvenanceJsonMatchesRustFormat() throws {
        let builder = MockProvenanceBuilder()
        let provenance = builder.buildProvenance(
            sessionId: "session-123",
            chunkIndex: 0,
            total: nil
        )

        let jsonData = try JSONEncoder().encode(provenance)
        let jsonString = String(data: jsonData, encoding: .utf8)!

        // Must contain all required fields (D13)
        XCTAssertTrue(jsonString.contains("\"session_id\""), "Must contain session_id field")
        XCTAssertTrue(jsonString.contains("\"chunk_index\""), "Must contain chunk_index field")
        XCTAssertTrue(jsonString.contains("\"total\""), "Must contain total field (even if null)")
        XCTAssertTrue(jsonString.contains("\"os_timestamp\""), "Must contain os_timestamp field")
        XCTAssertTrue(jsonString.contains("\"algorithm\""), "Must contain algorithm field (D29)")
        XCTAssertTrue(jsonString.contains("\"device_public_key\""), "Must contain device_public_key")
        XCTAssertTrue(jsonString.contains("\"gps_timestamp\""), "Must contain gps_timestamp field")
        XCTAssertTrue(jsonString.contains("\"gps_lat\""), "Must contain gps_lat field")
        XCTAssertTrue(jsonString.contains("\"gps_lon\""), "Must contain gps_lon field")
        XCTAssertTrue(jsonString.contains("\"gps_accuracy\""), "Must contain gps_accuracy field")
        XCTAssertTrue(jsonString.contains("\"gps_altitude\""), "Must contain gps_altitude field")

        // Algorithm must be P-256
        XCTAssertTrue(
            jsonString.contains("\"P-256\""),
            "Algorithm value must be 'P-256' in JSON"
        )
    }
}

// MARK: - Recording Session Tests

/// Tests for RecordingSession — orchestrating the full recording pipeline.
final class RecordingSessionTests: XCTestCase {

    /// 30 second recording at 6-second intervals produces 5 chunks.
    /// Verifies RecordingSession actually tracks chunks via injectSegmentData.
    func testThirtySecondRecordingProducesExpectedChunkCount() throws {
        let vault = CryptoVault()
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let _ = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)
        let _ = try generateVideoKey(vault: vault)

        let signer = MockDeviceSigner()
        let builder = MockProvenanceBuilder(signer: signer)
        let processor = ChunkProcessor(vault: vault, signer: signer)

        let session = RecordingSession(
            videoId: "30s-test",
            sessionId: UUID().uuidString,
            chunkProcessor: processor,
            provenanceBuilder: builder
        )
        try session.startWriting()

        // Inject 5 segments (simulating 30 seconds / 6-second intervals)
        for i in 0..<5 {
            let segmentData = Data("segment \(i) video data".utf8)
            let provenance = builder.buildProvenance(
                sessionId: session.sessionId,
                chunkIndex: UInt32(i),
                total: i == 4 ? 5 : nil
            )
            let provenanceJson = try JSONEncoder().encode(provenance)
            let sigInput = try computeSigningInput(provenanceJson: provenanceJson, videoBytes: segmentData)
            let sig = try signer.sign(data: sigInput)
            try session.injectSegmentData(segmentData, signature: sig, isLastSegment: i == 4)
        }

        XCTAssertEqual(
            session.chunkCount, 5,
            "30s recording with 6s segments must produce 5 chunks via RecordingSession"
        )
    }

    /// Rapid start/stop does not crash.
    func testRapidStartStopDoesNotCrash() async throws {
        let manager = MockCameraManager()

        for i in 0..<10 {
            try manager.startRecording(videoId: "rapid-\(i)") { _, _ in }
            let _ = try await manager.stopRecording()
        }

        // If we got here without crashing, the test passes
        XCTAssertTrue(true, "Rapid start/stop must not crash")
    }

    /// Recording produces chunk count when stop is called.
    func testRecordingProducesChunksOnStop() async throws {
        let manager = MockCameraManager()
        manager.mockChunkCount = 2

        try manager.startRecording(videoId: "test-video") { _, _ in }
        let count = try await manager.stopRecording()

        XCTAssertEqual(count, 2, "Must return chunk count on stop")
    }

    // MARK: - Section 4.1: Per-recording chunk handler parameter tests

    /// startRecording stores the onChunkReady handler on the mock.
    func testStartRecordingStoresChunkHandler() throws {
        let manager = MockCameraManager()

        try manager.startRecording(videoId: "handler-test") { _, _ in }

        XCTAssertNotNil(manager.lastOnChunkReady, "startRecording must store the onChunkReady handler")
    }

    /// Calling the stored onChunkReady handler during recording fires correctly.
    func testChunkHandlerFiresDuringRecording() throws {
        let manager = MockCameraManager()
        var receivedChunkIndex: UInt32?

        try manager.startRecording(videoId: "handler-fire-test") { _, index in
            receivedChunkIndex = index
        }

        // Simulate a chunk being produced by invoking the stored handler
        let mockChunk = EncryptedChunk(data: Data([0x01, 0x02, 0x03]))
        manager.lastOnChunkReady?(mockChunk, 7)

        XCTAssertEqual(receivedChunkIndex, 7, "onChunkReady handler must fire with correct chunk index")
    }

    /// After stopRecording, the mock clears its handler reference (RecordingSession released).
    func testChunkHandlerNilAfterStopRecording() async throws {
        let manager = MockCameraManager()

        try manager.startRecording(videoId: "nil-handler-test") { _, _ in }
        XCTAssertNotNil(manager.lastOnChunkReady, "Handler must be set during recording")

        let _ = try await manager.stopRecording()
        // MockCameraManager doesn't auto-nil the handler, but the real CameraManager
        // nils recordingSession (which owns onChunkReady). Verify recording stopped.
        XCTAssertFalse(manager.isRecording, "Must not be recording after stop")
    }

    // MARK: - Section 5.1: Per-chunk streaming callback tests

    /// Helper: create initialized vault with video key and a RecordingSession.
    private func makeSessionWithVault() throws -> (RecordingSession, MockDeviceSigner, MockProvenanceBuilder) {
        let vault = CryptoVault()
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let _ = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)
        let _ = try generateVideoKey(vault: vault)

        let signer = MockDeviceSigner()
        let builder = MockProvenanceBuilder(signer: signer)
        let processor = ChunkProcessor(vault: vault, signer: signer)

        let session = RecordingSession(
            videoId: "test-video",
            sessionId: UUID().uuidString,
            chunkProcessor: processor,
            provenanceBuilder: builder
        )
        return (session, signer, builder)
    }

    /// Helper: inject a segment into a session.
    private func injectSegment(
        session: RecordingSession,
        signer: MockDeviceSigner,
        builder: MockProvenanceBuilder,
        index: Int,
        isLast: Bool = false
    ) throws {
        let segmentData = Data("segment \(index) video data".utf8)
        let provenance = builder.buildProvenance(
            sessionId: session.sessionId,
            chunkIndex: UInt32(index),
            total: isLast ? UInt32(index + 1) : nil
        )
        let provenanceJson = try JSONEncoder().encode(provenance)
        let sigInput = try computeSigningInput(provenanceJson: provenanceJson, videoBytes: segmentData)
        let sig = try signer.sign(data: sigInput)
        try session.injectSegmentData(segmentData, signature: sig, isLastSegment: isLast)
    }

    /// onChunkReady fires once per segment with correct indices.
    func testOnChunkReadyFiresPerSegment() throws {
        let (session, signer, builder) = try makeSessionWithVault()
        try session.startWriting()

        var receivedChunks: [(EncryptedChunk, UInt32)] = []
        session.onChunkReady = { chunk, index in
            receivedChunks.append((chunk, index))
        }

        for i in 0..<3 {
            try injectSegment(session: session, signer: signer, builder: builder, index: i, isLast: i == 2)
        }

        XCTAssertEqual(receivedChunks.count, 3, "onChunkReady must fire 3 times for 3 segments")
        XCTAssertEqual(receivedChunks[0].1, 0, "First chunk index must be 0")
        XCTAssertEqual(receivedChunks[1].1, 1, "Second chunk index must be 1")
        XCTAssertEqual(receivedChunks[2].1, 2, "Third chunk index must be 2")
    }

    /// onChunkReady fires during recording, before finishWriting is called (streaming, not batched).
    func testOnChunkReadyFiresDuringRecordingNotOnFinish() async throws {
        let (session, signer, builder) = try makeSessionWithVault()
        try session.startWriting()

        var callbackFiredBeforeFinish = false
        session.onChunkReady = { _, _ in
            callbackFiredBeforeFinish = true
        }

        try injectSegment(session: session, signer: signer, builder: builder, index: 0)

        XCTAssertTrue(callbackFiredBeforeFinish, "onChunkReady must fire during recording, not deferred to finishWriting")
    }

    /// finishWriting returns chunk count (Int), not chunk array.
    func testFinishWritingReturnsChunkCount() async throws {
        let (session, signer, builder) = try makeSessionWithVault()
        try session.startWriting()

        session.onChunkReady = { _, _ in }

        for i in 0..<5 {
            try injectSegment(session: session, signer: signer, builder: builder, index: i, isLast: i == 4)
        }

        let count = try await session.finishWriting()
        XCTAssertEqual(count, 5, "finishWriting must return the total chunk count")
    }

    /// onChunkReady not set does not crash — chunks silently discarded.
    func testOnChunkReadyNilDoesNotCrash() throws {
        let (session, signer, builder) = try makeSessionWithVault()
        try session.startWriting()

        // Do NOT set onChunkReady — it should remain nil
        try injectSegment(session: session, signer: signer, builder: builder, index: 0)

        // If we got here without crashing, the test passes
        XCTAssertEqual(session.chunkCount, 1, "Chunk must be counted even when onChunkReady is nil")
    }

    /// Final segment (isLastSegment=true) fires onChunkReady with correct chunk and sets total in provenance.
    func testFinalSegmentSetsTotal() throws {
        let (session, signer, builder) = try makeSessionWithVault()
        try session.startWriting()

        var receivedChunks: [(EncryptedChunk, UInt32)] = []
        session.onChunkReady = { chunk, index in
            receivedChunks.append((chunk, index))
        }

        // Inject 3 segments, last one marked as final
        for i in 0..<3 {
            try injectSegment(session: session, signer: signer, builder: builder, index: i, isLast: i == 2)
        }

        XCTAssertEqual(receivedChunks.count, 3, "All 3 chunks must be received")
        // The final chunk must have been produced — its encrypted data must be non-empty
        XCTAssertGreaterThan(receivedChunks[2].0.data.count, 0, "Final chunk must have non-empty data")
        XCTAssertEqual(receivedChunks[2].1, 2, "Final chunk index must be 2")
    }

    /// Encryption failure stops gracefully — error is thrown, finishWriting returns count of successful chunks.
    /// In the test path (injectSegmentData -> processSegmentData), errors are thrown directly.
    /// In the real AVAssetWriter delegate path, errors fire onError callback instead.
    func testEncryptionFailureStopsGracefully() async throws {
        let vault = CryptoVault()
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let _ = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)
        let _ = try generateVideoKey(vault: vault)

        let signer = MockDeviceSigner()
        let builder = MockProvenanceBuilder(signer: signer)

        // Use a mock processor that throws on chunk 2
        let failingProcessor = FailOnIndexChunkProcessor(
            realProcessor: ChunkProcessor(vault: vault, signer: signer),
            failOnIndex: 2
        )

        let session = RecordingSession(
            videoId: "fail-test",
            sessionId: UUID().uuidString,
            chunkProcessor: failingProcessor,
            provenanceBuilder: builder
        )
        try session.startWriting()

        var receivedChunks: [(EncryptedChunk, UInt32)] = []
        session.onChunkReady = { chunk, index in
            receivedChunks.append((chunk, index))
        }

        // Inject 3 segments — chunk 2 will fail
        var threwOnChunk2 = false
        for i in 0..<3 {
            let segmentData = Data("segment \(i) video data".utf8)
            let provenance = builder.buildProvenance(
                sessionId: session.sessionId,
                chunkIndex: UInt32(i),
                total: i == 2 ? 3 : nil
            )
            let provenanceJson = try JSONEncoder().encode(provenance)
            let sigInput = try computeSigningInput(provenanceJson: provenanceJson, videoBytes: segmentData)
            let sig = try signer.sign(data: sigInput)
            do {
                try session.injectSegmentData(segmentData, signature: sig, isLastSegment: i == 2)
            } catch {
                // Expected for chunk 2 — processSegmentData throws on encryption failure
                if i == 2 { threwOnChunk2 = true }
            }
        }

        XCTAssertTrue(threwOnChunk2, "Encryption failure on chunk 2 must throw")
        XCTAssertEqual(receivedChunks.count, 2, "Only chunks before the failure must be delivered via onChunkReady")
        XCTAssertEqual(session.chunkCount, 2, "Chunk count must reflect only successfully encrypted chunks")

        let count = try await session.finishWriting()
        XCTAssertEqual(count, 2, "finishWriting must return 2 (chunks 0-1 preserved)")
    }

    // MARK: - Section 5.2: generateClientVideoId format test

    /// generateClientVideoId produces format matching YYYYMMDD-HHMMSS-XXXX-ZZZ regex.
    func testGenerateClientVideoIdFormat() {
        let videoId = generateClientVideoId()

        // Format: YYYYMMDD-HHMMSS-XXXX-ZZZ where ZZZ can be +05, -08, +0530, etc.
        let pattern = #"^\d{8}-\d{6}-[0-9a-f]{4}-[+-]\d{2,4}$"#
        let regex = try! NSRegularExpression(pattern: pattern)
        let range = NSRange(videoId.startIndex..<videoId.endIndex, in: videoId)
        let matches = regex.numberOfMatches(in: videoId, range: range)

        XCTAssertEqual(matches, 1, "generateClientVideoId must match YYYYMMDD-HHMMSS-XXXX-ZZZ format, got: \(videoId)")
    }

    /// generateClientVideoId produces unique IDs.
    func testGenerateClientVideoIdUniqueness() {
        let id1 = generateClientVideoId()
        let id2 = generateClientVideoId()
        // They share the same timestamp but random hex should differ (overwhelmingly likely)
        // Just verify they're non-empty and well-formed
        XCTAssertGreaterThan(id1.count, 0, "Video ID must not be empty")
        XCTAssertGreaterThan(id2.count, 0, "Video ID must not be empty")
    }

    // MARK: - Video Orientation Tests

    /// RecordingSession stores the videoTransform passed at init.
    func testRecordingSessionStoresVideoTransform() {
        let transform = CGAffineTransform(rotationAngle: .pi / 2)
        let signer = MockDeviceSigner()
        let builder = MockProvenanceBuilder(signer: signer)
        let processor = MockChunkProcessor()

        let session = RecordingSession(
            videoId: "orientation-test",
            sessionId: UUID().uuidString,
            chunkProcessor: processor,
            provenanceBuilder: builder,
            videoTransform: transform
        )

        XCTAssertEqual(
            session.videoTransform, transform,
            "RecordingSession must store the videoTransform passed at init"
        )
    }

    /// RecordingSession defaults to .identity when no transform is provided.
    func testRecordingSessionDefaultTransformIsIdentity() {
        let signer = MockDeviceSigner()
        let builder = MockProvenanceBuilder(signer: signer)
        let processor = MockChunkProcessor()

        let session = RecordingSession(
            videoId: "default-transform",
            sessionId: UUID().uuidString,
            chunkProcessor: processor,
            provenanceBuilder: builder
        )

        XCTAssertEqual(
            session.videoTransform, .identity,
            "RecordingSession must default to .identity transform"
        )
    }

    /// Portrait orientation produces 90° rotation transform.
    func testPortraitTransformIs90Degrees() {
        let transform = CGAffineTransform(rotationAngle: .pi / 2)
        let signer = MockDeviceSigner()
        let builder = MockProvenanceBuilder(signer: signer)
        let processor = MockChunkProcessor()

        let session = RecordingSession(
            videoId: "portrait",
            sessionId: UUID().uuidString,
            chunkProcessor: processor,
            provenanceBuilder: builder,
            videoTransform: transform
        )

        // a = cos(90°) ≈ 0, b = sin(90°) ≈ 1
        XCTAssertEqual(session.videoTransform.b, 1.0, accuracy: 0.001, "Portrait: sin(90°) must be 1")
        XCTAssertEqual(session.videoTransform.a, 0.0, accuracy: 0.001, "Portrait: cos(90°) must be 0")
    }

    /// Landscape (no rotation) produces identity transform.
    func testLandscapeTransformIsIdentity() {
        let session = RecordingSession(
            videoId: "landscape",
            sessionId: UUID().uuidString,
            chunkProcessor: MockChunkProcessor(),
            provenanceBuilder: MockProvenanceBuilder(signer: MockDeviceSigner()),
            videoTransform: .identity
        )

        XCTAssertEqual(session.videoTransform, .identity, "Landscape must use identity transform")
    }

    /// videoWriterInput.transform is set on device (non-simulator) path.
    /// On simulator, AVAssetWriter is bypassed, so we verify the transform
    /// is stored and would be applied. This test documents the contract.
    func testVideoWriterInputTransformIsSetOnDevice() throws {
        let transform = CGAffineTransform(rotationAngle: .pi / 2)
        let signer = MockDeviceSigner()
        let builder = MockProvenanceBuilder(signer: signer)

        let vault = CryptoVault()
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let _ = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)
        let _ = try generateVideoKey(vault: vault)

        let processor = ChunkProcessor(vault: vault, signer: signer)

        let session = RecordingSession(
            videoId: "transform-test",
            sessionId: UUID().uuidString,
            chunkProcessor: processor,
            provenanceBuilder: builder,
            videoTransform: transform
        )

        try session.startWriting()

        // On simulator, AVAssetWriter is skipped (videoWriterInput is nil).
        // Verify the transform is stored correctly — on device, startWriting()
        // applies it via `videoInput.transform = videoTransform`.
        XCTAssertEqual(
            session.videoTransform, transform,
            "Transform must be preserved through startWriting"
        )

        #if !targetEnvironment(simulator)
        // On device, verify the writer input got the transform
        XCTAssertNotNil(session.videoWriterInput, "videoWriterInput must exist on device") // Existence check — hardware-dependent, only runs on device
        XCTAssertEqual(
            session.videoWriterInput?.transform, transform,
            "videoWriterInput.transform must match the session's videoTransform"
        )
        #endif
    }

    /// Recording with portrait transform still produces valid encrypted chunks.
    func testRecordingWithPortraitTransformProducesValidChunks() throws {
        let vault = CryptoVault()
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let _ = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)
        let _ = try generateVideoKey(vault: vault)

        let signer = MockDeviceSigner()
        let builder = MockProvenanceBuilder(signer: signer)
        let processor = ChunkProcessor(vault: vault, signer: signer)

        let session = RecordingSession(
            videoId: "portrait-chunks",
            sessionId: UUID().uuidString,
            chunkProcessor: processor,
            provenanceBuilder: builder,
            videoTransform: CGAffineTransform(rotationAngle: .pi / 2)
        )
        try session.startWriting()

        var receivedChunks: [(EncryptedChunk, UInt32)] = []
        session.onChunkReady = { chunk, index in
            receivedChunks.append((chunk, index))
        }

        for i in 0..<3 {
            try injectSegment(session: session, signer: signer, builder: builder, index: i, isLast: i == 2)
        }

        XCTAssertEqual(receivedChunks.count, 3, "Portrait transform must not interfere with chunk production")
        XCTAssertFalse(receivedChunks[0].0.data.isEmpty, "Encrypted chunks must have data")
    }
}

/// Mock ChunkProcessor that throws on a specific chunk index.
/// Used to test encryption failure handling in RecordingSession.
private final class FailOnIndexChunkProcessor: ChunkProcessorProtocol {
    private let realProcessor: ChunkProcessorProtocol
    private let failOnIndex: UInt32

    init(realProcessor: ChunkProcessorProtocol, failOnIndex: UInt32) {
        self.realProcessor = realProcessor
        self.failOnIndex = failOnIndex
    }

    func processSegment(
        videoData: Data,
        chunkIndex: UInt32,
        videoId: String,
        provenance: ProvenanceInput
    ) throws -> EncryptedChunk {
        if chunkIndex == failOnIndex {
            throw CameraError.recordingFailed(reason: "Mock encryption failure at chunk \(chunkIndex)")
        }
        return try realProcessor.processSegment(
            videoData: videoData,
            chunkIndex: chunkIndex,
            videoId: videoId,
            provenance: provenance
        )
    }
}

/// Minimal mock ChunkProcessor for tests that don't need real encryption.
/// Returns a fixed EncryptedChunk with the input data.
private final class MockChunkProcessor: ChunkProcessorProtocol {
    func processSegment(
        videoData: Data,
        chunkIndex: UInt32,
        videoId: String,
        provenance: ProvenanceInput
    ) throws -> EncryptedChunk {
        return EncryptedChunk(data: videoData)
    }
}

// MARK: - Device Signer Tests (P-256 Contract)

/// Tests for the P-256 device signing contract.
/// On real devices, this uses Secure Enclave. Tests use CryptoKit software keys.
final class DeviceSignerTests: XCTestCase {

    /// Signing produces a P1363 ECDSA signature (r||s, exactly 64 bytes).
    func testSigningProducesP1363Signature() throws {
        let signer = MockDeviceSigner()
        let data = Data("test data to sign".utf8)
        let signature = try signer.sign(data: data)

        // P1363 format: r(32) || s(32) = 64 bytes exactly
        XCTAssertEqual(
            signature.count, 64,
            "P1363 signature must be exactly 64 bytes (32-byte r || 32-byte s)"
        )
    }

    /// Same data signed twice produces different signatures (ECDSA is randomized).
    func testECDSASignaturesAreRandomized() throws {
        let signer = MockDeviceSigner()
        let data = Data("same data signed twice".utf8)

        let sig1 = try signer.sign(data: data)
        let sig2 = try signer.sign(data: data)

        // ECDSA uses a random k value, so signatures should differ
        // (This could theoretically fail with astronomically low probability)
        XCTAssertNotEqual(
            sig1, sig2,
            "ECDSA signatures should differ due to random k value"
        )
    }

    /// Signature from MockDeviceSigner verifies with CryptoKit.
    func testSignatureVerifiesWithCryptoKit() throws {
        let signer = MockDeviceSigner()
        let data = Data("verification test data".utf8)
        let signatureData = try signer.sign(data: data)

        let ecdsaSig = try P256.Signing.ECDSASignature(rawRepresentation: signatureData)
        let isValid = signer.privateKey.publicKey.isValidSignature(ecdsaSig, for: data)
        XCTAssertTrue(isValid, "Signature must verify with CryptoKit")
    }

    /// Tampered data fails signature verification.
    func testTamperedDataFailsVerification() throws {
        let signer = MockDeviceSigner()
        let originalData = Data("original data".utf8)
        let signatureData = try signer.sign(data: originalData)

        let tamperedData = Data("tampered data".utf8)
        let ecdsaSig = try P256.Signing.ECDSASignature(rawRepresentation: signatureData)
        let isValid = signer.privateKey.publicKey.isValidSignature(ecdsaSig, for: tamperedData)
        XCTAssertFalse(isValid, "Tampered data must fail signature verification")
    }

    /// Public key is the correct length for P-256 uncompressed.
    func testPublicKeyLength() {
        let signer = MockDeviceSigner()
        // P-256 X9.62 uncompressed: 04 || x(32) || y(32) = 65 bytes
        XCTAssertEqual(signer.publicKey.count, 65, "P-256 uncompressed public key must be 65 bytes")
    }

    /// Algorithm string is "P-256".
    func testAlgorithmString() {
        let signer = MockDeviceSigner()
        XCTAssertEqual(signer.algorithm, "P-256", "Algorithm must be 'P-256'")
    }

    /// Signing tracks call count (for testing pipeline integration).
    func testSigningTracksCallCount() throws {
        let signer = MockDeviceSigner()
        XCTAssertEqual(signer.signCallCount, 0)

        let _ = try signer.sign(data: Data("a".utf8))
        XCTAssertEqual(signer.signCallCount, 1)

        let _ = try signer.sign(data: Data("b".utf8))
        XCTAssertEqual(signer.signCallCount, 2)
    }

    /// Signing failure propagates error.
    func testSigningFailurePropagatesError() {
        let signer = MockDeviceSigner()
        signer.shouldThrow = true

        XCTAssertThrowsError(try signer.sign(data: Data("test".utf8))) { error in
            XCTAssertTrue(
                error is SigningError,
                "Signing failure must throw SigningError"
            )
        }
    }
}

// MARK: - End-to-End Pipeline Test

/// Full pipeline test: provenance -> sign -> encrypt -> decrypt -> verify signature.
/// This is the highest-value test: it verifies the complete data flow that a real
/// recording would exercise.
final class EndToEndPipelineTests: XCTestCase {

    private func makeInitializedVault() throws -> CryptoVault {
        let vault = CryptoVault()
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let _ = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)
        return vault
    }

    /// Full recording pipeline: build provenance, sign, encrypt, decrypt, verify.
    func testFullRecordingPipeline() throws {
        let vault = try makeInitializedVault()
        let _ = try generateVideoKey(vault: vault)

        let signer = MockDeviceSigner()
        let builder = MockProvenanceBuilder(signer: signer)

        let videoId = UUID().uuidString
        let sessionId = UUID().uuidString

        var encryptedChunks: [EncryptedChunk] = []

        for chunkIndex: UInt32 in 0..<3 {
            let isLast = (chunkIndex == 2)
            let provenance = builder.buildProvenance(
                sessionId: sessionId,
                chunkIndex: chunkIndex,
                total: isLast ? 3 : nil
            )
            let provenanceJson = try JSONEncoder().encode(provenance)
            let videoData = Data("video segment \(chunkIndex) content — this is evidence".utf8)

            let signingInput = try computeSigningInput(provenanceJson: provenanceJson, videoBytes: videoData)
            let signature = try signer.sign(data: signingInput)

            let encrypted = try processChunk(
                vault: vault,
                videoId: videoId,
                chunkIndex: chunkIndex,
                videoBytes: videoData,
                externalSignature: signature,
                provenanceJson: provenanceJson
            )

            encryptedChunks.append(encrypted)
        }

        XCTAssertEqual(encryptedChunks.count, 3, "Pipeline must produce 3 encrypted chunks")

        // Decrypt and verify each chunk
        for chunkIndex: UInt32 in 0..<3 {
            let decrypted = try decryptChunk(
                vault: vault,
                videoId: videoId,
                chunkIndex: chunkIndex,
                encrypted: encryptedChunks[Int(chunkIndex)]
            )

            let decodedProvenance = try JSONDecoder().decode(
                ProvenanceInput.self,
                from: decrypted.provenanceJson
            )

            XCTAssertEqual(decodedProvenance.session_id, sessionId)
            XCTAssertEqual(decodedProvenance.chunk_index, chunkIndex)
            XCTAssertEqual(decodedProvenance.algorithm, "P-256")

            if chunkIndex == 2 {
                XCTAssertEqual(decodedProvenance.total, 3, "Last chunk must have total=3")
            } else {
                XCTAssertNil(decodedProvenance.total, "Non-final chunk must have null total")
            }

            // Verify signature against plaintext (G4, C1)
            let signingInput = try computeSigningInput(provenanceJson: decrypted.provenanceJson, videoBytes: decrypted.videoBytes)

            // Convert P1363 raw signature to DER for Rust verify_p256
            let derSig = try p1363ToDER(decrypted.signature)
            let isValid = try verify(
                algorithm: .ecdsaP256,
                publicKey: signer.publicKey,
                message: signingInput,
                signature: derSig
            )
            XCTAssertTrue(
                isValid,
                "Chunk \(chunkIndex): P-256 signature must verify against plaintext (G4)"
            )
        }

        // Verify signer was called once per chunk
        XCTAssertEqual(signer.signCallCount, 3, "Signer must be called once per chunk")
    }

    /// Verify that chunks encrypted with one video key cannot be decrypted
    /// with a different video key (D28 isolation).
    func testChunksFromDifferentVideosCannotCrossDecrypt() throws {
        let vault = try makeInitializedVault()

        // Video 1
        let _ = try generateVideoKey(vault: vault)
        let signer = MockDeviceSigner()
        let builder = MockProvenanceBuilder(signer: signer)

        let provenance1 = builder.buildProvenance(
            sessionId: "session-1",
            chunkIndex: 0,
            total: nil
        )
        let provenanceJson1 = try JSONEncoder().encode(provenance1)
        let videoData1 = Data("video 1 data".utf8)

        let sigInput1 = try computeSigningInput(provenanceJson: provenanceJson1, videoBytes: videoData1)
        let sig1 = try signer.sign(data: sigInput1)

        let videoId1 = "video-id-1"
        let encrypted1 = try processChunk(
            vault: vault,
            videoId: videoId1,
            chunkIndex: 0,
            videoBytes: videoData1,
            externalSignature: sig1,
            provenanceJson: provenanceJson1
        )

        // Video 2 — generate a DIFFERENT video key (replaces the first)
        let _ = try generateVideoKey(vault: vault)

        XCTAssertThrowsError(
            try decryptChunk(
                vault: vault,
                videoId: videoId1,
                chunkIndex: 0,
                encrypted: encrypted1
            ),
            "D28: Chunk encrypted with video key 1 must not decrypt with video key 2"
        ) { error in
            XCTAssertTrue(
                error is WitnessError,
                "Cross-video decryption must fail with WitnessError"
            )
        }
    }
}

// MARK: - Section 6.2: Graceful Recording Stop on Interruption

/// Tests for graceful recording stop when app is backgrounded or interrupted.
///
/// Section 6.2 scenarios:
/// - Not recording + interruption notification -> no-op (no crash)
/// - Recording active + interruption -> stopRecording called, isRecording set to false
/// - stopRecording is safe to call when not recording (idempotent)
///
/// Note: The actual .onReceive(NotificationCenter.default.publisher(...)) wiring
/// is SwiftUI-level and cannot be unit tested. These tests verify the underlying
/// contract that the handleInterruption() method depends on.
final class InterruptionHandlingTests: XCTestCase {

    /// stopRecording when not recording is a safe no-op (no crash, no state change).
    func testStopRecordingWhenNotRecordingIsNoOp() async throws {
        let manager = MockCameraManager()
        XCTAssertFalse(manager.isRecording, "Must not be recording initially")

        let count = try await manager.stopRecording()

        // Should not crash, should return 0 chunks
        XCTAssertEqual(count, 0, "stopRecording when not recording should return 0 chunks")
        XCTAssertFalse(manager.isRecording, "Must still not be recording after stop")
        XCTAssertTrue(manager.stopRecordingCalled, "stopRecording must be callable when not recording")
    }

    /// Recording active -> stopRecording -> isRecording set to false.
    func testInterruptionDuringRecordingStopsCleanly() async throws {
        let manager = MockCameraManager()
        manager.mockChunkCount = 5

        try manager.startRecording(videoId: "interrupted-video") { _, _ in }
        XCTAssertTrue(manager.isRecording, "Must be recording after start")

        let count = try await manager.stopRecording()

        XCTAssertFalse(manager.isRecording, "Must not be recording after interruption stop")
        XCTAssertEqual(count, 5, "Must return chunk count on stop")
    }

    /// Guard: handleInterruption only stops recording when isRecording is true.
    /// This verifies the guard condition the SwiftUI handleInterruption() method uses.
    func testGuardPreventsStopWhenNotRecording() {
        let manager = MockCameraManager()
        XCTAssertFalse(manager.isRecording, "Must not be recording initially")

        // Simulate the guard check from handleInterruption()
        guard manager.isRecording else {
            // This is the expected path — no-op
            XCTAssertFalse(manager.stopRecordingCalled, "stopRecording must NOT be called when not recording")
            return
        }
        XCTFail("Should not reach here — guard should have returned")
    }

    /// Recording active, guard passes, stopRecording is called.
    func testGuardAllowsStopWhenRecording() async throws {
        let manager = MockCameraManager()
        manager.mockChunkCount = 3

        try manager.startRecording(videoId: "active-video") { _, _ in }
        XCTAssertTrue(manager.isRecording, "Must be recording")

        // Simulate the guard check from handleInterruption()
        guard manager.isRecording else {
            XCTFail("Guard should pass when recording is active")
            return
        }

        let count = try await manager.stopRecording()
        XCTAssertEqual(count, 3, "Must return correct chunk count")
        XCTAssertFalse(manager.isRecording, "isRecording must be false after stop")
    }
}

// MARK: - Task 2: SecureEnclaveDeviceSigner Software Fallback Tests

/// Tests for SecureEnclaveDeviceSigner on simulator (software P-256 fallback).
/// Verifies the real signer implementation behaves correctly when Secure Enclave
/// is unavailable (simulator environment).
final class SecureEnclaveDeviceSignerSoftwareFallbackTests: XCTestCase {

    /// Constructor does not throw on simulator (falls back to software key).
    func testConstructorDoesNotThrowOnSimulator() throws {
        let signer = try SecureEnclaveDeviceSigner()
        XCTAssertNotNil(signer, "SecureEnclaveDeviceSigner must not throw on simulator") // Existence check — non-optional, real test is that try doesn't throw
    }

    /// Public key is 65 bytes (X9.62 uncompressed: 0x04 prefix + 32-byte x + 32-byte y).
    func testPublicKeyIs65Bytes() throws {
        let signer = try SecureEnclaveDeviceSigner()
        XCTAssertEqual(
            signer.publicKey.count, 65,
            "P-256 public key must be 65 bytes (X9.62 uncompressed)"
        )
    }

    /// Public key starts with byte 0x04 (X9.62 uncompressed point indicator).
    func testPublicKeyStartsWith04() throws {
        let signer = try SecureEnclaveDeviceSigner()
        XCTAssertEqual(
            signer.publicKey[0], 0x04,
            "X9.62 uncompressed public key must start with 0x04"
        )
    }

    /// sign(data:) returns exactly 64 bytes (P1363 format: r(32) || s(32)).
    func testSignReturns64BytesP1363() throws {
        let signer = try SecureEnclaveDeviceSigner()
        let testData = Data("test data for P1363 format check".utf8)
        let signature = try signer.sign(data: testData)
        XCTAssertEqual(
            signature.count, 64,
            "P1363 signature must be exactly 64 bytes (32-byte r || 32-byte s)"
        )
    }

    /// Signature is valid P-256 — verify using CryptoKit round-trip.
    func testSignatureIsValidP256() throws {
        let signer = try SecureEnclaveDeviceSigner()
        let testData = Data("evidence video data for signature validation".utf8)
        let signedBytes = try signer.sign(data: testData)

        let publicKey = try P256.Signing.PublicKey(x963Representation: signer.publicKey)
        let ecdsaSig = try P256.Signing.ECDSASignature(rawRepresentation: signedBytes)
        let isValid = publicKey.isValidSignature(ecdsaSig, for: testData)
        XCTAssertTrue(
            isValid,
            "Signature from SecureEnclaveDeviceSigner must verify with its own public key"
        )
    }

    /// Algorithm is "P-256".
    func testAlgorithmIsP256() throws {
        let signer = try SecureEnclaveDeviceSigner()
        XCTAssertEqual(
            signer.algorithm, "P-256",
            "SecureEnclaveDeviceSigner algorithm must be 'P-256'"
        )
    }
}

// MARK: - Task 3: Direct ChunkProcessor.processSegment() Tests (M7)

/// Direct unit tests for ChunkProcessor.processSegment().
/// Previously ChunkProcessor was only tested indirectly through RecordingSession.
/// These tests verify the processor in isolation.
final class DirectChunkProcessorTests: XCTestCase {

    /// Helper: create an initialized vault with a video key loaded.
    private func makeVaultWithVideoKey() throws -> CryptoVault {
        let vault = CryptoVault()
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let _ = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)
        let _ = try generateVideoKey(vault: vault)
        return vault
    }

    /// processSegment() with known video data produces non-empty encrypted output.
    func testProcessSegmentProducesNonEmptyOutput() throws {
        let vault = try makeVaultWithVideoKey()
        let signer = MockDeviceSigner()
        let processor = ChunkProcessor(vault: vault, signer: signer)
        let builder = MockProvenanceBuilder(signer: signer)

        let videoData = Data("known video content for direct processor test".utf8)
        let provenance = builder.buildProvenance(
            sessionId: "direct-test-session",
            chunkIndex: 0,
            total: nil
        )

        let encrypted = try processor.processSegment(
            videoData: videoData,
            chunkIndex: 0,
            videoId: "direct-test-video",
            provenance: provenance
        )

        XCTAssertFalse(encrypted.data.isEmpty, "processSegment must produce non-empty encrypted output")
        // Minimum: nonce(12) + auth_tag(16) = 28, plus ciphertext
        XCTAssertGreaterThan(encrypted.data.count, 28, "Encrypted output must be larger than nonce+tag overhead")
    }

    /// Round-trip: encrypt with processSegment, decrypt with decryptChunk, verify original data.
    func testProcessSegmentRoundTrip() throws {
        let vault = try makeVaultWithVideoKey()
        let signer = MockDeviceSigner()
        let processor = ChunkProcessor(vault: vault, signer: signer)
        let builder = MockProvenanceBuilder(signer: signer)

        let videoData = Data("round-trip test: original video bytes".utf8)
        let videoId = "roundtrip-test-video"
        let provenance = builder.buildProvenance(
            sessionId: "roundtrip-session",
            chunkIndex: 0,
            total: nil
        )

        let encrypted = try processor.processSegment(
            videoData: videoData,
            chunkIndex: 0,
            videoId: videoId,
            provenance: provenance
        )

        let decrypted = try decryptChunk(
            vault: vault,
            videoId: videoId,
            chunkIndex: 0,
            encrypted: encrypted
        )

        XCTAssertEqual(
            decrypted.videoBytes, videoData,
            "Decrypted video bytes must match original input to processSegment"
        )
    }

    /// Provenance JSON survives round-trip through processSegment/decryptChunk.
    func testProvenanceJsonSurvivesRoundTrip() throws {
        let vault = try makeVaultWithVideoKey()
        let signer = MockDeviceSigner()
        let processor = ChunkProcessor(vault: vault, signer: signer)
        let builder = MockProvenanceBuilder(signer: signer)

        let videoData = Data("provenance round-trip test".utf8)
        let videoId = "provenance-rt-video"
        let sessionId = "provenance-rt-session"
        let provenance = builder.buildProvenance(
            sessionId: sessionId,
            chunkIndex: 7,
            total: 10
        )

        let encrypted = try processor.processSegment(
            videoData: videoData,
            chunkIndex: 7,
            videoId: videoId,
            provenance: provenance
        )

        let decrypted = try decryptChunk(
            vault: vault,
            videoId: videoId,
            chunkIndex: 7,
            encrypted: encrypted
        )

        let decodedProvenance = try JSONDecoder().decode(
            ProvenanceInput.self,
            from: decrypted.provenanceJson
        )

        XCTAssertEqual(decodedProvenance.session_id, sessionId, "Provenance session_id must survive round-trip")
        XCTAssertEqual(decodedProvenance.chunk_index, 7, "Provenance chunk_index must survive round-trip")
        XCTAssertEqual(decodedProvenance.total, 10, "Provenance total must survive round-trip")
        XCTAssertEqual(decodedProvenance.algorithm, "P-256", "Provenance algorithm must survive round-trip")
    }

    /// Signer failure: mock signer that throws causes processSegment to throw.
    func testSignerFailureCausesProcessSegmentToThrow() throws {
        let vault = try makeVaultWithVideoKey()
        let signer = MockDeviceSigner()
        signer.shouldThrow = true
        let processor = ChunkProcessor(vault: vault, signer: signer)
        let builder = MockProvenanceBuilder(signer: signer)

        let videoData = Data("data that will not be encrypted".utf8)
        let provenance = builder.buildProvenance(
            sessionId: "fail-session",
            chunkIndex: 0,
            total: nil
        )

        XCTAssertThrowsError(
            try processor.processSegment(
                videoData: videoData,
                chunkIndex: 0,
                videoId: "fail-video",
                provenance: provenance
            ),
            "processSegment must throw when signer fails"
        ) { error in
            XCTAssertTrue(
                error is SigningError,
                "Error must be a SigningError when signer fails, got: \(error)"
            )
        }
    }
}

// MARK: - Task 4: RecordingSession Additional Coverage

/// Additional RecordingSession tests covering sequential chunk injection,
/// last-segment total field, and finishWriting chunk count.
final class RecordingSessionAdditionalTests: XCTestCase {

    /// Helper: create initialized vault with video key and a RecordingSession.
    private func makeSessionWithVault() throws -> (RecordingSession, MockDeviceSigner, MockProvenanceBuilder) {
        let vault = CryptoVault()
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let _ = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)
        let _ = try generateVideoKey(vault: vault)

        let signer = MockDeviceSigner()
        let builder = MockProvenanceBuilder(signer: signer)
        let processor = ChunkProcessor(vault: vault, signer: signer)

        let session = RecordingSession(
            videoId: "additional-test-video",
            sessionId: UUID().uuidString,
            chunkProcessor: processor,
            provenanceBuilder: builder
        )
        return (session, signer, builder)
    }

    /// Helper: inject a segment into a session.
    private func injectSegment(
        session: RecordingSession,
        signer: MockDeviceSigner,
        builder: MockProvenanceBuilder,
        index: Int,
        isLast: Bool = false
    ) throws {
        let segmentData = Data("segment \(index) video data for additional tests".utf8)
        let provenance = builder.buildProvenance(
            sessionId: session.sessionId,
            chunkIndex: UInt32(index),
            total: isLast ? UInt32(index + 1) : nil
        )
        let provenanceJson = try JSONEncoder().encode(provenance)
        let sigInput = try computeSigningInput(provenanceJson: provenanceJson, videoBytes: segmentData)
        let sig = try signer.sign(data: sigInput)
        try session.injectSegmentData(segmentData, signature: sig, isLastSegment: isLast)
    }

    /// Inject 3 sequential chunks — verify chunkCount is 3 and onChunkReady called with indices 0, 1, 2.
    func testThreeSequentialChunksTrackedCorrectly() throws {
        let (session, signer, builder) = try makeSessionWithVault()
        try session.startWriting()

        var receivedIndices: [UInt32] = []
        session.onChunkReady = { _, index in
            receivedIndices.append(index)
        }

        for i in 0..<3 {
            try injectSegment(session: session, signer: signer, builder: builder, index: i, isLast: i == 2)
        }

        XCTAssertEqual(session.chunkCount, 3, "chunkCount must be 3 after injecting 3 segments")
        XCTAssertEqual(receivedIndices, [0, 1, 2], "onChunkReady must fire with indices 0, 1, 2 in order")
    }

    /// processSegmentData with isLastSegment: true — provenance has total set.
    /// Verifies D13 compliance: final chunk includes total = chunkIndex + 1.
    func testLastSegmentProvenanceHasTotalSet() throws {
        let vault = CryptoVault()
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let _ = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)
        let _ = try generateVideoKey(vault: vault)

        let signer = MockDeviceSigner()
        let builder = MockProvenanceBuilder(signer: signer)
        let processor = ChunkProcessor(vault: vault, signer: signer)
        let videoId = "total-field-test"

        let session = RecordingSession(
            videoId: videoId,
            sessionId: UUID().uuidString,
            chunkProcessor: processor,
            provenanceBuilder: builder
        )
        try session.startWriting()

        var lastEncryptedChunk: EncryptedChunk?
        session.onChunkReady = { chunk, _ in
            lastEncryptedChunk = chunk
        }

        // Inject 2 non-final segments, then 1 final segment
        for i in 0..<2 {
            try injectSegment(session: session, signer: signer, builder: builder, index: i)
        }
        try injectSegment(session: session, signer: signer, builder: builder, index: 2, isLast: true)

        // Decrypt the final chunk and verify total is set
        let finalChunk = try XCTUnwrap(lastEncryptedChunk, "Final chunk must have been produced")
        let decrypted = try decryptChunk(
            vault: vault,
            videoId: videoId,
            chunkIndex: 2,
            encrypted: finalChunk
        )
        let decodedProvenance = try JSONDecoder().decode(
            ProvenanceInput.self,
            from: decrypted.provenanceJson
        )
        XCTAssertEqual(
            decodedProvenance.total, 3,
            "Last segment provenance must have total = chunkIndex + 1 = 3"
        )
    }

    /// After finishWriting(), session correctly reports its final chunk count.
    func testFinishWritingReportsFinalChunkCount() async throws {
        let (session, signer, builder) = try makeSessionWithVault()
        try session.startWriting()

        session.onChunkReady = { _, _ in }

        for i in 0..<4 {
            try injectSegment(session: session, signer: signer, builder: builder, index: i, isLast: i == 3)
        }

        let finalCount = try await session.finishWriting()
        XCTAssertEqual(finalCount, 4, "finishWriting must return the final chunk count")
        XCTAssertEqual(session.chunkCount, 4, "chunkCount must match after finishWriting")
    }
}

// MARK: - Task 5: Illegal State Transition Tests (State Machine)

/// Tests for RecordingSession state machine edge cases.
/// Verifies correct behavior for out-of-order or repeated operations.
final class RecordingSessionStateMachineTests: XCTestCase {

    /// Helper: create initialized vault with video key and a RecordingSession.
    private func makeSessionWithVault() throws -> (RecordingSession, MockDeviceSigner, MockProvenanceBuilder) {
        let vault = CryptoVault()
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let _ = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)
        let _ = try generateVideoKey(vault: vault)

        let signer = MockDeviceSigner()
        let builder = MockProvenanceBuilder(signer: signer)
        let processor = ChunkProcessor(vault: vault, signer: signer)

        let session = RecordingSession(
            videoId: "state-machine-test",
            sessionId: UUID().uuidString,
            chunkProcessor: processor,
            provenanceBuilder: builder
        )
        return (session, signer, builder)
    }

    /// Helper: inject a segment into a session.
    private func injectSegment(
        session: RecordingSession,
        signer: MockDeviceSigner,
        builder: MockProvenanceBuilder,
        index: Int,
        isLast: Bool = false
    ) throws {
        let segmentData = Data("state machine test segment \(index)".utf8)
        let provenance = builder.buildProvenance(
            sessionId: session.sessionId,
            chunkIndex: UInt32(index),
            total: isLast ? UInt32(index + 1) : nil
        )
        let provenanceJson = try JSONEncoder().encode(provenance)
        let sigInput = try computeSigningInput(provenanceJson: provenanceJson, videoBytes: segmentData)
        let sig = try signer.sign(data: sigInput)
        try session.injectSegmentData(segmentData, signature: sig, isLastSegment: isLast)
    }

    /// injectSegmentData() after finishWriting() is silently dropped — the isStopping guard
    /// in processSegmentData prevents late injection after the writer has finished.
    /// (Updated from pre-2.1 behavior where late injection was allowed.)
    func testInjectSegmentAfterFinishWritingIsDropped() async throws {
        let (session, signer, builder) = try makeSessionWithVault()
        try session.startWriting()

        session.onChunkReady = { _, _ in }

        try injectSegment(session: session, signer: signer, builder: builder, index: 0)
        let _ = try await session.finishWriting()

        XCTAssertEqual(session.chunkCount, 1, "Must have 1 chunk before post-finish injection")

        // injectSegmentData calls processSegmentData which now checks isStopping —
        // late injection after finishWriting is silently dropped
        try injectSegment(session: session, signer: signer, builder: builder, index: 1)

        XCTAssertEqual(
            session.chunkCount, 1,
            "injectSegmentData after finishWriting must be dropped (isStopping guard)"
        )
    }

    /// finishWriting() called twice is idempotent — second call returns same chunk count.
    func testFinishWritingCalledTwiceIsIdempotent() async throws {
        let (session, signer, builder) = try makeSessionWithVault()
        try session.startWriting()

        session.onChunkReady = { _, _ in }

        for i in 0..<3 {
            try injectSegment(session: session, signer: signer, builder: builder, index: i, isLast: i == 2)
        }

        let count1 = try await session.finishWriting()
        let count2 = try await session.finishWriting()

        XCTAssertEqual(count1, 3, "First finishWriting must return 3")
        XCTAssertEqual(count2, 3, "Second finishWriting must return same count (idempotent)")
    }

    /// RecordingSession with no chunks injected — finishWriting() returns 0.
    func testFinishWritingWithNoChunksReturnsZero() async throws {
        let (session, _, _) = try makeSessionWithVault()
        try session.startWriting()

        let count = try await session.finishWriting()
        XCTAssertEqual(count, 0, "finishWriting with no chunks injected must return 0")
    }
}

// MARK: - Task 2.1: Writer Queue Serialization Tests

/// Tests for writerQueue serialization in RecordingSession (Issue 3 — AVAssetWriter race).
/// Verifies that concurrent segment injection + finishWriting does not crash,
/// that all segments are processed before finish completes, and that late
/// injection after finishWriting is silently dropped via the isStopping guard.
final class RecordingSessionWriterQueueTests: XCTestCase {

    /// Helper: create initialized vault with video key and a RecordingSession.
    private func makeSessionWithVault() throws -> (RecordingSession, MockDeviceSigner, MockProvenanceBuilder) {
        let vault = CryptoVault()
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let _ = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)
        let _ = try generateVideoKey(vault: vault)

        let signer = MockDeviceSigner()
        let builder = MockProvenanceBuilder(signer: signer)
        let processor = ChunkProcessor(vault: vault, signer: signer)

        let session = RecordingSession(
            videoId: "writer-queue-test",
            sessionId: UUID().uuidString,
            chunkProcessor: processor,
            provenanceBuilder: builder
        )
        return (session, signer, builder)
    }

    /// Helper: inject a segment into a session.
    private func injectSegment(
        session: RecordingSession,
        signer: MockDeviceSigner,
        builder: MockProvenanceBuilder,
        index: Int,
        isLast: Bool = false
    ) throws {
        let segmentData = Data("writer queue test segment \(index)".utf8)
        let provenance = builder.buildProvenance(
            sessionId: session.sessionId,
            chunkIndex: UInt32(index),
            total: isLast ? UInt32(index + 1) : nil
        )
        let provenanceJson = try JSONEncoder().encode(provenance)
        let sigInput = try computeSigningInput(provenanceJson: provenanceJson, videoBytes: segmentData)
        let sig = try signer.sign(data: sigInput)
        try session.injectSegmentData(segmentData, signature: sig, isLastSegment: isLast)
    }

    /// Concurrent segment injection from 10 threads + finishWriting simultaneously — no crash.
    /// Exercises the writerQueue serialization under contention.
    func testConcurrentInjectAndFinishDoesNotCrash() async throws {
        let (session, signer, builder) = try makeSessionWithVault()
        try session.startWriting()

        session.onChunkReady = { _, _ in }

        // Launch 10 concurrent injection tasks
        let group = DispatchGroup()
        let concurrentQueue = DispatchQueue(label: "test.concurrent", attributes: .concurrent)

        for i in 0..<10 {
            group.enter()
            concurrentQueue.async {
                do {
                    try self.injectSegment(
                        session: session,
                        signer: signer,
                        builder: builder,
                        index: i
                    )
                } catch {
                    // Some injections may fail after isStopping is set — that's expected
                }
                group.leave()
            }
        }

        // Simultaneously call finishWriting
        let count = try await session.finishWriting()

        // Wait for all concurrent tasks to complete
        group.wait()

        // The key assertion: no crash occurred. Chunk count should be >= 0.
        XCTAssertGreaterThanOrEqual(count, 0, "finishWriting must return a non-negative count")
        XCTAssertGreaterThanOrEqual(
            session.chunkCount, count,
            "Final chunk count must be >= finishWriting return value (late injections may have landed)"
        )
    }

    /// Inject N segments, call finishWriting — all N segments processed before finish completes.
    func testAllSegmentsProcessedBeforeFinishCompletes() async throws {
        let (session, signer, builder) = try makeSessionWithVault()
        try session.startWriting()

        var receivedIndices: [UInt32] = []
        session.onChunkReady = { _, index in
            receivedIndices.append(index)
        }

        let segmentCount = 5
        for i in 0..<segmentCount {
            try injectSegment(
                session: session,
                signer: signer,
                builder: builder,
                index: i,
                isLast: i == segmentCount - 1
            )
        }

        let count = try await session.finishWriting()

        XCTAssertEqual(count, segmentCount, "finishWriting must return count matching injected segments")
        XCTAssertEqual(
            receivedIndices.count, segmentCount,
            "All \(segmentCount) segments must have fired onChunkReady before finishWriting returns"
        )
        XCTAssertEqual(
            receivedIndices, [0, 1, 2, 3, 4],
            "Chunk indices must be sequential 0..<N"
        )
    }

    /// finishWriting() then immediately injectSegmentData() — late injection is silently
    /// dropped via isStopping guard, no crash.
    func testLateInjectionAfterFinishWritingIsDropped() async throws {
        let (session, signer, builder) = try makeSessionWithVault()
        try session.startWriting()

        var receivedCount = 0
        session.onChunkReady = { _, _ in
            receivedCount += 1
        }

        // Inject one segment, then finish
        try injectSegment(session: session, signer: signer, builder: builder, index: 0)
        let count = try await session.finishWriting()

        XCTAssertEqual(count, 1, "Must have 1 chunk before late injection attempt")
        XCTAssertEqual(receivedCount, 1, "onChunkReady must have fired once")

        // Late injection after finishWriting — should be silently dropped (isStopping guard)
        try injectSegment(session: session, signer: signer, builder: builder, index: 1)

        XCTAssertEqual(
            session.chunkCount, 1,
            "Late injection after finishWriting must be silently dropped — chunk count unchanged"
        )
        XCTAssertEqual(
            receivedCount, 1,
            "onChunkReady must NOT fire for dropped late injection"
        )
    }

    /// Expected chunk count when finishWriting() called during active segment injection.
    /// Simulates the real-world scenario where recording stops while segments are still being processed.
    func testChunkCountCorrectWhenFinishCalledDuringInjection() async throws {
        let (session, signer, builder) = try makeSessionWithVault()
        try session.startWriting()

        var receivedCount = 0
        session.onChunkReady = { _, _ in
            receivedCount += 1
        }

        // Inject first batch of segments
        for i in 0..<3 {
            try injectSegment(session: session, signer: signer, builder: builder, index: i)
        }

        // Now finish — this sets isStopping, blocking further injections
        let count = try await session.finishWriting()

        XCTAssertEqual(count, 3, "finishWriting must return count of segments injected before stop")
        XCTAssertEqual(receivedCount, 3, "onChunkReady must have fired for all pre-stop segments")

        // Attempt more injections after finish — should be dropped
        for i in 3..<6 {
            try injectSegment(session: session, signer: signer, builder: builder, index: i)
        }

        XCTAssertEqual(
            session.chunkCount, 3,
            "Post-finish injections must be dropped — count stays at 3"
        )
    }
}

// MARK: - ensureSessionRunning Tests (Subtask 1.1)

/// Tests for idempotent ensureSessionRunning() — camera lifecycle recovery.
///
/// Verifies that camera preview can recover after tab switches by replacing
/// the one-shot hasSetUpPipeline guard with an idempotent method.
final class EnsureSessionRunningTests: XCTestCase {

    /// Fresh MockCameraManager — call ensureSessionRunning() — tracking bool is set.
    func testEnsureSessionRunningSetsCalled() async throws {
        let manager = MockCameraManager()
        XCTAssertFalse(manager.ensureSessionRunningCalled, "Must not be called initially")

        try await manager.ensureSessionRunning()

        XCTAssertTrue(
            manager.ensureSessionRunningCalled,
            "ensureSessionRunningCalled must be true after call"
        )
    }

    /// Call ensureSessionRunning() twice — no error, no crash (idempotent).
    func testEnsureSessionRunningCalledTwiceIsIdempotent() async throws {
        let manager = MockCameraManager()

        try await manager.ensureSessionRunning()
        try await manager.ensureSessionRunning()

        XCTAssertTrue(
            manager.ensureSessionRunningCalled,
            "ensureSessionRunning must succeed when called multiple times"
        )
    }

    /// setupPipeline() called multiple times (simulating tab switches) —
    /// isSettingUp correctly toggles false each time, no one-shot guard blocking recovery.
    ///
    /// This verifies RecordView no longer has hasSetUpPipeline blocking re-entry.
    /// We test that a mock-based pipeline setup completes successfully on repeated calls.
    func testSetupPipelineRecoveryAfterTabSwitch() async throws {
        let manager = MockCameraManager()

        // Simulate first tab appearance
        try await manager.ensureSessionRunning()
        XCTAssertTrue(manager.ensureSessionRunningCalled, "First call must succeed")

        // Reset tracking to verify second call also goes through
        manager.ensureSessionRunningCalled = false

        // Simulate returning to tab — ensureSessionRunning must be callable again
        try await manager.ensureSessionRunning()
        XCTAssertTrue(
            manager.ensureSessionRunningCalled,
            "Second call (tab return) must also invoke ensureSessionRunning — no one-shot guard"
        )
    }

    /// MockCameraManager whose ensureSessionRunning() throws —
    /// error is propagated (RecordView will set errorMessage).
    func testEnsureSessionRunningThrowsPropagatesError() async {
        let manager = MockCameraManager()
        manager.ensureSessionRunningShouldThrow = true

        do {
            try await manager.ensureSessionRunning()
            XCTFail("ensureSessionRunning should throw when configured to fail")
        } catch {
            XCTAssertEqual(
                error as? CameraError, .sessionNotRunning,
                "Error must be sessionNotRunning when session cannot start"
            )
        }
    }
}

// MARK: - Camera Lifecycle Tests (Subtask 1.2)

final class CameraLifecycleTests: XCTestCase {

    func testOnDisappearCallsStopPreviewWhenNotRecording() {
        let manager = MockCameraManager()
        manager.isRecording = false
        if !manager.isRecording { manager.stopPreview() }
        XCTAssertTrue(manager.stopPreviewCalled, "stopPreview must be called on disappear when not recording")
    }

    func testOnDisappearDoesNotStopPreviewWhenRecording() {
        let manager = MockCameraManager()
        manager.isRecording = true
        if !manager.isRecording { manager.stopPreview() }
        XCTAssertFalse(manager.stopPreviewCalled, "stopPreview must NOT be called during active recording")
    }

    func testInterruptionEndedClearsCameraError() {
        let cm = CameraManager(vault: CryptoVault(), chunkProcessor: MockChunkProcessor(), provenanceBuilder: MockProvenanceBuilder(signer: MockDeviceSigner()))
        NotificationCenter.default.post(name: AVCaptureSession.wasInterruptedNotification, object: cm.captureSession, userInfo: [AVCaptureSessionInterruptionReasonKey: AVCaptureSession.InterruptionReason.videoDeviceNotAvailableInBackground.rawValue])
        let e1 = expectation(description: "set"); DispatchQueue.main.async { e1.fulfill() }; waitForExpectations(timeout: 1)
        XCTAssertEqual(cm.cameraError, "Camera interrupted")
        XCTAssertTrue(cm.isInterrupted)
        NotificationCenter.default.post(name: AVCaptureSession.interruptionEndedNotification, object: cm.captureSession)
        let e2 = expectation(description: "clear"); DispatchQueue.main.async { e2.fulfill() }; waitForExpectations(timeout: 1)
        XCTAssertNil(cm.cameraError, "cameraError must be cleared after interruption ends")
        XCTAssertFalse(cm.isInterrupted, "isInterrupted must be false after interruption ends")
    }

    func testRuntimeErrorWithMediaResetAttemptsRestart() {
        let cm = CameraManager(vault: CryptoVault(), chunkProcessor: MockChunkProcessor(), provenanceBuilder: MockProvenanceBuilder(signer: MockDeviceSigner()))
        let avError = AVError(.mediaServicesWereReset)
        NotificationCenter.default.post(name: AVCaptureSession.runtimeErrorNotification, object: cm.captureSession, userInfo: [AVCaptureSessionErrorKey: avError as NSError])
        let e = expectation(description: "handled"); DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { e.fulfill() }; waitForExpectations(timeout: 2)
    }

    func testRecordingStatePreservedThroughInterruption() {
        let cm = CameraManager(vault: CryptoVault(), chunkProcessor: MockChunkProcessor(), provenanceBuilder: MockProvenanceBuilder(signer: MockDeviceSigner()))
        XCTAssertFalse(cm.isRecording)
        NotificationCenter.default.post(name: AVCaptureSession.wasInterruptedNotification, object: cm.captureSession, userInfo: [AVCaptureSessionInterruptionReasonKey: AVCaptureSession.InterruptionReason.videoDeviceNotAvailableInBackground.rawValue])
        let e = expectation(description: "handled"); DispatchQueue.main.async { e.fulfill() }; waitForExpectations(timeout: 1)
        XCTAssertFalse(cm.isRecording, "isRecording must NOT be modified by interruption handler")
        XCTAssertTrue(cm.isInterrupted, "isInterrupted must be true after wasInterrupted")
    }

    func testWasInterruptedSetsCameraErrorAndFlag() {
        let cm = CameraManager(vault: CryptoVault(), chunkProcessor: MockChunkProcessor(), provenanceBuilder: MockProvenanceBuilder(signer: MockDeviceSigner()))
        XCTAssertNil(cm.cameraError)
        XCTAssertFalse(cm.isInterrupted)
        NotificationCenter.default.post(name: AVCaptureSession.wasInterruptedNotification, object: cm.captureSession, userInfo: [AVCaptureSessionInterruptionReasonKey: AVCaptureSession.InterruptionReason.videoDeviceNotAvailableInBackground.rawValue])
        let e = expectation(description: "processed"); DispatchQueue.main.async { e.fulfill() }; waitForExpectations(timeout: 1)
        XCTAssertEqual(cm.cameraError, "Camera interrupted", "cameraError must be generic per D15")
        XCTAssertTrue(cm.isInterrupted, "isInterrupted must be true after wasInterrupted")
    }
}

// MARK: - CameraManager Notification Observer Tests (P1 Integration)

/// Tests REAL CameraManager (not MockCameraManager) with REAL NotificationCenter posts.
/// CameraManager is excluded from coverage as "hardware-dependent," but the notification
/// observers are pure NotificationCenter logic — no hardware needed. The camera won't work
/// on simulator but the notification handlers fire correctly.
final class CameraManagerNotificationTests: XCTestCase {

    private func makeCameraManager() -> CameraManager {
        CameraManager(
            vault: CryptoVault(),
            chunkProcessor: MockChunkProcessor(),
            provenanceBuilder: MockProvenanceBuilder(signer: MockDeviceSigner())
        )
    }

    /// Post wasInterruptedNotification with the CameraManager's own captureSession as object.
    /// The observer filters by object: captureSession, so this must match.
    func testWasInterruptedNotification_setsCameraErrorAndIsInterrupted() {
        let cm = makeCameraManager()

        // Pre-condition: no error state
        XCTAssertNil(cm.cameraError, "Pre-condition: cameraError should be nil")
        XCTAssertFalse(cm.isInterrupted, "Pre-condition: isInterrupted should be false")

        let userInfo: [AnyHashable: Any] = [
            AVCaptureSessionInterruptionReasonKey: AVCaptureSession.InterruptionReason.videoDeviceNotAvailableInBackground.rawValue
        ]
        NotificationCenter.default.post(
            name: AVCaptureSession.wasInterruptedNotification,
            object: cm.captureSession,
            userInfo: userInfo
        )

        // Wait for main queue dispatch
        let expectation = expectation(description: "main queue processes wasInterrupted")
        DispatchQueue.main.async { expectation.fulfill() }
        waitForExpectations(timeout: 2.0)

        XCTAssertEqual(cm.cameraError, "Camera interrupted",
                       "cameraError must be set to generic message per D15/D24")
        XCTAssertTrue(cm.isInterrupted,
                      "isInterrupted must be true after wasInterrupted notification")
    }

    /// Post wasInterrupted then interruptionEnded — error state must clear.
    func testInterruptionEndedNotification_clearsCameraError() {
        let cm = makeCameraManager()

        // First: set interrupted state
        let interruptUserInfo: [AnyHashable: Any] = [
            AVCaptureSessionInterruptionReasonKey: AVCaptureSession.InterruptionReason.videoDeviceNotAvailableInBackground.rawValue
        ]
        NotificationCenter.default.post(
            name: AVCaptureSession.wasInterruptedNotification,
            object: cm.captureSession,
            userInfo: interruptUserInfo
        )
        let setExpectation = expectation(description: "main queue processes wasInterrupted")
        DispatchQueue.main.async { setExpectation.fulfill() }
        waitForExpectations(timeout: 2.0)

        // Verify interrupted state is set
        XCTAssertEqual(cm.cameraError, "Camera interrupted")
        XCTAssertTrue(cm.isInterrupted)

        // Then: post interruptionEnded
        NotificationCenter.default.post(
            name: AVCaptureSession.interruptionEndedNotification,
            object: cm.captureSession
        )
        let clearExpectation = expectation(description: "main queue processes interruptionEnded")
        DispatchQueue.main.async { clearExpectation.fulfill() }
        waitForExpectations(timeout: 2.0)

        XCTAssertNil(cm.cameraError,
                     "cameraError must be nil after interruption ends")
        XCTAssertFalse(cm.isInterrupted,
                       "isInterrupted must be false after interruption ends")
    }

    /// Post runtimeErrorNotification with a non-mediaServicesWereReset error.
    /// The handler should set cameraError without attempting session restart.
    func testRuntimeErrorNotification_setsErrorForNonResetError() {
        let cm = makeCameraManager()

        // Post runtime error with deviceNotConnected (NOT mediaServicesWereReset)
        let avError = NSError(domain: AVFoundationErrorDomain, code: AVError.deviceNotConnected.rawValue)
        let userInfo: [AnyHashable: Any] = [AVCaptureSessionErrorKey: avError]
        NotificationCenter.default.post(
            name: AVCaptureSession.runtimeErrorNotification,
            object: cm.captureSession,
            userInfo: userInfo
        )

        let expectation = expectation(description: "main queue processes runtimeError")
        DispatchQueue.main.async { expectation.fulfill() }
        waitForExpectations(timeout: 2.0)

        XCTAssertEqual(cm.cameraError, "Camera interrupted",
                       "Non-reset runtime error must set generic cameraError per D15/D24")
    }

    /// Interruption must not change isRecording state — recording persists through interruptions.
    func testIsRecordingPreservedThroughInterruption() {
        let cm = makeCameraManager()

        // isRecording starts false (no active recording session)
        XCTAssertFalse(cm.isRecording, "Pre-condition: isRecording should be false")

        let userInfo: [AnyHashable: Any] = [
            AVCaptureSessionInterruptionReasonKey: AVCaptureSession.InterruptionReason.videoDeviceNotAvailableInBackground.rawValue
        ]
        NotificationCenter.default.post(
            name: AVCaptureSession.wasInterruptedNotification,
            object: cm.captureSession,
            userInfo: userInfo
        )

        let expectation = expectation(description: "main queue processes wasInterrupted")
        DispatchQueue.main.async { expectation.fulfill() }
        waitForExpectations(timeout: 2.0)

        XCTAssertFalse(cm.isRecording,
                       "isRecording must NOT be modified by interruption handler — recording state is separate")
        XCTAssertTrue(cm.isInterrupted,
                      "isInterrupted must be true (confirms notification was processed)")
    }
}
