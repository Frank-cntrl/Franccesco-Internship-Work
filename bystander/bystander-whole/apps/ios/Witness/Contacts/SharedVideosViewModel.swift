import Foundation
import os.log

private let log = Logger(subsystem: "witness.video", category: "SharedVideosViewModel")

/// ViewModel for viewing shared videos from a contact's inbox.
///
/// Fetches the video list using bearer auth (base64url of access_secret),
/// then decrypts and plays individual videos using the contact-wrapped key
/// and the Rust vault's `unwrapContactVideoKey`.
///
/// SwiftUI iOS 15+ compatible. MVVM with ObservableObject.
@MainActor
final class SharedVideosViewModel: ObservableObject {

    // MARK: - Published State

    @Published var videos: [SharedVideo] = []
    @Published var isLoading = false
    @Published var error: String?

    /// Decrypted video data ready for playback, set by `startPlayback(_:)`.
    @Published var playbackData: Data?
    /// Whether a video is currently being downloaded and decrypted.
    @Published var isPlaybackLoading = false
    /// Error message from the last playback attempt.
    @Published var playbackError: String?

    // MARK: - Properties

    let inboxId: String
    let accessSecret: Data
    let sharerName: String

    // MARK: - Dependencies

    private let videoService: VideoServiceProtocol
    private let vault: CryptoVault

    // MARK: - Initialization

    init(
        inboxId: String,
        accessSecret: Data,
        sharerName: String,
        videoService: VideoServiceProtocol,
        vault: CryptoVault
    ) {
        self.inboxId = inboxId
        self.accessSecret = accessSecret
        self.sharerName = sharerName
        self.videoService = videoService
        self.vault = vault
    }

    // MARK: - Actions

    /// Load shared videos from the inbox.
    func loadVideos() async {
        isLoading = true
        error = nil
        defer { isLoading = false }

        do {
            let fetched = try await videoService.fetchSharedVideos(
                inboxId: inboxId,
                accessSecret: accessSecret
            )
            videos = fetched.sorted { $0.createdAt > $1.createdAt }
        } catch let serviceError as VideoServiceError where serviceError == .unauthorized {
            videos = []
            error = "Access denied. The share link may have been revoked."
        } catch {
            log.error("loadVideos failed: \(error.localizedDescription)")
            videos = []
            self.error = "Failed to load shared videos. Please try again."
        }
    }

    /// Start playback of a shared video.
    ///
    /// Downloads and decrypts the video via bearer auth, then stores the
    /// result in `playbackData` for the view to present.
    func startPlayback(_ video: SharedVideo) async {
        isPlaybackLoading = true
        playbackError = nil
        playbackData = nil

        do {
            let data = try await playVideo(video)
            playbackData = data
        } catch {
            log.error("startPlayback failed: \(error.localizedDescription)")
            playbackError = "Unable to play this video. Please try again."
        }

        isPlaybackLoading = false
    }

    /// Clear playback state when dismissing the player.
    func clearPlayback() {
        playbackData = nil
        playbackError = nil
    }

    /// Download and decrypt a shared video, returning the raw video data.
    ///
    /// Uses `unwrapContactVideoKey` to load the contact-wrapped key,
    /// then fetches and decrypts each chunk.
    func playVideo(_ video: SharedVideo) async throws -> Data {
        log.info("playVideo: id=\(video.id), clientId=\(video.clientId ?? "nil"), chunkCount=\(video.chunkCount), wrappedKey=\(video.wrappedKey.count) bytes, inboxId=\(self.inboxId)")

        guard video.chunkCount > 0 else {
            log.error("playVideo: chunkCount is 0 — video not yet complete on server")
            throw PlaybackError.noChunks
        }

        guard !video.wrappedKey.isEmpty else {
            log.error("playVideo: wrappedKey is empty — base64url decode failed or server returned empty key")
            throw PlaybackError.emptyWrappedKey
        }

        // Step 1: Unwrap the contact-wrapped video key into the vault
        do {
            try unwrapContactVideoKey(
                vault: vault,
                wrapped: video.wrappedKey,
                inboxId: inboxId
            )
        } catch {
            log.error("playVideo: unwrapContactVideoKey failed — \(type(of: error)): \(error.localizedDescription)")
            throw error
        }

        // Step 2: Fetch and decrypt each chunk
        // Use clientId for HKDF key derivation (chunks were encrypted with client-generated ID).
        // Fall back to server UUID for legacy videos without client_id.
        let cryptoVideoId = video.clientId ?? video.id
        log.info("playVideo: using cryptoVideoId=\(cryptoVideoId) for HKDF key derivation")

        var reassembledData = Data()
        for i in 0..<video.chunkCount {
            let encryptedData = try await videoService.fetchSharedChunk(
                inboxId: inboxId,
                videoId: video.id,
                chunkIndex: i,
                accessSecret: accessSecret
            )

            let encrypted = EncryptedChunk(data: encryptedData)
            let decrypted = try decryptChunk(
                vault: vault,
                videoId: cryptoVideoId,
                chunkIndex: UInt32(i),
                encrypted: encrypted
            )
            reassembledData.append(decrypted.videoBytes)
        }

        log.info("playVideo: success — \(reassembledData.count) bytes reassembled from \(video.chunkCount) chunks")
        return reassembledData
    }

    /// Errors specific to the playback pipeline (distinct from crypto errors).
    enum PlaybackError: Error, LocalizedError {
        case noChunks
        case emptyWrappedKey

        var errorDescription: String? {
            switch self {
            case .noChunks: return "Video has no chunks — not yet complete on server"
            case .emptyWrappedKey: return "Wrapped key is empty"
            }
        }
    }
}
