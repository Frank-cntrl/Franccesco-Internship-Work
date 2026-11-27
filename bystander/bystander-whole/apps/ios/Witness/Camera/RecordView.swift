import AVFoundation
import Combine
import os.log
import SwiftUI

private let log = Logger(subsystem: "witness.video", category: "RecordView")

/// SwiftUI view for the recording screen.
///
/// Shows the live camera preview and provides record/stop/toggle controls.
/// Initializes the full crypto pipeline (vault + signer + chunk processor)
/// on appear. Recording produces encrypted chunks via the Rust core.
struct RecordView: View {

    @StateObject private var cameraManager: CameraManager
    @ObservedObject private var uploadManager: UploadManager
    @State private var errorMessage: String?
    @State private var isSettingUp = true
    @State private var currentVideoId: String?
    @State private var isStopping = false

    private let vault: CryptoVault
    private let contactStore: ContactStore?

    init(
        vault: CryptoVault,
        uploadManager: UploadManager,
        deviceSigner: DeviceSignerProtocol,
        contactStore: ContactStore? = nil
    ) {
        self._uploadManager = ObservedObject(wrappedValue: uploadManager)
        self.vault = vault
        self.contactStore = contactStore

        let provenanceBuilder = ProvenanceBuilder(signer: deviceSigner)
        let chunkProcessor = ChunkProcessor(vault: vault, signer: deviceSigner)
        let manager = CameraManager(
            vault: vault,
            chunkProcessor: chunkProcessor,
            provenanceBuilder: provenanceBuilder
        )
        _cameraManager = StateObject(wrappedValue: manager)
    }

    var body: some View {
        ZStack {
            // Camera preview fills the screen
            CameraPreviewView(session: cameraManager.captureSession)
                .ignoresSafeArea()

            // Controls overlay
            VStack {
                // Error banners at top (local errors + encryption pipeline + camera errors)
                VStack(spacing: 4) {
                    ForEach(activeErrors, id: \.self) { error in
                        Text(error)
                            .font(.caption)
                            .foregroundColor(.white)
                            .padding(8)
                            .background(Color.red.opacity(0.8))
                            .cornerRadius(8)
                    }
                }
                .padding(.top, 60)

                if cameraManager.audioUnavailable {
                    Text("Audio unavailable — recording video only")
                        .font(.caption2)
                        .foregroundColor(.white)
                        .padding(6)
                        .background(Color.orange.opacity(0.7))
                        .cornerRadius(6)
                }

                Spacer()

                if isSettingUp {
                    ProgressView("Setting up camera...")
                        .tint(.white)
                        .foregroundColor(.white)
                        .padding()
                        .background(Color.black.opacity(0.6))
                        .cornerRadius(12)
                    Spacer()
                } else {
                    // Bottom controls
                    HStack(spacing: 40) {
                        // Chunk count indicator (live from CameraManager)
                        if cameraManager.isRecording {
                            VStack {
                                Text("\(cameraManager.chunkCount)")
                                    .font(.title3.monospacedDigit())
                                    .foregroundColor(.white)
                                Text("chunks")
                                    .font(.caption2)
                                    .foregroundColor(.white.opacity(0.7))
                            }
                            .frame(width: 60)
                        } else {
                            Spacer().frame(width: 60)
                        }

                        // Record / Stop button
                        Button(action: toggleRecording) {
                            Circle()
                                .fill(cameraManager.isRecording ? Color.red : Color.white)
                                .frame(width: 72, height: 72)
                                .overlay(
                                    RoundedRectangle(cornerRadius: cameraManager.isRecording ? 8 : 36)
                                        .fill(cameraManager.isRecording ? Color.white : Color.red)
                                        .frame(
                                            width: cameraManager.isRecording ? 28 : 60,
                                            height: cameraManager.isRecording ? 28 : 60
                                        )
                                )
                                .overlay(
                                    Circle()
                                        .stroke(Color.white, lineWidth: 3)
                                )
                        }

                        // Toggle camera button
                        Button(action: {
                            cameraManager.toggleCamera()
                        }) {
                            Image(systemName: "camera.rotate")
                                .font(.title2)
                                .foregroundColor(.white)
                                .frame(width: 60, height: 60)
                                .background(Color.black.opacity(0.4))
                                .clipShape(Circle())
                        }
                        .disabled(cameraManager.isRecording)
                    }
                    .padding(.bottom, 40)
                }
            }
        }
        .task {
            await setupPipeline()
        }
        .onDisappear {
            // Release camera resources when leaving tab — UNLESS actively recording.
            // Evidence capture must NEVER be interrupted by navigation.
            // The .task modifier re-fires on return, calling ensureSessionRunning().
            guard !cameraManager.isRecording else { return }
            cameraManager.stopPreview()
        }
        .onReceive(NotificationCenter.default.publisher(for: AVCaptureSession.wasInterruptedNotification).receive(on: DispatchQueue.main)) { _ in
            handleInterruption()
        }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.didEnterBackgroundNotification).receive(on: DispatchQueue.main)) { _ in
            handleInterruption()
        }
    }

    // MARK: - Computed Properties

    /// All active error messages, collected from local state and CameraManager.
    private var activeErrors: [String] {
        [errorMessage, cameraManager.encryptionError, cameraManager.cameraError]
            .compactMap { $0 }
    }

    // MARK: - Actions

    private func setupPipeline() async {
        isSettingUp = true
        log.info("setupPipeline: starting")
        do {
            guard vault.isInitialized() else {
                log.error("setupPipeline: vault not initialized — cannot record")
                errorMessage = "Encryption not ready"
                isSettingUp = false
                return
            }

            // Idempotent: if session already running, returns immediately.
            // Re-fires on every tab return via .task modifier.
            log.info("setupPipeline: ensuring session running")
            try await cameraManager.ensureSessionRunning()
            isSettingUp = false
            log.info("setupPipeline: complete")
        } catch CameraError.permissionDenied {
            log.error("setupPipeline: camera permission denied")
            errorMessage = "Camera access required. Open Settings to grant permission."
            isSettingUp = false
        } catch {
            log.error("setupPipeline failed: \(error.localizedDescription)")
            errorMessage = "Setup failed"
            isSettingUp = false
        }
    }

    private func handleInterruption() {
        guard cameraManager.isRecording else { return }
        log.info("handleInterruption: stopping recording due to system interruption")
        stopRecording()
    }

    private func toggleRecording() {
        if cameraManager.isRecording {
            stopRecording()
        } else {
            startRecording()
        }
    }

    private func startRecording() {
        log.info("startRecording: offline-first start")
        do {
            let clientVideoId = generateClientVideoId()
            let wrappedVideoKey = try generateVideoKey(vault: vault)

            // Wrap video key for active contacts (fail-safe: errors skip individual contacts)
            let activeContacts = contactStore?.getActiveContacts() ?? []
            let contactWrappedKeys = wrapKeysForActiveContacts(vault: vault, contacts: activeContacts)
            log.info("startRecording: wrapped keys for \(contactWrappedKeys.count)/\(activeContacts.count) contacts")

            uploadManager.startVideo(
                clientVideoId: clientVideoId,
                wrappedVideoKey: wrappedVideoKey,
                contactWrappedKeys: contactWrappedKeys.isEmpty ? nil : contactWrappedKeys
            )

            try cameraManager.startRecording(videoId: clientVideoId) { chunk, chunkIndex in
                uploadManager.handleChunk(chunk, videoId: clientVideoId, chunkIndex: Int(chunkIndex))
            }
            currentVideoId = clientVideoId
            errorMessage = nil
            log.info("startRecording: camera started, clientVideoId=\(clientVideoId)")
        } catch {
            log.error("startRecording failed: \(error.localizedDescription)")
            errorMessage = "Recording failed"
        }
    }

    private func stopRecording() {
        // Guard against double-stop race: both wasInterruptedNotification and
        // didEnterBackgroundNotification fire on phone lock, causing concurrent stops.
        guard !isStopping else {
            log.info("stopRecording: already stopping, ignoring duplicate call")
            return
        }
        isStopping = true
        let videoId = currentVideoId
        log.info("stopRecording: stopping")
        Task {
            do {
                let chunkCount = try await cameraManager.stopRecording()
                log.info("stopRecording: done, \(chunkCount) chunks produced")
                errorMessage = nil

                guard let videoId = videoId else {
                    log.error("stopRecording: no videoId")
                    return
                }

                uploadManager.finalizeVideo(clientVideoId: videoId, totalChunks: chunkCount)
                log.info("stopRecording: finalized video \(videoId) with \(chunkCount) chunks")
            } catch {
                log.error("stopRecording failed: \(error.localizedDescription)")
                errorMessage = "Recording could not be saved"
                // Finalize with best-effort chunk count to prevent orphaning.
                // cameraManager.chunkCount reflects chunks produced before the error.
                if let videoId = videoId {
                    let bestEffortCount = cameraManager.chunkCount
                    uploadManager.finalizeVideo(clientVideoId: videoId, totalChunks: bestEffortCount)
                    log.info("stopRecording: error-path finalized video \(videoId) with \(bestEffortCount) chunks")
                }
            }
            currentVideoId = nil
            isStopping = false
        }
    }
}

// MARK: - Contact Key Wrapping

/// Wrap the current video key for each active contact that has a valid X25519 public key.
///
/// Fail-safe: if wrapping fails for one contact (e.g., invalid pubkey), that contact is
/// skipped and an error is logged. Recording NEVER fails because of a contact wrapping error.
///
/// - Parameters:
///   - vault: The initialized CryptoVault with a video key loaded.
///   - contacts: Active contacts to wrap keys for (should already be filtered to active status).
/// - Returns: Array of (inboxId, wrappedKey) tuples for successfully wrapped contacts.
func wrapKeysForActiveContacts(
    vault: CryptoVault,
    contacts: [TrustedContact]
) -> [(inboxId: String, wrappedKey: Data)] {
    var result: [(inboxId: String, wrappedKey: Data)] = []

    for contact in contacts {
        guard let pubkey = contact.x25519Pubkey else {
            log.info("wrapKeysForActiveContacts: skipping contact \(contact.id, privacy: .public) — no pubkey")
            continue
        }

        do {
            let wrappedKey = try wrapCurrentVideoKey(vault: vault, contactPubkey: pubkey)
            result.append((inboxId: contact.inboxId, wrappedKey: wrappedKey))
        } catch {
            log.error("wrapKeysForActiveContacts: failed for contact \(contact.id, privacy: .public) — \(error.localizedDescription, privacy: .public)")
            // Skip this contact — don't block recording
        }
    }

    return result
}

// MARK: - Client Video ID Generation

/// Generate a client-side video ID matching Android format: YYYYMMDD-HHMMSS-XXXX-ZZZ
/// - YYYYMMDD-HHMMSS: current local time
/// - XXXX: 4 random hex characters (collision avoidance)
/// - ZZZ: timezone offset (e.g., -05, +09, +0530 for half-hour zones)
func generateClientVideoId() -> String {
    let now = Date()
    let calendar = Calendar.current
    let components = calendar.dateComponents(
        [.year, .month, .day, .hour, .minute, .second],
        from: now
    )

    let datePart = String(
        format: "%04d%02d%02d-%02d%02d%02d",
        components.year!, components.month!, components.day!,
        components.hour!, components.minute!, components.second!
    )

    // 4 random hex characters
    let randomHex = String(format: "%04x", UInt16.random(in: 0...UInt16.max))

    // Timezone offset: -05, +09, +0530 for half-hour zones
    let secondsFromGMT = TimeZone.current.secondsFromGMT(for: now)
    let totalMinutes = abs(secondsFromGMT) / 60
    let hours = totalMinutes / 60
    let minutes = totalMinutes % 60
    let sign = secondsFromGMT >= 0 ? "+" : "-"
    let tzPart: String
    let hourStr = String(format: "%02d", hours)
    if minutes == 0 {
        tzPart = "\(sign)\(hourStr)"
    } else {
        tzPart = "\(sign)\(hourStr)\(String(format: "%02d", minutes))"
    }

    return "\(datePart)-\(randomHex)-\(tzPart)"
}

// MARK: - Fallback Signer
