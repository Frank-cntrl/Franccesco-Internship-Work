import Foundation
import os.log

private let log = Logger(subsystem: "witness.video", category: "ChunkProcessor")

/// Processes video segments into encrypted chunks via the Rust crypto core.
///
/// Responsibilities:
/// - Serialize provenance metadata to JSON (matching Rust ProvenanceData format)
/// - Call Rust `processChunk()` via UniFFI for AES-256-GCM encryption
/// - Each chunk is encrypted with a key derived from the per-video random key (D28)
///
/// The external signature (from iOS Secure Enclave P-256) is passed through
/// to Rust's `process_chunk(external_signature:)` parameter (D29/G4).
final class ChunkProcessor: ChunkProcessorProtocol {

    private let vault: CryptoVault
    private let signer: DeviceSignerProtocol

    init(vault: CryptoVault, signer: DeviceSignerProtocol) {
        self.vault = vault
        self.signer = signer
    }

    /// Process a video segment into an encrypted chunk.
    ///
    /// Pipeline:
    /// 1. Serialize provenance to JSON bytes
    /// 2. Compute signing input: provenance_json || video_bytes (D13/G4)
    /// 3. Sign with device signer (P-256 Secure Enclave on real device)
    /// 4. Encrypt via Rust processChunk() (D28 — per-video key, AES-256-GCM)
    ///
    /// - Parameters:
    ///   - videoData: Raw video segment bytes (fMP4 segment from AVAssetWriter)
    ///   - chunkIndex: Zero-based index of this chunk in the recording session
    ///   - videoId: Unique identifier for this video/recording
    ///   - provenance: Provenance metadata for this chunk
    /// - Returns: Encrypted chunk ready for upload
    /// - Throws: If signing fails, JSON serialization fails, or Rust encryption fails
    func processSegment(
        videoData: Data,
        chunkIndex: UInt32,
        videoId: String,
        provenance: ProvenanceInput
    ) throws -> EncryptedChunk {
        log.info("[\(chunkIndex)] Processing segment: videoBytes=\(videoData.count)")

        // Step 1: Serialize provenance to JSON
        let provenanceJson = try JSONEncoder().encode(provenance)
        log.info("[\(chunkIndex)] Provenance JSON: \(provenanceJson.count) bytes, algorithm=\(provenance.algorithm), sessionId=\(provenance.session_id)")

        // Step 2: Compute signing input via Rust FFI (D24 — format owned by Rust)
        let signingInput = try computeSigningInput(provenanceJson: provenanceJson, videoBytes: videoData)
        log.info("[\(chunkIndex)] Signing input from Rust FFI: \(signingInput.count) bytes")

        // Step 3: Sign with device signer (P-256 on iOS, D29)
        // This signs PLAINTEXT before encryption (D2/G4)
        let signature = try signer.sign(data: signingInput)
        log.info("[\(chunkIndex)] P-256 signature: \(signature.count) bytes")

        // Step 4: Encrypt via Rust processChunk()
        // External signature is passed to Rust — Rust does NOT re-sign
        let encrypted = try processChunk(
            vault: vault,
            videoId: videoId,
            chunkIndex: chunkIndex,
            videoBytes: videoData,
            externalSignature: signature,
            provenanceJson: provenanceJson
        )
        log.info("[\(chunkIndex)] Rust processChunk returned: \(encrypted.data.count) bytes encrypted (AES-256-GCM)")

        return encrypted
    }
}
