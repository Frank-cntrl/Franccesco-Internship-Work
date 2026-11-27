import AVFoundation
import Foundation

/// Protocol for API client operations.
/// Enables dependency injection for testing.
protocol APIClientProtocol {
    func signup(
        email: String,
        password: String,
        libraryKeyBlob: String?,
        resetTokenHash: String?,
        blobAuthTokenHash: String?,
        signingPublicKey: String?
    ) async throws -> AuthResponse
    func login(email: String, password: String, signingPublicKey: String?) async throws -> AuthResponse
    func refreshToken(refreshToken: String) async throws -> TokenRefreshResponse
    func logout(accessToken: String, refreshToken: String) async throws
    func exchangeBlobAuthToken(blobAuthToken: String, accessToken: String) async throws -> TempTokenResponse
    func getRecoveryBlobs(accessToken: String, tempToken: String) async throws -> RecoveryBlobsResponse
    func registerDeviceKey(signingPublicKey: String, accessToken: String, tempToken: String) async throws
}

/// Default parameter values for APIClientProtocol (protocols can't have defaults).
extension APIClientProtocol {
    func signup(email: String, password: String) async throws -> AuthResponse {
        try await signup(
            email: email,
            password: password,
            libraryKeyBlob: nil,
            resetTokenHash: nil,
            blobAuthTokenHash: nil,
            signingPublicKey: nil
        )
    }

    func login(email: String, password: String) async throws -> AuthResponse {
        try await login(email: email, password: password, signingPublicKey: nil)
    }
}

/// Protocol for Keychain storage operations.
/// Enables dependency injection for testing.
///
/// Contract: All items stored through this protocol must use
/// kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly protection class.
protocol KeychainManagerProtocol {
    func set(_ value: String, forKey key: String) throws
    func get(forKey key: String) throws -> String?
    func setData(_ value: Data, forKey key: String) throws
    func getData(forKey key: String) throws -> Data?
    func delete(forKey key: String) throws
    func deleteAll() throws
}

// MARK: - Camera + Recording Protocols (Task 3.3)

/// Protocol for camera management operations.
/// Enables mocking in tests without requiring camera hardware.
protocol CameraManagerProtocol: AnyObject {
    var isRecording: Bool { get }
    var isInterrupted: Bool { get }
    var currentCameraPosition: AVCaptureDevice.Position { get }
    func startPreview() async throws
    func stopPreview()
    func ensureSessionRunning() async throws
    func startRecording(videoId: String, onChunkReady: @escaping (EncryptedChunk, UInt32) -> Void) throws
    func stopRecording() async throws -> Int
    func toggleCamera()
}

/// Protocol for processing video segments into encrypted chunks.
/// Separates chunk encryption from camera capture for testability.
protocol ChunkProcessorProtocol {
    func processSegment(
        videoData: Data,
        chunkIndex: UInt32,
        videoId: String,
        provenance: ProvenanceInput
    ) throws -> EncryptedChunk
}

/// Protocol for building provenance metadata.
/// Enables injection of test provenance without GPS/device info.
protocol ProvenanceBuilderProtocol {
    func buildProvenance(
        sessionId: String,
        chunkIndex: UInt32,
        total: UInt32?,
        cameraPosition: String?
    ) -> ProvenanceInput
    var signingPublicKey: Data { get }
    var algorithm: String { get }
}

extension ProvenanceBuilderProtocol {
    /// Convenience overload: builds provenance without camera position.
    func buildProvenance(
        sessionId: String,
        chunkIndex: UInt32,
        total: UInt32?
    ) -> ProvenanceInput {
        buildProvenance(sessionId: sessionId, chunkIndex: chunkIndex, total: total, cameraPosition: nil)
    }
}

/// Protocol for device signing operations.
/// Abstracts Secure Enclave P-256 (real device) vs software signing (simulator).
protocol DeviceSignerProtocol {
    func sign(data: Data) throws -> Data
    var publicKey: Data { get }
    var algorithm: String { get }
}

/// Input structure for provenance metadata, matching Rust ProvenanceData fields (D13).
///
/// Field names use snake_case to match the Rust serde serialization format.
/// All fields must be present in the JSON output -- optional fields serialize
/// as JSON `null`, never omitted. This is enforced by a custom `encode(to:)`
/// implementation that uses `encode(_:forKey:)` instead of `encodeIfPresent`.
///
/// Cross-platform contract: Rust `serde` serializes `Option<T>` as `null`.
/// Swift must do the same for interop.
struct ProvenanceInput: Equatable {
    let session_id: String
    let chunk_index: UInt32
    let total: UInt32?
    let os_timestamp: Int64
    let gps_timestamp: Int64?
    let gps_lat: Double?
    let gps_lon: Double?
    let gps_accuracy: Float?
    let gps_altitude: Double?
    let algorithm: String
    let device_public_key: String
    let device_manufacturer: String?
    let device_model: String?
    let os_version: String?
    let camera_position: String?
}

extension ProvenanceInput: Codable {
    enum CodingKeys: String, CodingKey {
        case session_id
        case chunk_index
        case total
        case os_timestamp
        case gps_timestamp
        case gps_lat
        case gps_lon
        case gps_accuracy
        case gps_altitude
        case algorithm
        case device_public_key
        case device_manufacturer
        case device_model
        case os_version
        case camera_position
    }

    /// Custom encoding that writes `null` for nil optionals (D13 cross-platform contract).
    /// Swift's default Codable skips nil fields; Rust serde writes them as null.
    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(session_id, forKey: .session_id)
        try container.encode(chunk_index, forKey: .chunk_index)
        try container.encode(total, forKey: .total)
        try container.encode(os_timestamp, forKey: .os_timestamp)
        try container.encode(gps_timestamp, forKey: .gps_timestamp)
        try container.encode(gps_lat, forKey: .gps_lat)
        try container.encode(gps_lon, forKey: .gps_lon)
        try container.encode(gps_accuracy, forKey: .gps_accuracy)
        try container.encode(gps_altitude, forKey: .gps_altitude)
        try container.encode(algorithm, forKey: .algorithm)
        try container.encode(device_public_key, forKey: .device_public_key)
        try container.encode(device_manufacturer, forKey: .device_manufacturer)
        try container.encode(device_model, forKey: .device_model)
        try container.encode(os_version, forKey: .os_version)
        try container.encode(camera_position, forKey: .camera_position)
    }
}

/// Error types for camera operations.
enum CameraError: Error, Equatable {
    case permissionDenied
    case recordingFailed(reason: String)
    case toggleFailed
    case notRecording
    case sessionNotRunning
    case noVideoDevice
    case interruptionOccurred
}

/// Error types for device signing operations.
enum SigningError: Error {
    case signingFailed
    case noSigningKey
    case secureEnclaveNotAvailable
}
