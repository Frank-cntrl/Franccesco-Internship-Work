import AVFoundation
import Foundation
import UIKit

@objc public protocol SegmentedRecorderBridgeProtocol: NSObjectProtocol {
    func onSegmentReady(recordingId: String, segmentType: String, index: Int, path: String, bytes: Int)
}

@objcMembers
public class SegmentedRecorder: NSObject {
    public static let shared = SegmentedRecorder()

    private let session = AVCaptureSession()
    private let captureQueue = DispatchQueue(label: "video.bystander.captureQueue")

    private var videoInput: AVCaptureDeviceInput?
    private var audioInput: AVCaptureDeviceInput?
    private var videoOutput: AVCaptureVideoDataOutput?
    private var audioOutput: AVCaptureAudioDataOutput?

    private var assetWriter: AVAssetWriter?
    private var videoWriterInput: AVAssetWriterInput?
    private var audioWriterInput: AVAssetWriterInput?

    private var hasStartedSession = false
    private var segmentIndex: Int = 0
    private var segmentDir: URL?
    private var recordingId: String = ""

    public weak var bridgeDelegate: SegmentedRecorderBridgeProtocol?

    public func getSession() -> AVCaptureSession { return session }

    // MARK: - Configure

    /// Builds the capture session inputs/outputs and starts running.
    /// Idempotent: subsequent calls are no-ops if already configured.
    public func configure(completion: @escaping (Error?) -> Void) {
        captureQueue.async {
            if self.videoInput != nil && self.session.isRunning {
                completion(nil)
                return
            }
            do {
                self.session.beginConfiguration()
                self.session.sessionPreset = .high

                if self.videoInput == nil {
                    guard let videoDevice = AVCaptureDevice.default(
                        .builtInWideAngleCamera, for: .video, position: .back
                    ) else {
                        throw NSError(domain: "SR", code: 1,
                                      userInfo: [NSLocalizedDescriptionKey: "no back camera"])
                    }
                    let input = try AVCaptureDeviceInput(device: videoDevice)
                    if self.session.canAddInput(input) { self.session.addInput(input) }
                    self.videoInput = input
                }

                if self.audioInput == nil {
                    guard let audioDevice = AVCaptureDevice.default(for: .audio) else {
                        throw NSError(domain: "SR", code: 2,
                                      userInfo: [NSLocalizedDescriptionKey: "no microphone"])
                    }
                    let input = try AVCaptureDeviceInput(device: audioDevice)
                    if self.session.canAddInput(input) { self.session.addInput(input) }
                    self.audioInput = input
                }

                if self.videoOutput == nil {
                    let output = AVCaptureVideoDataOutput()
                    output.alwaysDiscardsLateVideoFrames = false
                    output.setSampleBufferDelegate(self, queue: self.captureQueue)
                    if self.session.canAddOutput(output) { self.session.addOutput(output) }
                    if let connection = output.connection(with: .video) {
                        if connection.isVideoOrientationSupported {
                            connection.videoOrientation = .portrait
                        }
                    }
                    self.videoOutput = output
                }

                if self.audioOutput == nil {
                    let output = AVCaptureAudioDataOutput()
                    output.setSampleBufferDelegate(self, queue: self.captureQueue)
                    if self.session.canAddOutput(output) { self.session.addOutput(output) }
                    self.audioOutput = output
                }

                self.session.commitConfiguration()

                if !self.session.isRunning {
                    self.session.startRunning()
                }
                completion(nil)
            } catch {
                self.session.commitConfiguration()
                completion(error)
            }
        }
    }

    public func teardown(completion: @escaping () -> Void) {
        captureQueue.async {
            if self.session.isRunning { self.session.stopRunning() }
            completion()
        }
    }

    // MARK: - Recording

    public func startRecording(
        segmentInterval: Double,
        completion: @escaping (Error?, String?) -> Void
    ) {
        captureQueue.async {
            do {
                if self.assetWriter != nil {
                    throw NSError(domain: "SR", code: 10,
                                  userInfo: [NSLocalizedDescriptionKey: "already recording"])
                }

                self.recordingId = UUID().uuidString
                self.segmentIndex = 0
                self.hasStartedSession = false

                let dir = URL(fileURLWithPath: NSTemporaryDirectory())
                    .appendingPathComponent("streaming")
                    .appendingPathComponent(self.recordingId)
                try FileManager.default.createDirectory(
                    at: dir, withIntermediateDirectories: true
                )
                self.segmentDir = dir

                let writer = try AVAssetWriter(contentType: .mpeg4Movie)
                writer.shouldOptimizeForNetworkUse = true
                writer.outputFileTypeProfile = .mpeg4AppleHLS
                writer.preferredOutputSegmentInterval =
                    CMTime(seconds: segmentInterval, preferredTimescale: 1)
                writer.initialSegmentStartTime = .zero
                writer.delegate = self

                // Portrait dimensions because the capture connection's videoOrientation
                // is .portrait, so frames arriving here are already rotated tor portrait.
                // If we encoded at 1280x720 the encoder would squeeze them into landscape.
                let videoSettings: [String: Any] = [
                    AVVideoCodecKey: AVVideoCodecType.h264,
                    AVVideoWidthKey: 720,
                    AVVideoHeightKey: 1280,
                    AVVideoCompressionPropertiesKey: [
                        AVVideoAverageBitRateKey: 2_500_000,
                        AVVideoMaxKeyFrameIntervalDurationKey: segmentInterval,
                    ],
                ]
                let videoIn = AVAssetWriterInput(mediaType: .video, outputSettings: videoSettings)
                videoIn.expectsMediaDataInRealTime = true
                if writer.canAdd(videoIn) { writer.add(videoIn) }
                self.videoWriterInput = videoIn

                let audioSettings: [String: Any] = [
                    AVFormatIDKey: kAudioFormatMPEG4AAC,
                    AVNumberOfChannelsKey: 1,
                    AVSampleRateKey: 44_100,
                    AVEncoderBitRateKey: 64_000,
                ]
                let audioIn = AVAssetWriterInput(mediaType: .audio, outputSettings: audioSettings)
                audioIn.expectsMediaDataInRealTime = true
                if writer.canAdd(audioIn) { writer.add(audioIn) }
                self.audioWriterInput = audioIn

                self.assetWriter = writer
                if !writer.startWriting() {
                    throw writer.error ?? NSError(domain: "SR", code: 11,
                        userInfo: [NSLocalizedDescriptionKey: "startWriting failed"])
                }

                completion(nil, self.recordingId)
            } catch {
                self.assetWriter = nil
                self.videoWriterInput = nil
                self.audioWriterInput = nil
                completion(error, nil)
            }
        }
    }

    public func stopRecording(completion: @escaping (Error?) -> Void) {
        captureQueue.async {
            guard let writer = self.assetWriter else {
                completion(nil)
                return
            }
            self.videoWriterInput?.markAsFinished()
            self.audioWriterInput?.markAsFinished()
            writer.finishWriting {
                self.captureQueue.async {
                    self.assetWriter = nil
                    self.videoWriterInput = nil
                    self.audioWriterInput = nil
                    self.hasStartedSession = false
                    completion(nil)
                }
            }
        }
    }
}

// MARK: - Sample buffer delegates

extension SegmentedRecorder: AVCaptureVideoDataOutputSampleBufferDelegate,
                              AVCaptureAudioDataOutputSampleBufferDelegate {
    public func captureOutput(
        _ output: AVCaptureOutput,
        didOutput sampleBuffer: CMSampleBuffer,
        from connection: AVCaptureConnection
    ) {
        guard let writer = assetWriter, writer.status == .writing else { return }

        let pts = CMSampleBufferGetPresentationTimeStamp(sampleBuffer)
        if !hasStartedSession {
            // Wait until we have a video sample to anchor the session start.
            if !(output is AVCaptureVideoDataOutput) { return }
            writer.startSession(atSourceTime: pts)
            hasStartedSession = true
        }

        if output is AVCaptureVideoDataOutput {
            if videoWriterInput?.isReadyForMoreMediaData == true {
                videoWriterInput?.append(sampleBuffer)
            }
        } else if output is AVCaptureAudioDataOutput {
            if audioWriterInput?.isReadyForMoreMediaData == true {
                audioWriterInput?.append(sampleBuffer)
            }
        }
    }
}

// MARK: - Asset writer delegate (segmented output)

extension SegmentedRecorder: AVAssetWriterDelegate {
    public func assetWriter(
        _ writer: AVAssetWriter,
        didOutputSegmentData segmentData: Data,
        segmentType: AVAssetSegmentType,
        segmentReport: AVAssetSegmentReport?
    ) {
        guard let dir = segmentDir else { return }

        let isInit = (segmentType == .initialization)
        let filename: String
        let index: Int
        if isInit {
            filename = "init.mp4"
            index = -1
        } else {
            index = segmentIndex
            filename = String(format: "chunk_%06d.m4s", index)
            segmentIndex += 1
        }
        let url = dir.appendingPathComponent(filename)
        do {
            try segmentData.write(to: url)
        } catch {
            return
        }

        bridgeDelegate?.onSegmentReady(
            recordingId: recordingId,
            segmentType: isInit ? "init" : "media",
            index: index,
            path: url.path,
            bytes: segmentData.count
        )
    }
}

// MARK: - Preview view

@objcMembers
public class SegmentedRecorderPreviewView: UIView {
    public override class var layerClass: AnyClass {
        return AVCaptureVideoPreviewLayer.self
    }

    public var previewLayer: AVCaptureVideoPreviewLayer {
        return layer as! AVCaptureVideoPreviewLayer
    }

    public override init(frame: CGRect) {
        super.init(frame: frame)
        commonInit()
    }

    public required init?(coder: NSCoder) {
        super.init(coder: coder)
        commonInit()
    }

    private func commonInit() {
        previewLayer.videoGravity = .resizeAspectFill
        previewLayer.session = SegmentedRecorder.shared.getSession()
    }
}
