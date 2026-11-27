import Foundation

// MARK: - Upload Error Types

/// Errors from upload operations.
enum UploadError: Error, Equatable {
    case networkError(String)
    case serverError(statusCode: Int, message: String)
    case unauthorized
    case chunkNotFound
    case emptyChunk
    case diskFull
    case maxRetriesExceeded
    case cancelled
}

// MARK: - Upload Status

/// Status of a single chunk upload.
/// State machine: pending -> persisted -> uploading -> completed
///                                                  -> failed(retryCount)
///                                                  -> cancelled
enum ChunkUploadStatus: Equatable {
    case pending
    case persisted        // Written to temp file, ready for upload
    case uploading
    case completed
    case failed(retryCount: Int)
    case cancelled
}

// MARK: - Upload Work Item

/// A single chunk upload work item.
struct ChunkUploadItem: Equatable {
    let videoId: String
    let chunkIndex: Int
    let tempFileURL: URL
    let accessToken: String
    var status: ChunkUploadStatus
    var retryCount: Int
    let enqueuedAt: Date
}
