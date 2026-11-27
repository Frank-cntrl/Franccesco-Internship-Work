import SwiftUI

/// SwiftUI view that lists the user's recorded videos.
///
/// Displays videos fetched from the server API, sorted by date (newest first).
/// Each row shows the video ID, chunk count, and status.
/// Tapping a row navigates to the video player.
///
/// Empty state is shown when no videos exist.
/// Error state is shown on network failure.
///
/// SwiftUI iOS 15+ compatible.
struct VideoListView: View {

    @StateObject private var viewModel: VideoListViewModel

    let videoService: VideoServiceProtocol
    let tokenProvider: TokenProviding
    let vault: CryptoVault

    init(videoService: VideoServiceProtocol, tokenProvider: TokenProviding, vault: CryptoVault) {
        self.videoService = videoService
        self.tokenProvider = tokenProvider
        self.vault = vault
        _viewModel = StateObject(wrappedValue: VideoListViewModel(
            videoService: videoService,
            tokenProvider: tokenProvider
        ))
    }

    var body: some View {
        NavigationView {
            Group {
                if viewModel.isLoading && viewModel.videos.isEmpty {
                    loadingView
                } else if let errorMessage = viewModel.errorMessage, viewModel.videos.isEmpty {
                    errorView(message: errorMessage)
                } else if viewModel.videos.isEmpty {
                    emptyStateView
                } else {
                    videosList
                }
            }
            .navigationTitle("Videos")
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button(action: {
                        Task {
                            await viewModel.refresh()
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
    }

    // MARK: - Subviews

    private var loadingView: some View {
        VStack(spacing: 16) {
            ProgressView()
                .scaleEffect(1.5)
            Text("Loading videos...")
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
            Text("No videos yet")
                .font(.headline)
            Text("Record evidence video to see it here.")
                .font(.subheadline)
                .foregroundColor(.secondary)
        }
    }

    private var videosList: some View {
        List(viewModel.videos) { video in
            if video.chunkCount > 0, let wrappedKey = video.wrappedVideoKey {
                NavigationLink {
                    VideoPlayerView(
                        videoId: video.id,
                        clientVideoId: video.clientId,
                        wrappedVideoKey: wrappedKey,
                        vault: vault,
                        videoService: videoService,
                        tokenProvider: tokenProvider
                    )
                } label: {
                    VideoListRow(video: video)
                }
            } else {
                VideoListRow(video: video)
                    .foregroundColor(.secondary)
            }
        }
        .refreshable {
            await viewModel.refresh()
        }
    }
}

// MARK: - Video List Row

/// A single row in the video list.
struct VideoListRow: View {
    let video: VideoListItem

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
                    if video.isOwn {
                        Label("Own", systemImage: "person.fill")
                            .font(.caption)
                            .foregroundColor(.blue)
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
                    .foregroundColor(.blue)
                    .font(.title2)
            } else {
                Image(systemName: "exclamationmark.circle")
                    .foregroundColor(.orange)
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
