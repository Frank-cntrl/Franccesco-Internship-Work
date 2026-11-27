import AVFoundation
import Combine
import Foundation
import UIKit
import os.log

private let log = Logger(subsystem: "witness.video", category: "CameraManager")

/// Manages the AVCaptureSession, camera device selection, and recording orchestration.
///
/// Responsibilities:
/// - AVCaptureSession setup and lifecycle (preview, capture)
/// - Front/back camera toggle
/// - Capture output delegate → feeds sample buffers to RecordingSession
/// - Delegating to RecordingSession for fMP4 segment output
/// - Collecting encrypted chunks from the recording pipeline
final class CameraManager: NSObject, ObservableObject, CameraManagerProtocol, @unchecked Sendable {

    // MARK: - Published State

    @Published private(set) var isRecording = false
    @Published private(set) var currentCameraPosition: AVCaptureDevice.Position = .back
    @Published private(set) var chunkCount: Int = 0
    @Published private(set) var encryptionError: String?
    @Published private(set) var cameraError: String?
    @Published private(set) var isInterrupted = false
    @Published private(set) var audioUnavailable = false

    // MARK: - AVCapture Components

    let captureSession = AVCaptureSession()
    private var videoDeviceInput: AVCaptureDeviceInput?
    private var audioDeviceInput: AVCaptureDeviceInput?
    private var videoDataOutput: AVCaptureVideoDataOutput?
    private var audioDataOutput: AVCaptureAudioDataOutput?

    // MARK: - Recording Pipeline

    private var recordingSession: RecordingSession?
    private let chunkProcessor: ChunkProcessorProtocol
    private let provenanceBuilder: ProvenanceBuilderProtocol
    private let vault: CryptoVault

    // MARK: - Session Queue

    /// Serial queue for capture session operations (Apple-recommended pattern).
    private let sessionQueue = DispatchQueue(label: "org.witness.camera.session")

    /// Counter for dropped frames — accessed only from sessionQueue (delegate callbacks
    /// and dispatched reset in startRecording). Do not read from main thread.
    private var droppedFrameCount: Int = 0

    /// Last known upright device orientation (portrait or landscape, not flat/unknown).
    /// Updated via UIDevice orientation notifications. Used as fallback when the device
    /// is flat (faceUp/faceDown) or orientation is unknown at recording start.
    private var lastUprightOrientation: UIDeviceOrientation = .portrait

    private var orientationObserver: NSObjectProtocol?
    private var interruptionObservers: [NSObjectProtocol] = []

    /// iOS 17+ RotationCoordinator for gravity-based orientation sensing.
    /// Stored as Any? because @available cannot annotate stored properties.
    private var _rotationCoordinator: Any?

    // MARK: - Initialization

    init(
        vault: CryptoVault,
        chunkProcessor: ChunkProcessorProtocol,
        provenanceBuilder: ProvenanceBuilderProtocol
    ) {
        self.vault = vault
        self.chunkProcessor = chunkProcessor
        self.provenanceBuilder = provenanceBuilder
        super.init()

        // Observe orientation changes to track last upright orientation.
        orientationObserver = NotificationCenter.default.addObserver(
            forName: UIDevice.orientationDidChangeNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            let orientation = UIDevice.current.orientation
            if orientation.isPortrait || orientation.isLandscape {
                self?.lastUprightOrientation = orientation
            }
        }

        // Observe AVCaptureSession interruption and recovery notifications.
        // Stored observers are removed in deinit to prevent leaks.
        let wasInterruptedObserver = NotificationCenter.default.addObserver(
            forName: AVCaptureSession.wasInterruptedNotification,
            object: captureSession,
            queue: nil
        ) { [weak self] notification in
            guard let self = self else { return }
            if let reasonValue = notification.userInfo?[AVCaptureSessionInterruptionReasonKey] as? Int,
               let reason = AVCaptureSession.InterruptionReason(rawValue: reasonValue) {
                log.warning("Capture session interrupted: reason=\(reason.rawValue)")
            } else {
                log.warning("Capture session interrupted: unknown reason")
            }
            DispatchQueue.main.async {
                self.cameraError = "Camera interrupted"
                self.isInterrupted = true
            }
        }
        interruptionObservers.append(wasInterruptedObserver)

        let interruptionEndedObserver = NotificationCenter.default.addObserver(
            forName: AVCaptureSession.interruptionEndedNotification,
            object: captureSession,
            queue: nil
        ) { [weak self] _ in
            guard let self = self else { return }
            log.info("Capture session interruption ended — session auto-resumes")
            DispatchQueue.main.async {
                self.cameraError = nil
                self.isInterrupted = false
            }
        }
        interruptionObservers.append(interruptionEndedObserver)

        let runtimeErrorObserver = NotificationCenter.default.addObserver(
            forName: AVCaptureSession.runtimeErrorNotification,
            object: captureSession,
            queue: nil
        ) { [weak self] notification in
            guard let self = self else { return }
            let nsError = notification.userInfo?[AVCaptureSessionErrorKey] as? NSError
            let avErrorCode = nsError.map { AVError.Code(rawValue: $0.code) }
            log.error("Capture session runtime error: \(nsError?.localizedDescription ?? "unknown")")

            if avErrorCode == .mediaServicesWereReset {
                log.info("Media services were reset — attempting session restart")
                self.sessionQueue.async {
                    self.captureSession.startRunning()
                    if self.captureSession.isRunning {
                        log.info("Session restarted after media services reset")
                        DispatchQueue.main.async {
                            self.cameraError = nil
                        }
                    } else {
                        log.error("Session restart failed after media services reset")
                        DispatchQueue.main.async {
                            self.cameraError = "Camera interrupted"
                        }
                    }
                }
            } else {
                DispatchQueue.main.async {
                    self.cameraError = "Camera interrupted"
                }
            }
        }
        interruptionObservers.append(runtimeErrorObserver)

        log.info("CameraManager initialized")
    }

    deinit {
        if let observer = orientationObserver {
            NotificationCenter.default.removeObserver(observer)
        }
        for observer in interruptionObservers {
            NotificationCenter.default.removeObserver(observer)
        }
    }

    // MARK: - CameraManagerProtocol

    func startPreview() async throws {
        let authStatus = AVCaptureDevice.authorizationStatus(for: .video)
        log.info("Camera auth status: \(authStatus.rawValue)")
        guard authStatus == .authorized || authStatus == .notDetermined else {
            log.error("Camera permission denied")
            throw CameraError.permissionDenied
        }

        // Ensure UIDevice reports orientation (required for videoTransformForCurrentOrientation()).
        await MainActor.run {
            if !UIDevice.current.isGeneratingDeviceOrientationNotifications {
                UIDevice.current.beginGeneratingDeviceOrientationNotifications()
            }
        }

        let position = currentCameraPosition
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
            sessionQueue.async { [weak self] in
                guard let self = self else {
                    continuation.resume(throwing: CameraError.recordingFailed(reason: "Deallocated"))
                    return
                }
                do {
                    try self.configureCaptureSession(cameraPosition: position)
                    self.captureSession.startRunning()
                    guard self.captureSession.isRunning else {
                        log.error("Capture session failed to start running")
                        continuation.resume(throwing: CameraError.sessionNotRunning)
                        return
                    }
                    log.info("Capture session running")
                    continuation.resume()
                } catch {
                    continuation.resume(throwing: error)
                }
            }
        }
    }

    /// Idempotent session start: if running, returns immediately; if configured
    /// but stopped, restarts on sessionQueue; if not configured, configures then starts.
    ///
    /// Called by RecordView's `.task` modifier on every tab appearance, replacing
    /// the one-shot `hasSetUpPipeline` guard that prevented camera recovery.
    func ensureSessionRunning() async throws {
        // Ensure UIDevice reports orientation (required for videoTransformForCurrentOrientation()).
        await MainActor.run {
            if !UIDevice.current.isGeneratingDeviceOrientationNotifications {
                UIDevice.current.beginGeneratingDeviceOrientationNotifications()
            }
        }

        let position = currentCameraPosition
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
            sessionQueue.async { [weak self] in
                guard let self = self else {
                    continuation.resume(throwing: CameraError.recordingFailed(reason: "Deallocated"))
                    return
                }
                do {
                    // configureCaptureSession is already idempotent via isSessionConfigured guard
                    try self.configureCaptureSession(cameraPosition: position)
                    if !self.captureSession.isRunning {
                        self.captureSession.startRunning()
                    }
                    guard self.captureSession.isRunning else {
                        log.error("ensureSessionRunning: capture session failed to start")
                        continuation.resume(throwing: CameraError.sessionNotRunning)
                        return
                    }
                    log.info("ensureSessionRunning: capture session running")
                    continuation.resume()
                } catch {
                    log.error("ensureSessionRunning failed: \(error.localizedDescription)")
                    continuation.resume(throwing: error)
                }
            }
        }
    }

    func stopPreview() {
        sessionQueue.async { [weak self] in
            self?.captureSession.stopRunning()
            log.info("Capture session stopped")
        }
    }

    func startRecording(videoId: String, onChunkReady: @escaping (EncryptedChunk, UInt32) -> Void) throws {
        log.info("startRecording called, videoId=\(videoId)")

        // Guard against double-tap race: recordingSession is set synchronously,
        // but isRecording is published async. Check the session directly.
        guard recordingSession == nil else {
            log.warning("startRecording: recording already in progress")
            return
        }

        // Reset dropped frame counter on sessionQueue where it's accessed.
        sessionQueue.async { [weak self] in self?.droppedFrameCount = 0 }

        guard captureSession.isRunning || isSimulatorEnvironment else {
            log.error("Cannot start recording: capture session not running")
            throw CameraError.sessionNotRunning
        }

        let sessionId = UUID().uuidString

        let recording = RecordingSession(
            videoId: videoId,
            sessionId: sessionId,
            chunkProcessor: chunkProcessor,
            provenanceBuilder: provenanceBuilder,
            videoTransform: videoTransformForCurrentOrientation()
        )

        // Wire per-chunk streaming callback from RecordView → UploadManager
        recording.onChunkReady = onChunkReady

        // Wire up chunk count callback for live UI updates
        recording.onChunkProcessed = { [weak self, weak recording] in
            guard let self = self, let recording = recording else { return }
            let count = recording.chunkCount
            log.info("Chunk encrypted: \(count) total")
            DispatchQueue.main.async {
                self.chunkCount = count
            }
        }

        // Surface encryption errors to the UI (generic message to avoid leaking
        // crypto failure modes per D15/D24 — detailed error is in the log).
        recording.onError = { [weak self] error in
            log.error("Chunk encryption error: \(error.localizedDescription)")
            DispatchQueue.main.async {
                self?.encryptionError = "Encryption error"
            }
        }

        self.recordingSession = recording
        self.chunkCount = 0
        self.encryptionError = nil
        self.cameraError = nil

        try recording.startWriting()
        log.info("RecordingSession.startWriting() succeeded")

        DispatchQueue.main.async {
            self.isRecording = true
        }
    }

    func stopRecording() async throws -> Int {
        log.info("stopRecording called")
        guard let recording = recordingSession else {
            log.error("stopRecording: no active recording session")
            throw CameraError.notRecording
        }

        let chunkCount = try await recording.finishWriting()
        log.info("Recording finished: \(chunkCount) chunks")
        self.recordingSession = nil
        await MainActor.run {
            self.isRecording = false
        }
        return chunkCount
    }

    func toggleCamera() {
        let newPosition: AVCaptureDevice.Position = (currentCameraPosition == .back) ? .front : .back
        log.info("Toggling camera to \(newPosition == .back ? "back" : "front")")

        sessionQueue.async { [weak self] in
            guard let self = self else { return }

            // Verify new device exists before modifying the session
            guard let newDevice = self.videoDevice(for: newPosition) else {
                log.error("No video device for \(newPosition == .back ? "back" : "front") position")
                DispatchQueue.main.async { self.cameraError = "Camera not available" }
                return
            }

            let newInput: AVCaptureDeviceInput
            do {
                newInput = try AVCaptureDeviceInput(device: newDevice)
            } catch {
                log.error("Camera toggle failed: \(error.localizedDescription)")
                DispatchQueue.main.async { self.cameraError = "Camera switch failed" }
                return
            }

            self.captureSession.beginConfiguration()
            defer { self.captureSession.commitConfiguration() }

            // Save old input for rollback, then remove from session.
            // Nil the property immediately so rollback uses the saved reference,
            // not a stale self.videoDeviceInput.
            let previousInput = self.videoDeviceInput
            if let currentInput = previousInput {
                self.captureSession.removeInput(currentInput)
                self.videoDeviceInput = nil
            }

            if self.captureSession.canAddInput(newInput) {
                self.captureSession.addInput(newInput)
                self.videoDeviceInput = newInput

                // Update RotationCoordinator for the new device (iOS 17+).
                if #available(iOS 17.0, *) {
                    self._rotationCoordinator = AVCaptureDevice.RotationCoordinator(
                        device: newDevice,
                        previewLayer: nil
                    )
                }

                DispatchQueue.main.async {
                    self.currentCameraPosition = newPosition
                }
            } else {
                // Rollback: re-add saved input reference
                if let oldInput = previousInput, self.captureSession.canAddInput(oldInput) {
                    self.captureSession.addInput(oldInput)
                    self.videoDeviceInput = oldInput
                } else {
                    log.error("Rollback failed — no valid video input")
                    DispatchQueue.main.async { self.cameraError = "Camera switch failed" }
                }
                log.error("Cannot add new video input for \(newPosition == .back ? "back" : "front") camera")
            }
        }
    }

    // MARK: - Private Helpers

    private var isSessionConfigured = false

    /// Configure capture session for video + audio input/output.
    ///
    /// Throws on fatal failures (no video device, no video output).
    /// Audio failures are non-fatal but tracked via `audioUnavailable`.
    /// Sets `isSessionConfigured = true` on success to prevent retry.
    private func configureCaptureSession(cameraPosition: AVCaptureDevice.Position) throws {
        guard !isSessionConfigured else {
            log.info("Capture session already configured, skipping")
            return
        }

        // Validate video device exists before modifying the session.
        guard let videoDevice = videoDevice(for: cameraPosition) else {
            log.error("No video device available")
            throw CameraError.noVideoDevice
        }

        let videoInput = try AVCaptureDeviceInput(device: videoDevice)

        captureSession.beginConfiguration()
        defer { captureSession.commitConfiguration() }

        captureSession.sessionPreset = .high

        // Video input (required)
        guard captureSession.canAddInput(videoInput) else {
            log.error("Cannot add video input to session")
            throw CameraError.noVideoDevice
        }
        captureSession.addInput(videoInput)
        videoDeviceInput = videoInput
        log.info("Video input added: \(videoDevice.localizedName)")

        // Create RotationCoordinator for gravity-based orientation (iOS 17+).
        if #available(iOS 17.0, *) {
            _rotationCoordinator = AVCaptureDevice.RotationCoordinator(
                device: videoDevice,
                previewLayer: nil
            )
            log.info("RotationCoordinator created for \(videoDevice.localizedName)")
        }

        // Audio input (optional — degradation tracked via audioUnavailable)
        var audioAvailable = false
        if let audioDevice = AVCaptureDevice.default(for: .audio) {
            do {
                let audioInput = try AVCaptureDeviceInput(device: audioDevice)
                if captureSession.canAddInput(audioInput) {
                    captureSession.addInput(audioInput)
                    audioDeviceInput = audioInput
                    audioAvailable = true
                    log.info("Audio input added")
                } else {
                    log.error("Cannot add audio input to session")
                }
            } catch {
                log.error("Audio device input creation failed: \(error.localizedDescription)")
            }
        } else {
            log.error("No audio device available")
        }

        // Video data output (required — without it, no frames are delivered)
        let videoOutput = AVCaptureVideoDataOutput()
        videoOutput.alwaysDiscardsLateVideoFrames = true
        videoOutput.setSampleBufferDelegate(self, queue: sessionQueue)
        guard captureSession.canAddOutput(videoOutput) else {
            log.error("Cannot add video data output — recording will not work")
            throw CameraError.recordingFailed(reason: "Cannot configure video output")
        }
        captureSession.addOutput(videoOutput)
        self.videoDataOutput = videoOutput
        log.info("Video data output added")

        // Audio data output (optional — degradation tracked)
        if audioAvailable {
            let audioOutput = AVCaptureAudioDataOutput()
            audioOutput.setSampleBufferDelegate(self, queue: sessionQueue)
            if captureSession.canAddOutput(audioOutput) {
                captureSession.addOutput(audioOutput)
                self.audioDataOutput = audioOutput
                log.info("Audio data output added")
            } else {
                log.error("Cannot add audio data output")
                audioAvailable = false
            }
        }

        if !audioAvailable {
            DispatchQueue.main.async { self.audioUnavailable = true }
        }

        isSessionConfigured = true
        log.info("Capture session configured: \(self.captureSession.inputs.count) inputs, \(self.captureSession.outputs.count) outputs")
    }

    /// Build the CGAffineTransform for the current device orientation.
    /// This transform is written into the MP4 track header (TKHD atom) by
    /// AVAssetWriterInput.transform. Players read it to display correctly.
    ///
    /// The camera sensor is natively landscape (1920x1080). Video dimensions
    /// stay at 1920x1080 — the transform tells the player to rotate for display.
    ///
    /// iOS 17+: Uses AVCaptureDevice.RotationCoordinator which reads the
    /// accelerometer/gravity sensor for accurate orientation even when the
    /// device is flat (faceUp/faceDown).
    ///
    /// iOS 15-16: Falls back to UIDevice.current.orientation with cached
    /// `lastUprightOrientation` for flat-device scenarios.
    private func videoTransformForCurrentOrientation() -> CGAffineTransform {
        if #available(iOS 17.0, *) {
            if let coordinator = _rotationCoordinator as? AVCaptureDevice.RotationCoordinator {
                let degrees = coordinator.videoRotationAngleForHorizonLevelCapture
                let radians = degrees * .pi / 180.0
                log.info("RotationCoordinator: \(degrees)° → \(radians) rad")
                return CGAffineTransform(rotationAngle: radians)
            }
        }

        // Fallback for iOS 15-16 or if coordinator is unavailable.
        var orientation = UIDevice.current.orientation
        if !orientation.isPortrait && !orientation.isLandscape {
            orientation = lastUprightOrientation
            log.info("Device orientation is \(orientation.rawValue), using cached upright: \(self.lastUprightOrientation.rawValue)")
        }
        return transformForOrientation(orientation)
    }

    private func transformForOrientation(_ orientation: UIDeviceOrientation) -> CGAffineTransform {
        switch orientation {
        case .portrait:
            return CGAffineTransform(rotationAngle: .pi / 2)
        case .portraitUpsideDown:
            return CGAffineTransform(rotationAngle: -.pi / 2)
        case .landscapeLeft:
            return .identity
        case .landscapeRight:
            return CGAffineTransform(rotationAngle: .pi)
        default:
            return CGAffineTransform(rotationAngle: .pi / 2)
        }
    }

    private func videoDevice(for position: AVCaptureDevice.Position) -> AVCaptureDevice? {
        AVCaptureDevice.DiscoverySession(
            deviceTypes: [.builtInWideAngleCamera],
            mediaType: .video,
            position: position
        ).devices.first
    }

    /// Detect if running on the iOS Simulator.
    private var isSimulatorEnvironment: Bool {
        #if targetEnvironment(simulator)
        return true
        #else
        return false
        #endif
    }
}

// MARK: - AVCaptureOutput Sample Buffer Delegate

extension CameraManager: AVCaptureVideoDataOutputSampleBufferDelegate, AVCaptureAudioDataOutputSampleBufferDelegate {
    func captureOutput(
        _ output: AVCaptureOutput,
        didOutput sampleBuffer: CMSampleBuffer,
        from connection: AVCaptureConnection
    ) {
        guard let recording = recordingSession else { return }

        if output is AVCaptureVideoDataOutput {
            recording.appendVideoSample(sampleBuffer)
        } else if output is AVCaptureAudioDataOutput {
            recording.appendAudioSample(sampleBuffer)
        }
    }

    func captureOutput(
        _ output: AVCaptureOutput,
        didDrop sampleBuffer: CMSampleBuffer,
        from connection: AVCaptureConnection
    ) {
        dispatchPrecondition(condition: .onQueue(sessionQueue))
        droppedFrameCount += 1
        if droppedFrameCount == 1 || droppedFrameCount % 30 == 0 {
            log.warning("Frame dropped (\(self.droppedFrameCount) total) — encoder may not be keeping up")
        }
    }
}
