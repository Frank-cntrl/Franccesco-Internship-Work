import AVFoundation
import Foundation
import os.log
import UniformTypeIdentifiers

private let log = Logger(subsystem: "witness.video", category: "RecordingSession")

/// Manages a single recording session: AVAssetWriter setup, segment output,
/// and chunk pipeline orchestration.
///
/// Pipeline flow (per segment):
/// 1. AVAssetWriter configured with fMP4 profile and 2-second segment interval
/// 2. `didOutputSegmentData` delegate callback fires per segment
/// 3. Segment data -> ProvenanceBuilder builds provenance metadata
/// 4. ChunkProcessor signs via computeSigningInput() then encrypts (D2/D13/G4/C1/D28)
/// 5. EncryptedChunk accumulated for upload
///
/// On simulator: AVAssetWriter won't produce real segments. Tests use
/// `injectSegmentData(_:)` to feed mock segment data through the pipeline.
final class RecordingSession: NSObject, AVAssetWriterDelegate {

    // MARK: - Properties

    let videoId: String
    let sessionId: String

    /// Rotation transform applied to the video track header (TKHD atom).
    /// Set at recording start from the device orientation. Players read this
    /// to display the video in the correct orientation.
    let videoTransform: CGAffineTransform

    private let chunkProcessor: ChunkProcessorProtocol
    private let provenanceBuilder: ProvenanceBuilderProtocol

    /// Serial queue for all AVAssetWriter mutation (append, markAsFinished).
    /// Apple's VideoSnake pattern (WWDC 2012): eliminates TOCTOU race between
    /// appendVideoSample/appendAudioSample and finishWriting by serializing
    /// all writer operations through a single FIFO queue.
    private let writerQueue = DispatchQueue(label: "org.witness.recording.writer")

    // Lock protects currentChunkIndex, isStopping, isWriting,
    // sessionStarted, initSegmentData, hasReportedWriterFailure,
    // hasReportedNilAssetWriter, hasReportedNilWriterInput, and
    // hasReportedNilAudioWriterInput — all accessed from multiple queues
    // (main thread init, sessionQueue delegate callbacks, caller context).
    private let lock = NSLock()
    private var currentChunkIndex: UInt32 = 0
    private var isStopping = false
    private var isWriting = false
    private var sessionStarted = false
    private var hasReportedWriterFailure = false
    private var hasReportedNilAssetWriter = false
    private var hasReportedNilWriterInput = false
    private var hasReportedNilAudioWriterInput = false

    /// Captured fMP4 initialization segment (ftyp + moov atoms).
    /// Prepended to the first media chunk so playback can reconstruct
    /// a valid container: init + moof/mdat + moof/mdat + ...
    private var initSegmentData: Data?

    /// AVAssetWriter for fMP4 segment output.
    private var assetWriter: AVAssetWriter?
    private(set) var videoWriterInput: AVAssetWriterInput?
    private(set) var audioWriterInput: AVAssetWriterInput?

    /// Segment interval for fMP4 output (2 seconds).
    static let segmentInterval: CMTime = CMTime(seconds: 2.0, preferredTimescale: 600)

    /// Called when a new encrypted chunk is ready. Fires with (encryptedChunk, chunkIndex)
    /// per segment. The callback is the sole consumer — chunks are NOT accumulated in memory.
    /// If nil, chunks are silently discarded (with a log warning).
    var onChunkReady: ((EncryptedChunk, UInt32) -> Void)?

    /// Called when a new chunk has been encrypted. Use to update UI chunk counter.
    var onChunkProcessed: (() -> Void)?

    /// Called when chunk encryption fails. Use to surface errors to UI.
    var onError: ((Error) -> Void)?

    // MARK: - Initialization

    init(
        videoId: String,
        sessionId: String,
        chunkProcessor: ChunkProcessorProtocol,
        provenanceBuilder: ProvenanceBuilderProtocol,
        videoTransform: CGAffineTransform = .identity
    ) {
        self.videoId = videoId
        self.sessionId = sessionId
        self.chunkProcessor = chunkProcessor
        self.provenanceBuilder = provenanceBuilder
        self.videoTransform = videoTransform
        super.init()
        log.info("RecordingSession created: videoId=\(videoId), sessionId=\(sessionId)")
    }

    // MARK: - Writing Lifecycle

    /// Start the asset writer for fMP4 segmented output.
    func startWriting() throws {
        log.info("startWriting called")
        #if targetEnvironment(simulator)
        // Simulator has no camera — tests use injectSegmentData instead.
        log.info("Simulator: skipping AVAssetWriter setup")
        setWriting(true)
        return
        #else
        let writer = AVAssetWriter(contentType: .mpeg4Movie)
        writer.outputFileTypeProfile = .mpeg4AppleHLS
        writer.preferredOutputSegmentInterval = Self.segmentInterval
        writer.initialSegmentStartTime = .zero
        writer.delegate = self
        log.info("AVAssetWriter created: status=\(writer.status.rawValue)")

        let videoSettings: [String: Any] = [
            AVVideoCodecKey: AVVideoCodecType.h264,
            AVVideoWidthKey: NSNumber(value: 1920),
            AVVideoHeightKey: NSNumber(value: 1080),
        ]
        let videoInput = AVAssetWriterInput(mediaType: .video, outputSettings: videoSettings)
        videoInput.expectsMediaDataInRealTime = true
        videoInput.transform = videoTransform
        let t = videoTransform
        log.info("Video transform set: a=\(t.a), b=\(t.b), c=\(t.c), d=\(t.d)")

        guard writer.canAdd(videoInput) else {
            let nsErr = writer.error as NSError?
            log.error("Cannot add video input: status=\(writer.status.rawValue), domain=\(nsErr?.domain ?? "nil"), code=\(nsErr?.code ?? -1)")
            throw CameraError.recordingFailed(reason: "Cannot configure video writer")
        }
        writer.add(videoInput)
        log.info("Video input added, status=\(writer.status.rawValue)")

        let audioSettings: [String: Any] = [
            AVFormatIDKey: NSNumber(value: kAudioFormatMPEG4AAC),
            AVSampleRateKey: NSNumber(value: 44100.0),
            AVNumberOfChannelsKey: NSNumber(value: 2),
            AVEncoderBitRateKey: NSNumber(value: 128_000),
        ]
        let audioInput = AVAssetWriterInput(mediaType: .audio, outputSettings: audioSettings)
        audioInput.expectsMediaDataInRealTime = true

        if writer.canAdd(audioInput) {
            writer.add(audioInput)
            log.info("Audio input added, status=\(writer.status.rawValue)")
        } else {
            let nsErr = writer.error as NSError?
            log.error("Cannot add audio input: status=\(writer.status.rawValue), domain=\(nsErr?.domain ?? "nil"), code=\(nsErr?.code ?? -1)")
        }

        self.assetWriter = writer
        self.videoWriterInput = videoInput
        self.audioWriterInput = audioInput

        guard writer.startWriting() else {
            let nsErr = writer.error as NSError?
            let errorMsg = nsErr?.localizedDescription ?? "Unknown AVAssetWriter error"
            log.error("startWriting FAILED: \(errorMsg)")
            log.error("  domain=\(nsErr?.domain ?? "nil"), code=\(nsErr?.code ?? -1), status=\(writer.status.rawValue)")
            throw CameraError.recordingFailed(reason: errorMsg)
        }
        log.info("AVAssetWriter started, status=\(writer.status.rawValue)")
        setWriting(true)
        #endif
    }

    /// Append a video sample buffer from the capture session.
    ///
    /// Called from CameraManager's captureOutput delegate on sessionQueue.
    /// Fast bail-out via isStopping check under lock, then serializes the
    /// actual append on writerQueue.sync to prevent TOCTOU race with
    /// `finishWriting()` (VideoSnake pattern). Sync dispatch provides
    /// back-pressure: if the writer falls behind, sessionQueue slows down.
    func appendVideoSample(_ sampleBuffer: CMSampleBuffer) {
        // Fast bail-out: check isStopping under lock before dispatching to writerQueue
        lock.lock()
        guard isWriting, !isStopping else {
            lock.unlock()
            return
        }
        let needsSessionStart = !sessionStarted
        if needsSessionStart {
            sessionStarted = true
        }
        lock.unlock()

        guard let writer = assetWriter else {
            if tryMarkNilAssetWriterReported() {
                log.error("assetWriter is nil during active recording — frames are being dropped")
                onError?(CameraError.recordingFailed(reason: "Writer unavailable"))
            }
            return
        }
        guard writer.status == .writing else {
            if writer.status == .failed, tryMarkWriterFailureReported() {
                let msg = writer.error?.localizedDescription ?? "unknown"
                log.error("Writer has failed mid-recording: \(msg)")
                onError?(CameraError.recordingFailed(reason: msg))
            }
            return
        }
        guard let input = videoWriterInput, input.isReadyForMoreMediaData else {
            if videoWriterInput == nil, tryMarkNilWriterInputReported() {
                log.error("videoWriterInput is nil during active recording — frames are being dropped")
                onError?(CameraError.recordingFailed(reason: "Writer input unavailable"))
            }
            return
        }

        // Serialize all writer mutations on writerQueue (FIFO guarantee).
        // Re-check isStopping inside the queue to close the TOCTOU window
        // between the lock bail-out above and this dispatch.
        writerQueue.sync {
            guard !self.isStopping else { return }

            if needsSessionStart {
                let pts = CMSampleBufferGetPresentationTimeStamp(sampleBuffer)
                writer.startSession(atSourceTime: pts)
                log.info("AVAssetWriter session started at PTS=\(pts.seconds)")
            }

            input.append(sampleBuffer)
        }
    }

    /// Append an audio sample buffer from the capture session.
    ///
    /// Called from CameraManager's captureOutput delegate on sessionQueue.
    /// Fast bail-out via isStopping check under lock, then serializes the
    /// actual append on writerQueue.sync (VideoSnake pattern).
    func appendAudioSample(_ sampleBuffer: CMSampleBuffer) {
        lock.lock()
        let canAppend = isWriting && sessionStarted && !isStopping
        lock.unlock()
        guard canAppend else { return }

        guard let input = audioWriterInput, input.isReadyForMoreMediaData else {
            if audioWriterInput == nil, tryMarkNilAudioWriterInputReported() {
                log.warning("audioWriterInput is nil during active recording — audio frames dropped")
                onError?(CameraError.recordingFailed(reason: "Audio writer input unavailable"))
            }
            return
        }

        writerQueue.sync {
            guard !self.isStopping else { return }
            input.append(sampleBuffer)
        }
    }

    /// Finish writing and return the total number of encrypted chunks produced.
    ///
    /// Sets isStopping under lock (blocks new appends from entering writerQueue),
    /// then calls markAsFinished() via writerQueue.sync — FIFO guarantee ensures
    /// all previously dispatched append() blocks complete first. After markAsFinished
    /// returns synchronously, awaits writer.finishWriting() in the async caller
    /// (avoids compiler error of await inside GCD closure).
    func finishWriting() async throws -> Int {
        log.info("finishWriting called")

        // Signal final chunk and stop writing atomically (D13 total field compliance).
        // Must happen before markAsFinished() which triggers the final segment callback.
        stopWritingAndMarkStopping()

        if let writer = assetWriter, writer.status == .writing {
            // Serialize markAsFinished on writerQueue — all pending appends
            // complete first (FIFO guarantee), preventing the append-after-finish crash.
            writerQueue.sync {
                videoWriterInput?.markAsFinished()
                audioWriterInput?.markAsFinished()
            }

            // Await the async finishWriting API outside writerQueue (no await in GCD).
            await writer.finishWriting()

            if writer.status == .failed {
                let errorMsg = writer.error?.localizedDescription ?? "Unknown writer failure"
                log.error("AVAssetWriter finished with failure: \(errorMsg)")
                throw CameraError.recordingFailed(reason: errorMsg)
            }
            log.info("AVAssetWriter finished, status=\(writer.status.rawValue)")
        }

        let count = chunkCount
        log.info("Returning \(count) total chunks")
        return count
    }

    // MARK: - Synchronous Lock Helpers
    //
    // Extracted to avoid NSLock warnings in async context and ensure
    // consistent lock discipline across all access paths.

    private func setWriting(_ value: Bool) {
        lock.lock()
        isWriting = value
        lock.unlock()
    }

    private func stopWritingAndMarkStopping() {
        lock.lock()
        isWriting = false
        isStopping = true
        lock.unlock()
    }

    /// Atomically mark writer failure as reported. Returns true if this call was
    /// the first to report (caller should log and fire onError).
    private func tryMarkWriterFailureReported() -> Bool {
        lock.lock()
        defer { lock.unlock() }
        if hasReportedWriterFailure { return false }
        hasReportedWriterFailure = true
        return true
    }

    /// Atomically mark nil assetWriter as reported. Returns true if this
    /// call was the first (caller should fire onError once).
    private func tryMarkNilAssetWriterReported() -> Bool {
        lock.lock()
        defer { lock.unlock() }
        if hasReportedNilAssetWriter { return false }
        hasReportedNilAssetWriter = true
        return true
    }

    /// Atomically mark nil writer input as reported. Returns true if this
    /// call was the first (caller should fire onError once).
    private func tryMarkNilWriterInputReported() -> Bool {
        lock.lock()
        defer { lock.unlock() }
        if hasReportedNilWriterInput { return false }
        hasReportedNilWriterInput = true
        return true
    }

    /// Atomically mark nil audio writer input as reported. Returns true if this
    /// call was the first (caller should fire onError once).
    private func tryMarkNilAudioWriterInputReported() -> Bool {
        lock.lock()
        defer { lock.unlock() }
        if hasReportedNilAudioWriterInput { return false }
        hasReportedNilAudioWriterInput = true
        return true
    }

    // MARK: - AVAssetWriterDelegate

    func assetWriter(
        _ writer: AVAssetWriter,
        didOutputSegmentData segmentData: Data,
        segmentType: AVAssetSegmentType,
        segmentReport: AVAssetSegmentReport?
    ) {
        log.info("Segment received: type=\(segmentType == .separable ? "separable" : "init"), size=\(segmentData.count) bytes")

        // Capture the init segment (ftyp + moov atoms) — needed for playback.
        guard segmentType == .separable else {
            lock.lock()
            initSegmentData = segmentData
            lock.unlock()
            log.info("Captured initialization segment (\(segmentData.count) bytes)")
            return
        }

        lock.lock()
        let chunkIdx = currentChunkIndex
        let stopping = isStopping
        let initData = initSegmentData
        lock.unlock()

        // Prepend init segment to the first media chunk so the decrypted
        // output reassembles into a valid fMP4 container.
        var videoData = segmentData
        if chunkIdx == 0, let initData = initData {
            var combined = Data(capacity: initData.count + segmentData.count)
            combined.append(initData)
            combined.append(segmentData)
            videoData = combined
            log.info("Prepended init segment to chunk 0 (total \(combined.count) bytes)")
        }

        // When stopping, this is the final segment — set total for D13 compliance.
        let total: UInt32? = stopping ? (chunkIdx + 1) : nil

        do {
            let provenance = provenanceBuilder.buildProvenance(
                sessionId: sessionId,
                chunkIndex: chunkIdx,
                total: total
            )

            let encrypted = try chunkProcessor.processSegment(
                videoData: videoData,
                chunkIndex: chunkIdx,
                videoId: videoId,
                provenance: provenance
            )

            lock.lock()
            currentChunkIndex += 1
            lock.unlock()

            if let callback = onChunkReady {
                callback(encrypted, chunkIdx)
            } else {
                log.warning("onChunkReady is nil — chunk \(chunkIdx) will be discarded")
            }

            log.info("Chunk \(chunkIdx) encrypted successfully\(stopping ? " (final, total=\(chunkIdx + 1))" : "")")
            onChunkProcessed?()
        } catch {
            log.error("Segment encryption failed for chunk \(chunkIdx): \(error.localizedDescription)")
            onError?(error)
        }
    }

    // MARK: - Segment Processing (Test Support)

    /// Process a video segment through the encryption pipeline.
    /// Used by `injectSegmentData` for simulator testing.
    /// Lock-protected for consistency with the AVAssetWriter delegate path.
    /// Silently drops segments after isStopping is set (matching the real
    /// AVAssetWriter path where appendVideoSample bails out on isStopping).
    func processSegmentData(
        _ segmentData: Data,
        signature: Data,
        isLastSegment: Bool
    ) throws {
        lock.lock()
        guard !isStopping else {
            lock.unlock()
            log.info("processSegmentData skipped — session is stopping")
            return
        }
        let chunkIdx = currentChunkIndex
        lock.unlock()

        let total: UInt32? = isLastSegment ? (chunkIdx + 1) : nil

        let provenance = provenanceBuilder.buildProvenance(
            sessionId: sessionId,
            chunkIndex: chunkIdx,
            total: total
        )

        let encrypted = try chunkProcessor.processSegment(
            videoData: segmentData,
            chunkIndex: chunkIdx,
            videoId: videoId,
            provenance: provenance
        )

        lock.lock()
        currentChunkIndex += 1
        lock.unlock()

        if let callback = onChunkReady {
            callback(encrypted, chunkIdx)
        } else {
            log.warning("onChunkReady is nil — chunk \(chunkIdx) will be discarded")
        }
    }

    /// Inject mock segment data for testing on simulator.
    func injectSegmentData(
        _ data: Data,
        signature: Data,
        isLastSegment: Bool = false
    ) throws {
        try processSegmentData(data, signature: signature, isLastSegment: isLastSegment)
    }

    // MARK: - State

    var chunkCount: Int {
        lock.lock()
        defer { lock.unlock() }
        return Int(currentChunkIndex)
    }
}
