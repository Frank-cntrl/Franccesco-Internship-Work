import Foundation
import SwiftUI

/// ViewModel for the video list screen.
///
/// Manages loading videos from the server API and exposing them
/// to the SwiftUI view. Implements the MVVM pattern with ObservableObject.
///
/// Pipeline:
/// 1. Call `loadVideos()` on appear
/// 2. VideoService fetches list from GET /videos
/// 3. Videos sorted by creation date (newest first)
/// 4. Zero-chunk videos are included but marked as non-playable
///
/// SwiftUI iOS 15+ compatible.
final class VideoListViewModel: ObservableObject {

    // MARK: - Published State

    /// All videos from the server, sorted by creation date (newest first).
    @Published var videos: [VideoListItem] = []

    /// Whether a load operation is in progress.
    @Published var isLoading = false

    /// Error message from the last failed operation, or nil on success.
    @Published var errorMessage: String?

    // MARK: - Dependencies

    private let videoService: VideoServiceProtocol
    private let tokenProvider: TokenProviding

    // MARK: - Initialization

    init(videoService: VideoServiceProtocol, tokenProvider: TokenProviding) {
        self.videoService = videoService
        self.tokenProvider = tokenProvider
    }

    // MARK: - Actions

    /// Load videos from the server API.
    ///
    /// Sets `isLoading` to true during the operation.
    /// On success, populates `videos` sorted by date (newest first).
    /// On failure, sets `errorMessage` and clears `videos`.
    @MainActor
    func loadVideos() async {
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }

        do {
            let token = try await tokenProvider.getFreshToken()
            let allVideos = try await videoService.listRecordings(accessToken: token)
            videos = allVideos.sorted { $0.createdAt > $1.createdAt }
        } catch let error as URLError where error.code == .notConnectedToInternet {
            videos = []
            errorMessage = "You're offline. Connect to the internet to see your videos."
        } catch let error as URLError where error.code == .cannotConnectToHost
                    || error.code == .timedOut
                    || error.code == .cannotFindHost {
            videos = []
            errorMessage = "Cannot reach the server. Your videos are safe — try again shortly."
        } catch {
            videos = []
            errorMessage = "Failed to load videos. Please try again."
        }
    }

    /// Refresh the video list (pull-to-refresh).
    @MainActor
    func refresh() async {
        await loadVideos()
    }
}
