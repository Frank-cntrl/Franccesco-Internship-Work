import AVKit
import SwiftUI

/// SwiftUI view that lists videos shared from a contact's inbox.
///
/// Displays shared videos fetched via bearer auth (base64url of access_secret).
/// Tapping a video triggers download+decryption via the ViewModel's bearer-auth
/// playback path, then presents the decrypted video in an AVKit player sheet.
///
/// States: loading, empty ("No videos shared yet"), error, and video list.
///
/// SwiftUI iOS 15+ compatible.
struct SharedVideosView: View {

    @StateObject private var viewModel: SharedVideosViewModel

    @State private var player: AVPlayer?
    @State private var tempFileURL: URL?
    @State private var showPlayer = false

    init(
        inboxId: String,
        accessSecret: Data,
        sharerName: String,
        videoService: VideoServiceProtocol,
        tokenProvider: TokenProviding,
        vault: CryptoVault
    ) {
        _viewModel = StateObject(wrappedValue: SharedVideosViewModel(
            inboxId: inboxId,
            accessSecret: accessSecret,
            sharerName: sharerName,
            videoService: videoService,
            vault: vault
        ))
    }

    var body: some View {
        Group {
            if viewModel.isLoading && viewModel.videos.isEmpty {
                loadingView
            } else if let errorMessage = viewModel.error, viewModel.videos.isEmpty {
                errorView(message: errorMessage)
            } else if viewModel.videos.isEmpty {
                emptyStateView
            } else {
                videosList
            }
        }
        .navigationTitle("Shared by \(viewModel.sharerName)")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .navigationBarTrailing) {
                Button(action: {
                    Task {
                        await viewModel.loadVideos()
                    }
                }) {
                    Image(systemName: "arrow.clockwise")
                }
                .disabled(viewModel.isLoading)
            }
        }
        .task {
            await viewModel.loadVideos()
        }
    }

    // MARK: - Subviews

    private var loadingView: some View {
        VStack(spacing: 16) {
            ProgressView()
                .scaleEffect(1.5)
            Text("Loading shared videos...")
                .foregroundColor(.secondary)
        }
    }

    private func errorView(message: String) -> some View {
        VStack(spacing: 16) {
            Image(systemName: "exclamationmark.triangle")
                .font(.system(size: 48))
                .foregroundColor(.orange)
            Text("Failed to load videos")
                .font(.headline)
            Text(message)
                .font(.subheadline)
                .foregroundColor(.secondary)
                .multilineTextAlignment(.center)
                .padding(.horizontal)
            Button("Retry") {
                Task {
                    await viewModel.loadVideos()
                }
            }
            .buttonStyle(.bordered)
        }
    }

    private var emptyStateView: some View {
        VStack(spacing: 16) {
            Image(systemName: "video.slash")
                .font(.system(size: 48))
                .foregroundColor(.secondary)
            Text("No videos shared yet")
                .font(.headline)
            Text("\(viewModel.sharerName) hasn't shared any videos with you yet.")
                .font(.subheadline)
                .foregroundColor(.secondary)
                .multilineTextAlignment(.center)
                .padding(.horizontal)
        }
    }

    private var videosList: some View {
        List(viewModel.videos) { video in
            Button {
                Task {
                    await viewModel.startPlayback(video)
                }
            } label: {
                SharedVideoRow(video: video)
            }
            .disabled(viewModel.isPlaybackLoading || video.chunkCount == 0)
        }
        .refreshable {
            await viewModel.loadVideos()
        }
        .overlay {
            if viewModel.isPlaybackLoading {
                ProgressView("Decrypting video...")
                    .padding()
                    .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 12))
            }
        }
        .onChange(of: viewModel.playbackData) { newData in
            if let data = newData {
                setupPlayer(with: data)
            }
        }
        .sheet(isPresented: $showPlayer, onDismiss: {
            cleanupPlayer()
            viewModel.clearPlayback()
        }) {
            if let player = player {
                VideoPlayer(player: player)
                    .edgesIgnoringSafeArea(.all)
                    .onAppear { player.play() }
            }
        }
        .alert("Playback Failed",
               isPresented: Binding(
                   get: { viewModel.playbackError != nil },
                   set: { if !$0 { viewModel.playbackError = nil } }
               )) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(viewModel.playbackError ?? "")
        }
    }

    // MARK: - Playback Helpers

    /// Write decrypted video data to a temporary file and set up AVPlayer.
    private func setupPlayer(with data: Data) {
        let tempDir = FileManager.default.temporaryDirectory
        let tempFile = tempDir.appendingPathComponent(
            "witness-shared-\(UUID().uuidString).mp4"
        )

        do {
            try data.write(to: tempFile)
            tempFileURL = tempFile
            player = AVPlayer(url: tempFile)
            showPlayer = true
        } catch {
            viewModel.playbackError = "Unable to prepare video for playback."
        }
    }

    /// Clean up temporary file and release player.
    private func cleanupPlayer() {
        player?.pause()
        player = nil
        if let url = tempFileURL {
            try? FileManager.default.removeItem(at: url)
            tempFileURL = nil
        }
    }
}

// MARK: - Shared Video Row

/// A single row in the shared video list.
struct SharedVideoRow: View {
    let video: SharedVideo

    private var isIncomplete: Bool {
        video.status != "complete"
    }

    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 4) {
                Text(displayId)
                    .font(.body)
                    .lineLimit(1)
                HStack(spacing: 8) {
                    Label("\(video.chunkCount) chunks", systemImage: "film")
                        .font(.caption)
                        .foregroundColor(.secondary)
                    if isIncomplete {
                        Label("Uploading\u{2026}", systemImage: "arrow.up.circle")
                            .font(.caption)
                            .foregroundColor(.orange)
                    } else {
                        Label("Shared", systemImage: "person.2.fill")
                            .font(.caption)
                            .foregroundColor(.green)
                    }
                }
                Text(formattedDate)
                    .font(.caption2)
                    .foregroundColor(.secondary)
            }
            Spacer()
            if video.chunkCount > 0 {
                Image(systemName: "play.circle.fill")
                    .foregroundColor(isIncomplete ? .orange : .blue)
                    .font(.title2)
            } else {
                Image(systemName: "clock")
                    .foregroundColor(.secondary)
                    .font(.title2)
            }
        }
        .padding(.vertical, 4)
    }

    private var displayId: String {
        let id = video.id
        if id.count > 20 {
            return String(id.prefix(20)) + "..."
        }
        return id
    }

    private var formattedDate: String {
        let formatter = DateFormatter()
        formatter.dateStyle = .medium
        formatter.timeStyle = .short
        return formatter.string(from: video.createdAt)
    }
}
