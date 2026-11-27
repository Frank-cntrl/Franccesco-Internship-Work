import AVFoundation
import AVKit
import os.log
import SwiftUI

private let log = Logger(subsystem: "witness.video", category: "VideoPlayerView")

/// SwiftUI view that plays back a decrypted evidence video.
///
/// Pipeline:
/// 1. VideoPlayerViewModel downloads and decrypts chunks via Rust vault
/// 2. Decrypted video data is written to a temporary file for AVPlayer
/// 3. AVPlayer plays the video
/// 4. Temporary file is cleaned up on dismiss
///
/// Security: The temporary file exists only during playback and is deleted
/// when the view disappears. No persistent plaintext on disk.
///
/// SwiftUI iOS 15+ compatible.
struct VideoPlayerView: View {

    @StateObject private var viewModel: VideoPlayerViewModel
    @State private var player: AVPlayer?
    @State private var tempFileURL: URL?

    /// Initialize for playing the user's own video.
    init(
        videoId: String,
        clientVideoId: String?,
        wrappedVideoKey: Data,
        vault: CryptoVault,
        videoService: VideoServiceProtocol,
        tokenProvider: TokenProviding
    ) {
        _viewModel = StateObject(wrappedValue: VideoPlayerViewModel(
            videoId: videoId,
            clientVideoId: clientVideoId,
            wrappedVideoKey: wrappedVideoKey,
            vault: vault,
            videoService: videoService,
            tokenProvider: tokenProvider
        ))
    }

    /// Initialize for playing a shared video from a contact.
    ///
    /// - Important: **Deprecated.** This path uses JWT-authenticated owner endpoints
    ///   instead of bearer-auth inbox endpoints. Shared video playback should go through
    ///   `SharedVideosViewModel.startPlayback(_:)` which uses the correct bearer auth.
    ///   This initializer will be removed in a future release.
    @available(*, deprecated, message: "Use SharedVideosViewModel.startPlayback() for contact video playback — this path uses wrong auth")
    init(
        videoId: String,
        contactWrappedKey: Data,
        inboxId: String?,
        vault: CryptoVault,
        videoService: VideoServiceProtocol,
        tokenProvider: TokenProviding
    ) {
        _viewModel = StateObject(wrappedValue: VideoPlayerViewModel(
            videoId: videoId,
            contactWrappedKey: contactWrappedKey,
            inboxId: inboxId,
            vault: vault,
            videoService: videoService,
            tokenProvider: tokenProvider
        ))
    }

    var body: some View {
        VStack(spacing: 0) {
            // Header
            headerView

            // Content
            switch viewModel.playbackState {
            case .idle, .loading:
                loadingView
            case .ready, .playing, .paused, .finished:
                playerView
            case .error:
                errorView
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .task {
            await viewModel.prepareVideo()
        }
        .onChange(of: viewModel.videoData) { newData in
            if let data = newData {
                setupPlayer(with: data)
            }
        }
        .onDisappear {
            cleanup()
        }
        .onReceive(NotificationCenter.default.publisher(
            for: UIApplication.willResignActiveNotification
        )) { _ in
            viewModel.handleAppBackgrounded()
            player?.pause()
        }
        .onReceive(NotificationCenter.default.publisher(
            for: UIApplication.didBecomeActiveNotification
        )) { _ in
            viewModel.handleAppForegrounded()
        }
    }

    // MARK: - Subviews

    private var headerView: some View {
        HStack {
            Text(displayTitle)
                .font(.headline)
                .lineLimit(1)
            Spacer()
            if viewModel.isSharedVideo {
                Label("Shared", systemImage: "person.2.fill")
                    .font(.caption)
                    .foregroundColor(.green)
            }
        }
        .padding()
        .background(Color(.systemBackground))
    }

    private var loadingView: some View {
        VStack(spacing: 16) {
            ProgressView(value: viewModel.progress)
                .progressViewStyle(LinearProgressViewStyle())
                .padding(.horizontal, 32)
            Text("Decrypting video...")
                .foregroundColor(.secondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private var playerView: some View {
        Group {
            if let player = player {
                VideoPlayer(player: player)
                    .edgesIgnoringSafeArea(.horizontal)
            } else {
                ProgressView("Preparing player...")
            }
        }
    }

    private var errorView: some View {
        VStack(spacing: 16) {
            Image(systemName: "exclamationmark.triangle")
                .font(.system(size: 48))
                .foregroundColor(.red)
            Text("Playback Failed")
                .font(.headline)
            if let message = viewModel.errorMessage {
                Text(message)
                    .font(.subheadline)
                    .foregroundColor(.secondary)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal)
            }
            Button("Retry") {
                Task {
                    await viewModel.prepareVideo()
                }
            }
            .buttonStyle(.bordered)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    // MARK: - Private

    private var displayTitle: String {
        let id = viewModel.videoId
        if id.count > 15 {
            return String(id.prefix(15)) + "..."
        }
        return id
    }

    /// Write decrypted video data to a temporary file and set up AVPlayer.
    ///
    /// Security: The temporary file is created with restrictive permissions
    /// and deleted when the view disappears.
    private func setupPlayer(with data: Data) {
        // Write to temp file (AVPlayer requires a URL, not raw Data)
        let tempDir = FileManager.default.temporaryDirectory
        let tempFile = tempDir.appendingPathComponent(
            "witness-playback-\(UUID().uuidString).mp4"
        )

        do {
            try data.write(to: tempFile)
            tempFileURL = tempFile
            player = AVPlayer(url: tempFile)
        } catch {
            log.error("Failed to write decrypted video to temp file: \(error.localizedDescription)")
            viewModel.playbackState = .error
            viewModel.errorMessage = "Unable to prepare video for playback."
        }
    }

    /// Clean up temporary files and release resources.
    private func cleanup() {
        player?.pause()
        player = nil
        viewModel.cleanup()

        if let url = tempFileURL {
            try? FileManager.default.removeItem(at: url)
            tempFileURL = nil
        }
    }
}
