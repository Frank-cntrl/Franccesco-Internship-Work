import CryptoKit
import Foundation

/// Errors thrown by ChunkUploadTask when constructing a URLRequest.
enum ChunkUploadTaskError: Error, Equatable {
    case fileReadFailed(url: URL)
    case signingFailed
}

/// Represents a single chunk upload operation.
/// Constructs the URLRequest and references the temp file for file-based upload.
///
/// Backend endpoint: POST /videos/:videoId/chunks/:chunkIndex
/// Required headers: Authorization, Content-Type, X-Chunk-Hash, X-Chunk-Signature
struct ChunkUploadTask {

    let videoId: String
    let chunkIndex: Int
    let tempFileURL: URL
    let baseURL: URL
    let accessToken: String
    let deviceSigner: DeviceSignerProtocol?

    /// The temp file URL for file-based upload (uploadTask(with:fromFile:)).
    var fileURL: URL { tempFileURL }

    /// Construct the URLRequest for this chunk upload.
    ///
    /// Throws `ChunkUploadTaskError.fileReadFailed` if the temp file cannot be read.
    /// Throws `ChunkUploadTaskError.signingFailed` if the device signer fails to sign.
    ///
    /// Headers:
    /// - Authorization: Bearer <accessToken>
    /// - Content-Type: application/octet-stream
    /// - X-Chunk-Hash: SHA-256 of chunk data, Base64 encoded
    /// - X-Chunk-Signature: P-256 signature of hash bytes (P1363, 64 bytes, Base64)
    func makeURLRequest() throws -> URLRequest {
        let url = baseURL.appendingPathComponent("videos/\(videoId)/chunks/\(chunkIndex)")
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")

        // Read chunk data — failure means evidence file is missing, must not send without hash
        let data: Data
        do {
            data = try Data(contentsOf: tempFileURL)
        } catch {
            throw ChunkUploadTaskError.fileReadFailed(url: tempFileURL)
        }

        let digest = SHA256.hash(data: data)
        let hashData = Data(digest)
        let hashBase64 = hashData.base64EncodedString()
        request.setValue(hashBase64, forHTTPHeaderField: "X-Chunk-Hash")

        // Sign the hash bytes with the device signing key (if present).
        // The backend verifies: verifySignature(hash, signature, public_key).
        if let signer = deviceSigner {
            do {
                let signature = try signer.sign(data: hashData)
                request.setValue(signature.base64EncodedString(), forHTTPHeaderField: "X-Chunk-Signature")
            } catch {
                throw ChunkUploadTaskError.signingFailed
            }
        }

        // Client upload timing header
        let clientTimestamp = Int64(Date().timeIntervalSince1970 * 1000)
        request.setValue("\(clientTimestamp)", forHTTPHeaderField: "X-Client-Upload-Started")

        return request
    }

    /// Legacy computed property for backward compatibility with existing callers.
    /// Falls back to a request without hash/signature if file read or signing fails.
    /// Prefer `makeURLRequest()` for new code — it surfaces errors instead of hiding them.
    var urlRequest: URLRequest {
        if let request = try? makeURLRequest() {
            return request
        }
        // Fallback: construct basic request without hash/signature
        let url = baseURL.appendingPathComponent("videos/\(videoId)/chunks/\(chunkIndex)")
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")
        let clientTimestamp = Int64(Date().timeIntervalSince1970 * 1000)
        request.setValue("\(clientTimestamp)", forHTTPHeaderField: "X-Client-Upload-Started")
        return request
    }
}
