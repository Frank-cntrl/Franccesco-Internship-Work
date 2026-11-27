import AVFoundation
import Foundation
import os.log
import SwiftUI

private let log = Logger(subsystem: "witness.video", category: "VideoPlayerViewModel")

/// Playback state for the video player.
enum PlaybackState: Equatable {
    case idle
    case loading
    case ready
    case playing
    case paused
    case error
    case finished
}

/// ViewModel for the video player screen.
///
/// Manages the full playback pipeline:
/// 1. Load wrapped video key into the Rust vault
/// 2. Download encrypted chunks from server
/// 3. Decrypt chunks via Rust `decryptChunk()`
/// 4. Reassemble decrypted video bytes
/// 5. Provide data to AVPlayer for playback
///
/// For shared videos (from contacts), uses `unwrapContactVideoKey()` instead
/// of `loadVideoKey()`. The pipeline is otherwise identical (D28).
///
/// Security: No plaintext video data is persisted to disk. Decrypted data
/// exists only in memory during playback. When the ViewModel is deallocated,
/// the video data is released.
///
/// SwiftUI iOS 15+ compatible. MVVM with ObservableObject.
final class VideoPlayerViewModel: ObservableObject {

    // MARK: - Published State

    /// Current playback state.
    @Published var playbackState: PlaybackState = .idle

    /// Error message from the last failed operation, or nil on success.
    @Published var errorMessage: String?

    /// Decrypted video data ready for playback.
    /// This is the reassembled plaintext video bytes from all chunks.
    @Published var videoData: Data?

    /// Download/decryption progress (0.0 to 1.0).
    @Published var progress: Double = 0.0

    // MARK: - Properties

    /// The video ID (server-assigned).
    let videoId: String

    /// Whether this is a shared video from a contact.
    let isSharedVideo: Bool

    // MARK: - Dependencies

    private let clientVideoId: String?
    private let wrappedVideoKey: Data
    private let contactWrappedKey: Data?
    private let inboxId: String?
    private let vault: CryptoVault
    private let videoService: VideoServiceProtocol
    private let tokenProvider: TokenProviding

    // MARK: - Initialization (Own Video)

    init(
        videoId: String,
        clientVideoId: String?,
        wrappedVideoKey: Data,
        vault: CryptoVault,
        videoService: VideoServiceProtocol,
        tokenProvider: TokenProviding
    ) {
        self.videoId = videoId
        self.clientVideoId = clientVideoId
        self.wrappedVideoKey = wrappedVideoKey
        self.contactWrappedKey = nil
        self.inboxId = nil
        self.vault = vault
        self.videoService = videoService
        self.tokenProvider = tokenProvider
        self.isSharedVideo = false
    }

    /// Initialize for playing back a shared video from a contact.
    init(
        videoId: String,
        contactWrappedKey: Data,
        inboxId: String?,
        vault: CryptoVault,
        videoService: VideoServiceProtocol,
        tokenProvider: TokenProviding
    ) {
        self.videoId = videoId
        self.clientVideoId = nil  // Shared videos don't use client IDs
        self.wrappedVideoKey = Data()  // Not used for shared videos
        self.contactWrappedKey = contactWrappedKey
        self.inboxId = inboxId
        self.vault = vault
        self.videoService = videoService
        self.tokenProvider = tokenProvider
        self.isSharedVideo = true
    }

    // MARK: - Actions

    /// Prepare the video for playback.
    ///
    /// Downloads all chunks, decrypts them, and reassembles the video data.
    /// Updates `playbackState` as the operation progresses.
    @MainActor
    func prepareVideo() async {
        playbackState = .loading
        errorMessage = nil
        progress = 0.0

        do {
            let token = try await tokenProvider.getFreshToken()
            let data: Data
            if let contactKey = contactWrappedKey {
                // Shared video: unwrap contact-wrapped key
                data = try await videoService.downloadAndDecryptSharedVideo(
                    videoId: videoId,
                    contactWrappedKey: contactKey,
                    inboxId: inboxId,
                    vault: vault,
                    accessToken: token
                )
            } else {
                // Own video: load wrapped video key
                // cryptoVideoId = clientVideoId because processChunk used the client ID
                // for HKDF chunk key derivation during recording
                data = try await videoService.downloadAndDecryptVideo(
                    videoId: videoId,
                    wrappedVideoKey: wrappedVideoKey,
                    vault: vault,
                    accessToken: token,
                    cryptoVideoId: clientVideoId
                )
            }

            videoData = data
            playbackState = .ready
            progress = 1.0
        } catch {
            log.error("prepareVideo failed: \(error.localizedDescription)")
            playbackState = .error
            errorMessage = "Unable to play this video. Please try again."
        }
    }

    /// Handle the app being backgrounded.
    ///
    /// Pauses playback if currently playing.
    func handleAppBackgrounded() {
        if playbackState == .playing {
            playbackState = .paused
        }
    }

    /// Handle the app being foregrounded.
    ///
    /// Does not auto-play; the user must tap play.
    func handleAppForegrounded() {
        // No-op: don't auto-resume. User taps play.
    }

    /// Clean up resources when the view is dismissed.
    func cleanup() {
        videoData = nil
    }
}
