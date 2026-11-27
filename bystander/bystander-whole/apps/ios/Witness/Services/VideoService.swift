import Foundation
import CryptoKit
import os.log

// MARK: - Video Service Protocol

/// Protocol for video-related API operations.
/// Enables dependency injection for testing.
protocol VideoServiceProtocol {
    /// Fetch list of user's own recordings from server.
    func listRecordings(accessToken: String) async throws -> [VideoListItem]

    /// Fetch detailed chunk metadata for a specific video.
    func getVideoDetail(videoId: String, accessToken: String) async throws -> VideoDetail

    /// Download a single encrypted chunk.
    func downloadChunk(videoId: String, chunkIndex: Int, accessToken: String) async throws -> Data

    /// Download all chunks for a video, decrypt them, and return reassembled video data.
    ///
    /// Pipeline (D28):
    /// 1. Load wrapped video key into vault via `loadVideoKey()`
    /// 2. Fetch chunk metadata from server
    /// 3. Download each encrypted chunk
    /// 4. Decrypt each chunk via Rust `decryptChunk()`
    /// 5. Reassemble decrypted video bytes in chunk order
    ///
    /// - Parameter cryptoVideoId: The video ID used during encryption (client-generated ID).
    ///   If nil, falls back to `videoId`. Required when the server UUID differs from the
    ///   client ID used in `processChunk` during recording.
    func downloadAndDecryptVideo(
        videoId: String,
        wrappedVideoKey: Data,
        vault: CryptoVault,
        accessToken: String,
        cryptoVideoId: String?
    ) async throws -> Data

    /// Download and decrypt a shared video from a contact.
    ///
    /// Uses `unwrapContactVideoKey()` to load the contact-wrapped key
    /// instead of `loadVideoKey()` (which is for own videos).
    func downloadAndDecryptSharedVideo(
        videoId: String,
        contactWrappedKey: Data,
        inboxId: String?,
        vault: CryptoVault,
        accessToken: String
    ) async throws -> Data

    /// Create a new video session on the server.
    /// POST /videos — returns server-assigned videoId and upload URL template.
    /// If wrappedVideoKey is provided, it is sent as base64 `wrapped_video_key` in the body.
    func createVideo(clientId: String?, wrappedVideoKey: Data?, accessToken: String) async throws -> CreateVideoResponse

    /// Mark a video as complete after all chunks are uploaded.
    /// POST /videos/:videoId/complete — sends total_chunks only.
    func completeVideo(videoId: String, totalChunks: Int, accessToken: String) async throws

    /// Fetch list of videos shared to an inbox (contact-side).
    /// GET /inboxes/:inbox_id/videos with bearer auth using base64url(accessSecret).
    func fetchSharedVideos(inboxId: String, accessSecret: Data) async throws -> [SharedVideo]

    /// Download a single encrypted chunk from a shared inbox.
    /// GET /inboxes/:inbox_id/videos/:video_id/chunks/:chunk_index with bearer auth.
    func fetchSharedChunk(inboxId: String, videoId: String, chunkIndex: Int, accessSecret: Data) async throws -> Data
}

// MARK: - Models

/// Video list item from the server API.
struct VideoListItem: Equatable, Identifiable {
    let id: String           // Server-assigned video ID
    let clientId: String?    // Client-generated ID for key lookup
    let chunkCount: Int
    let createdAt: Date
    let status: String
    let wrappedVideoKey: Data?  // wrapped_video_key for own videos

    /// Whether this video is from the current user (own) or shared by a contact.
    var isOwn: Bool { wrappedVideoKey != nil }
}

/// Detailed video metadata including chunk info.
struct VideoDetail: Equatable {
    let videoId: String
    let chunkCount: Int
    let chunks: [ChunkInfo]
    let isOwner: Bool
}

/// Individual chunk metadata.
struct ChunkInfo: Equatable {
    let chunkIndex: Int
    let sizeBytes: Int
}

/// Response from POST /videos (create video session).
struct CreateVideoResponse: Equatable {
    let videoId: String
    let uploadUrlTemplate: String
}

/// A video shared to a contact's inbox.
struct SharedVideo: Identifiable, Equatable {
    let id: String          // video_id (server UUID)
    let clientId: String?   // client-generated ID for key derivation
    let wrappedKey: Data    // 92-byte wrapped key for unwrapping
    let createdAt: Date
    let chunkCount: Int     // Actual chunks on server (from chunk_count)
    let status: String      // "uploading" or "complete"
}

/// Errors from video service operations.
enum VideoServiceError: Error, Equatable {
    case unauthorized
    case videoNotFound
    case downloadFailed(chunkIndex: Int)
    case decryptionFailed
    case noChunks
    case networkError(String)
    case invalidWrappedKey
}

// MARK: - Video Service Implementation

/// URLSession-based video service for the Witness backend.
///
/// Implements the playback pipeline:
/// 1. List recordings: GET /videos
/// 2. Get video detail: GET /videos/:videoId
/// 3. Download chunk: GET /videos/:videoId/chunks/:chunkIndex
/// 4. Decrypt via Rust vault
///
/// Security: No plaintext video data is persisted to disk. All decryption
/// happens in memory via the Rust crypto vault (D24, D28).
final class VideoService: VideoServiceProtocol {

    private let baseURL: URL
    private let session: URLSession
    private let deviceSigner: DeviceSignerProtocol?
    private let logger = Logger(subsystem: "witness.video", category: "VideoService")

    init(
        baseURL: URL = URL(string: "https://api.witness.video")!,
        session: URLSession = .shared,
        deviceSigner: DeviceSignerProtocol? = nil
    ) {
        self.baseURL = baseURL
        self.session = session
        self.deviceSigner = deviceSigner
    }

    /// Sign a POST request body with the device signing key (D29).
    /// Sets X-Device-Signature = Base64(sign(SHA256(httpBody))).
    /// Throws on signing failure — callers surface the error rather than sending unsigned requests.
    private func signRequest(_ request: inout URLRequest) throws {
        guard let signer = deviceSigner else {
            logger.warning("signRequest: no deviceSigner configured, request will be unsigned")
            return
        }
        guard request.httpMethod != "GET" else { return }
        let bodyData = request.httpBody ?? Data()
        var sha256 = SHA256()
        sha256.update(data: bodyData)
        let hash = Data(sha256.finalize())
        do {
            let signature = try signer.sign(data: hash)
            request.setValue(signature.base64EncodedString(), forHTTPHeaderField: "X-Device-Signature")
        } catch {
            logger.error("signRequest failed: \(error.localizedDescription)")
            throw error
        }
    }

    // MARK: - API Operations

    func listRecordings(accessToken: String) async throws -> [VideoListItem] {
        let url = baseURL.appendingPathComponent("videos")
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.timeoutInterval = 30

        let (data, response) = try await session.data(for: request)

        guard let httpResponse = response as? HTTPURLResponse else {
            throw VideoServiceError.networkError("Invalid response")
        }

        switch httpResponse.statusCode {
        case 200:
            let decoded = try JSONDecoder().decode(VideosListResponse.self, from: data)
            return decoded.videos.map { video in
                VideoListItem(
                    id: video.id,
                    clientId: video.clientId,
                    chunkCount: video.totalChunks ?? 0,
                    createdAt: Date(timeIntervalSince1970: TimeInterval(video.createdAt) / 1000.0),
                    status: video.status,
                    wrappedVideoKey: video.wrappedVideoKey.flatMap { Data(base64Encoded: $0) }
                )
            }
        case 401:
            throw VideoServiceError.unauthorized
        default:
            throw VideoServiceError.networkError("HTTP \(httpResponse.statusCode)")
        }
    }

    func getVideoDetail(videoId: String, accessToken: String) async throws -> VideoDetail {
        let url = baseURL.appendingPathComponent("videos/\(videoId)")
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.timeoutInterval = 30

        let (data, response) = try await session.data(for: request)

        guard let httpResponse = response as? HTTPURLResponse else {
            throw VideoServiceError.networkError("Invalid response")
        }

        switch httpResponse.statusCode {
        case 200:
            let decoded = try JSONDecoder().decode(VideoDetailServerResponse.self, from: data)
            return VideoDetail(
                videoId: decoded.videoId,
                chunkCount: decoded.totalChunks ?? decoded.chunks.count,
                chunks: decoded.chunks.map { chunk in
                    ChunkInfo(chunkIndex: chunk.chunkIndex, sizeBytes: chunk.sizeBytes)
                },
                isOwner: decoded.isOwner
            )
        case 401:
            throw VideoServiceError.unauthorized
        case 404:
            throw VideoServiceError.videoNotFound
        default:
            throw VideoServiceError.networkError("HTTP \(httpResponse.statusCode)")
        }
    }

    func downloadChunk(videoId: String, chunkIndex: Int, accessToken: String) async throws -> Data {
        let url = baseURL.appendingPathComponent("videos/\(videoId)/chunks/\(chunkIndex)")
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.timeoutInterval = 60

        let (data, response) = try await session.data(for: request)

        guard let httpResponse = response as? HTTPURLResponse else {
            throw VideoServiceError.downloadFailed(chunkIndex: chunkIndex)
        }

        switch httpResponse.statusCode {
        case 200:
            return data
        case 401:
            throw VideoServiceError.unauthorized
        default:
            throw VideoServiceError.downloadFailed(chunkIndex: chunkIndex)
        }
    }

    // MARK: - Shared Inbox Operations

    func fetchSharedVideos(inboxId: String, accessSecret: Data) async throws -> [SharedVideo] {
        let url = baseURL.appendingPathComponent("inboxes/\(inboxId)/videos")
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.setValue("Bearer \(accessSecret.base64urlEncodedString())", forHTTPHeaderField: "Authorization")
        request.timeoutInterval = 30

        let (data, response) = try await session.data(for: request)

        guard let httpResponse = response as? HTTPURLResponse else {
            throw VideoServiceError.networkError("Invalid response")
        }

        switch httpResponse.statusCode {
        case 200:
            let decoded = try JSONDecoder().decode(SharedVideosListResponse.self, from: data)
            return decoded.videos.map { video in
                let date = Date(timeIntervalSince1970: Double(video.createdAt) / 1000.0)
                let wrappedKeyData = Data(base64urlEncoded: video.wrappedKey) ?? Data()
                // Prefer chunk_count (actual server count) over total_chunks (owner-declared)
                let count = video.chunkCount ?? video.totalChunks ?? 0
                return SharedVideo(
                    id: video.videoId,
                    clientId: video.clientId,
                    wrappedKey: wrappedKeyData,
                    createdAt: date,
                    chunkCount: count,
                    status: video.status ?? "complete"
                )
            }
        case 401:
            throw VideoServiceError.unauthorized
        default:
            throw VideoServiceError.networkError("HTTP \(httpResponse.statusCode)")
        }
    }

    func fetchSharedChunk(inboxId: String, videoId: String, chunkIndex: Int, accessSecret: Data) async throws -> Data {
        let url = baseURL.appendingPathComponent("inboxes/\(inboxId)/videos/\(videoId)/chunks/\(chunkIndex)")
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.setValue("Bearer \(accessSecret.base64urlEncodedString())", forHTTPHeaderField: "Authorization")
        request.timeoutInterval = 60

        let (data, response) = try await session.data(for: request)

        guard let httpResponse = response as? HTTPURLResponse else {
            throw VideoServiceError.downloadFailed(chunkIndex: chunkIndex)
        }

        switch httpResponse.statusCode {
        case 200:
            return data
        case 401:
            throw VideoServiceError.unauthorized
        default:
            throw VideoServiceError.downloadFailed(chunkIndex: chunkIndex)
        }
    }

    // MARK: - Video Lifecycle

    func createVideo(clientId: String?, wrappedVideoKey: Data?, accessToken: String) async throws -> CreateVideoResponse {
        let url = baseURL.appendingPathComponent("videos")
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.timeoutInterval = 30

        var bodyDict: [String: Any] = [:]
        if let clientId = clientId {
            bodyDict["client_id"] = clientId
        }
        if let wrappedVideoKey = wrappedVideoKey {
            bodyDict["wrapped_video_key"] = wrappedVideoKey.base64EncodedString()
        }
        // Always serialize a body for POST — ensures signRequest signs actual content
        request.httpBody = try JSONSerialization.data(withJSONObject: bodyDict)
        try signRequest(&request)

        let (data, response) = try await session.data(for: request)

        guard let httpResponse = response as? HTTPURLResponse else {
            throw VideoServiceError.networkError("Invalid response")
        }

        switch httpResponse.statusCode {
        case 201:
            let decoded = try JSONDecoder().decode(CreateVideoServerResponse.self, from: data)
            return CreateVideoResponse(
                videoId: decoded.videoId,
                uploadUrlTemplate: decoded.uploadUrlTemplate
            )
        case 401:
            throw VideoServiceError.unauthorized
        default:
            throw VideoServiceError.networkError("HTTP \(httpResponse.statusCode)")
        }
    }

    func completeVideo(videoId: String, totalChunks: Int, accessToken: String) async throws {
        let url = baseURL.appendingPathComponent("videos/\(videoId)/complete")
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.timeoutInterval = 30

        let body: [String: Any] = [
            "total_chunks": totalChunks
        ]
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        try signRequest(&request)

        let (_, response) = try await session.data(for: request)

        guard let httpResponse = response as? HTTPURLResponse else {
            throw VideoServiceError.networkError("Invalid response")
        }

        switch httpResponse.statusCode {
        case 200:
            return
        case 401:
            throw VideoServiceError.unauthorized
        case 404:
            throw VideoServiceError.videoNotFound
        default:
            throw VideoServiceError.networkError("HTTP \(httpResponse.statusCode)")
        }
    }

    // MARK: - Decrypt Pipeline

    func downloadAndDecryptVideo(
        videoId: String,
        wrappedVideoKey: Data,
        vault: CryptoVault,
        accessToken: String,
        cryptoVideoId: String? = nil
    ) async throws -> Data {
        // Step 1: Load the wrapped video key into the vault (D28)
        do {
            try loadVideoKey(vault: vault, wrappedKey: wrappedVideoKey)
        } catch {
            logger.error("loadVideoKey failed for video \(videoId): \(error)")
            throw VideoServiceError.invalidWrappedKey
        }

        // Step 2: Download and decrypt all chunks
        // API calls use server videoId; decryption uses the client videoId
        // that was used during processChunk (HKDF derives chunk keys from it).
        return try await downloadAndDecryptAllChunks(
            videoId: videoId,
            cryptoVideoId: cryptoVideoId ?? videoId,
            vault: vault,
            accessToken: accessToken
        )
    }

    func downloadAndDecryptSharedVideo(
        videoId: String,
        contactWrappedKey: Data,
        inboxId: String?,
        vault: CryptoVault,
        accessToken: String
    ) async throws -> Data {
        // Step 1: Unwrap the contact-wrapped video key
        do {
            try unwrapContactVideoKey(
                vault: vault,
                wrapped: contactWrappedKey,
                inboxId: inboxId
            )
        } catch {
            logger.error("unwrapContactVideoKey failed for video \(videoId): \(error)")
            throw VideoServiceError.invalidWrappedKey
        }

        // Step 2: Download and decrypt all chunks (same as own videos)
        // Shared videos: cryptoVideoId = server videoId (shared videos are encrypted
        // by the owner using the server-assigned ID — they don't use client IDs)
        return try await downloadAndDecryptAllChunks(
            videoId: videoId,
            cryptoVideoId: videoId,
            vault: vault,
            accessToken: accessToken
        )
    }

    // MARK: - Private Helpers

    /// Download all chunks, decrypt each, and reassemble video bytes.
    ///
    /// - Parameter videoId: Server-assigned UUID for API calls.
    /// - Parameter cryptoVideoId: Video ID used during encryption (client-generated).
    ///   HKDF derives chunk keys from this, so it must match what `processChunk` used.
    private func downloadAndDecryptAllChunks(
        videoId: String,
        cryptoVideoId: String,
        vault: CryptoVault,
        accessToken: String
    ) async throws -> Data {
        // Get chunk metadata (uses server videoId for API)
        let detail = try await getVideoDetail(videoId: videoId, accessToken: accessToken)
        let sortedChunks = detail.chunks.sorted { $0.chunkIndex < $1.chunkIndex }

        guard !sortedChunks.isEmpty else {
            throw VideoServiceError.noChunks
        }

        // Download and decrypt each chunk in order
        var reassembledData = Data()

        for chunkInfo in sortedChunks {
            // Download uses server videoId (API endpoint)
            let encryptedData = try await downloadChunk(
                videoId: videoId,
                chunkIndex: chunkInfo.chunkIndex,
                accessToken: accessToken
            )

            let encrypted = EncryptedChunk(data: encryptedData)

            do {
                // Decrypt uses cryptoVideoId (HKDF context must match processChunk)
                let decrypted = try decryptChunk(
                    vault: vault,
                    videoId: cryptoVideoId,
                    chunkIndex: UInt32(chunkInfo.chunkIndex),
                    encrypted: encrypted
                )
                reassembledData.append(decrypted.videoBytes)
            } catch {
                logger.error("decryptChunk failed for video \(videoId) chunk \(chunkInfo.chunkIndex): \(error)")
                throw VideoServiceError.decryptionFailed
            }
        }

        return reassembledData
    }
}

// MARK: - Server Response Models (Codable)

/// Response from GET /videos endpoint.
private struct VideosListResponse: Codable {
    let videos: [VideoServerItem]
}

/// Server video list item.
private struct VideoServerItem: Codable {
    let id: String
    let clientId: String?
    let status: String
    let totalChunks: Int?
    let createdAt: Int64
    let completedAt: Int64?
    let wrappedVideoKey: String?

    enum CodingKeys: String, CodingKey {
        case id
        case clientId = "client_id"
        case status
        case totalChunks = "total_chunks"
        case createdAt = "created_at"
        case completedAt = "completed_at"
        case wrappedVideoKey = "wrapped_video_key"
    }
}

/// Response from GET /videos/:videoId endpoint.
private struct VideoDetailServerResponse: Codable {
    let videoId: String
    let status: String
    let totalChunks: Int?
    let createdAt: Int64
    let completedAt: Int64?
    let isOwner: Bool
    let chunks: [ChunkServerItem]

    enum CodingKeys: String, CodingKey {
        case videoId = "video_id"
        case status
        case totalChunks = "total_chunks"
        case createdAt = "created_at"
        case completedAt = "completed_at"
        case isOwner = "is_owner"
        case chunks
    }
}

/// Response from POST /videos endpoint.
private struct CreateVideoServerResponse: Codable {
    let videoId: String
    let clientId: String?
    let uploadUrlTemplate: String

    enum CodingKeys: String, CodingKey {
        case videoId = "video_id"
        case clientId = "client_id"
        case uploadUrlTemplate = "upload_url_template"
    }
}

/// Response from GET /inboxes/:inbox_id/videos endpoint (shared videos).
private struct SharedVideosListResponse: Codable {
    let videos: [SharedVideoServerItem]
}

/// Server shared video item.
private struct SharedVideoServerItem: Codable {
    let videoId: String
    let wrappedKey: String
    let createdAt: Int
    let totalChunks: Int?
    let chunkCount: Int?
    let clientId: String?
    let metadataBlob: String?
    let status: String?

    enum CodingKeys: String, CodingKey {
        case videoId = "video_id"
        case wrappedKey = "wrapped_key"
        case createdAt = "created_at"
        case totalChunks = "total_chunks"
        case chunkCount = "chunk_count"
        case clientId = "client_id"
        case metadataBlob = "metadata_blob"
        case status
    }
}

/// Server chunk item.
private struct ChunkServerItem: Codable {
    let chunkIndex: Int
    let sizeBytes: Int
    let uploadedAt: Int64

    enum CodingKeys: String, CodingKey {
        case chunkIndex = "chunk_index"
        case sizeBytes = "size_bytes"
        case uploadedAt = "uploaded_at"
    }
}
