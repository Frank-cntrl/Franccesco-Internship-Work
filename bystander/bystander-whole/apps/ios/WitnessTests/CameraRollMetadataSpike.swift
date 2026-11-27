// CameraRollMetadataSpike.swift
// Spike: What metadata survives a Camera Roll round-trip?
//
// Run manually:
//   xcodebuild test \
//     -project Witness.xcodeproj \
//     -scheme Witness \
//     -destination 'platform=iOS Simulator,name=iPhone 16' \
//     -only-testing:WitnessTests/CameraRollMetadataSpike/testMetadataRoundTrip_MOV
//
// This is exploratory — prints a report, no assertions.

import XCTest
import AVFoundation
import Photos
import CoreMedia

final class CameraRollMetadataSpike: XCTestCase {

    // MARK: - Constants

    private let provenanceValue = "witness-spike-test-provenance-12345"
    private let customUdtaKey = "WitnessProvenance"
    private let mdtaKey = "com.witness.provenance"
    private let trailingMarker = Data("<<WITNESS_TRAILING_MARKER>>".utf8)

    // MARK: - Main Tests

    /// Round-trip test with .mov (QuickTime) container
    func testMetadataRoundTrip_MOV() async throws {
        try await runRoundTrip(fileType: .mov, ext: "mov")
    }

    /// Round-trip test with .mp4 container
    func testMetadataRoundTrip_MP4() async throws {
        try await runRoundTrip(fileType: .mp4, ext: "mp4")
    }

    // MARK: - Round-Trip Pipeline

    private func runRoundTrip(fileType: AVFileType, ext: String) async throws {
        // Check Photos permission — skip if denied
        let status = await PHPhotoLibrary.requestAuthorization(for: .readWrite)
        try XCTSkipIf(
            status != .authorized,
            "Photos permission not granted (status=\(status.rawValue)). Grant in Settings > Privacy > Photos."
        )

        print("\n" + String(repeating: "=", count: 70))
        print("CAMERA ROLL METADATA SPIKE — .\(ext) container")
        print(String(repeating: "=", count: 70))

        // 1. Create test video with all metadata variants
        let sourceURL = try createTestVideo(fileType: fileType, ext: ext)
        defer { try? FileManager.default.removeItem(at: sourceURL) }

        // 2. Extract "before" metadata
        let beforeMeta = try await extractMetadata(from: sourceURL)
        let beforeTrailing = hasTrailingMarker(at: sourceURL)

        print("\n--- BEFORE (source file) ---")
        printMetadata(beforeMeta, trailing: beforeTrailing)

        // 3. Save to Camera Roll
        let identifier = try await saveToPhotos(url: sourceURL)
        print("\nSaved to Photos: \(identifier)")

        // 4. Read back raw bytes
        let readBackURL = try await readBackFromPhotos(identifier: identifier)
        defer { try? FileManager.default.removeItem(at: readBackURL) }

        // 5. Extract "after" metadata
        let afterMeta = try await extractMetadata(from: readBackURL)
        let afterTrailing = hasTrailingMarker(at: readBackURL)

        print("\n--- AFTER (read back from Camera Roll) ---")
        printMetadata(afterMeta, trailing: afterTrailing)

        // 6. Print diff report
        printDiffReport(before: beforeMeta, after: afterMeta,
                        beforeTrailing: beforeTrailing, afterTrailing: afterTrailing,
                        ext: ext)

        // 7. Cleanup — delete from Photos
        let assetToDelete = PHAsset.fetchAssets(withLocalIdentifiers: [identifier], options: nil)
        if assetToDelete.count > 0 {
            try? await PHPhotoLibrary.shared().performChanges {
                PHAssetChangeRequest.deleteAssets(assetToDelete)
            }
            print("\nCleaned up Photos asset.")
        }
    }

    // MARK: - 1. Create Test Video

    private func createTestVideo(fileType: AVFileType, ext: String) throws -> URL {
        let outputURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("spike-metadata-test.\(ext)")
        try? FileManager.default.removeItem(at: outputURL)

        let writer = try AVAssetWriter(outputURL: outputURL, fileType: fileType)

        // Video track — 1 second of black frames at 30fps
        let videoSettings: [String: Any] = [
            AVVideoCodecKey: AVVideoCodecType.h264,
            AVVideoWidthKey: 320,
            AVVideoHeightKey: 240,
        ]
        let videoInput = AVAssetWriterInput(mediaType: .video, outputSettings: videoSettings)
        let adaptor = AVAssetWriterInputPixelBufferAdaptor(
            assetWriterInput: videoInput,
            sourcePixelBufferAttributes: [
                kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
                kCVPixelBufferWidthKey as String: 320,
                kCVPixelBufferHeightKey as String: 240,
            ]
        )
        writer.add(videoInput)

        // --- Metadata: Standard QuickTime items ---
        // Creation date
        let creationDateItem = AVMutableMetadataItem()
        creationDateItem.keySpace = .quickTimeMetadata
        creationDateItem.key = AVMetadataKey.quickTimeMetadataKeyCreationDate as NSString
        creationDateItem.value = "2026-03-03T12:00:00Z" as NSString

        // Camera model (custom, simulating ©mod)
        let modelItem = AVMutableMetadataItem()
        modelItem.keySpace = .quickTimeUserData
        modelItem.key = AVMetadataKey.quickTimeUserDataKeyModel as NSString
        modelItem.value = "WitnessSpike/1.0" as NSString

        // GPS location (©xyz)
        let locationItem = AVMutableMetadataItem()
        locationItem.keySpace = .quickTimeUserData
        locationItem.key = AVMetadataKey.quickTimeUserDataKeyLocationISO6709 as NSString
        locationItem.value = "+40.7128-074.0060/" as NSString

        // --- Metadata: Custom udta atom (WitnessProvenance) ---
        let udtaItem = AVMutableMetadataItem()
        udtaItem.keySpace = .quickTimeUserData
        // Use a 4-char tag for user data atom
        udtaItem.key = "©wit" as NSString
        udtaItem.value = provenanceValue as NSString

        // --- Metadata: mdta key-value (com.witness.provenance) ---
        let mdtaItem = AVMutableMetadataItem()
        mdtaItem.keySpace = .quickTimeMetadata
        mdtaItem.key = mdtaKey as NSString
        mdtaItem.value = provenanceValue as NSString

        writer.metadata = [creationDateItem, modelItem, locationItem, udtaItem, mdtaItem]

        // --- Timed metadata track ---
        let timedMetadataInput = createTimedMetadataInput()
        if let timedInput = timedMetadataInput {
            writer.add(timedInput)
        }

        // Write frames
        writer.startWriting()
        writer.startSession(atSourceTime: .zero)

        let blackPixelBuffer = createBlackPixelBuffer(width: 320, height: 240)

        for frame in 0..<30 {
            let time = CMTime(value: CMTimeValue(frame), timescale: 30)
            while !videoInput.isReadyForMoreMediaData {
                Thread.sleep(forTimeInterval: 0.01)
            }
            adaptor.append(blackPixelBuffer, withPresentationTime: time)
        }

        // Write timed metadata sample
        if let timedInput = timedMetadataInput {
            while !timedInput.isReadyForMoreMediaData {
                Thread.sleep(forTimeInterval: 0.01)
            }
            let metadataSample = createTimedMetadataSample()
            timedInput.append(metadataSample)
        }

        videoInput.markAsFinished()
        timedMetadataInput?.markAsFinished()

        let expectation = XCTestExpectation(description: "Writer finish")
        writer.finishWriting {
            expectation.fulfill()
        }
        wait(for: [expectation], timeout: 10)

        guard writer.status == .completed else {
            throw NSError(domain: "Spike", code: 1,
                          userInfo: [NSLocalizedDescriptionKey: "Writer failed: \(writer.error?.localizedDescription ?? "unknown")"])
        }

        // --- Append trailing bytes after mdat ---
        let handle = try FileHandle(forWritingTo: outputURL)
        handle.seekToEndOfFile()
        handle.write(trailingMarker)
        handle.closeFile()

        let fileSize = try FileManager.default.attributesOfItem(atPath: outputURL.path)[.size] as? Int ?? 0
        print("Created test file: \(outputURL.lastPathComponent) (\(fileSize) bytes)")

        return outputURL
    }

    // MARK: - 2. Save to Photos

    private func saveToPhotos(url: URL) async throws -> String {
        var localIdentifier: String?

        try await PHPhotoLibrary.shared().performChanges {
            let request = PHAssetCreationRequest.forAsset()
            request.addResource(with: .video, fileURL: url, options: nil)
            localIdentifier = request.placeholderForCreatedAsset?.localIdentifier
        }

        guard let id = localIdentifier else {
            throw NSError(domain: "Spike", code: 2, userInfo: [NSLocalizedDescriptionKey: "No asset identifier returned"])
        }

        return id
    }

    // MARK: - 3. Read Back from Photos

    private func readBackFromPhotos(identifier: String) async throws -> URL {
        let assets = PHAsset.fetchAssets(withLocalIdentifiers: [identifier], options: nil)
        guard let asset = assets.firstObject else {
            throw NSError(domain: "Spike", code: 3, userInfo: [NSLocalizedDescriptionKey: "Asset not found: \(identifier)"])
        }

        let resources = PHAssetResource.assetResources(for: asset)
        guard let videoResource = resources.first(where: { $0.type == .video }) else {
            throw NSError(domain: "Spike", code: 4, userInfo: [NSLocalizedDescriptionKey: "No video resource found. Resources: \(resources.map { "\($0.type.rawValue):\($0.originalFilename)" })"])
        }

        print("Resource type: \(videoResource.type.rawValue), filename: \(videoResource.originalFilename), UTI: \(videoResource.uniformTypeIdentifier)")

        let destURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("spike-readback-\(UUID().uuidString).\(videoResource.originalFilename.split(separator: ".").last ?? "mov")")

        let manager = PHAssetResourceManager.default()
        let options = PHAssetResourceRequestOptions()
        options.isNetworkAccessAllowed = false

        return try await withCheckedThrowingContinuation { continuation in
            manager.writeData(for: videoResource, toFile: destURL, options: options) { error in
                if let error = error {
                    continuation.resume(throwing: error)
                } else {
                    continuation.resume(returning: destURL)
                }
            }
        }
    }

    // MARK: - 4. Extract Metadata

    private func extractMetadata(from url: URL) async throws -> [String: String] {
        var result: [String: String] = [:]

        let asset = AVURLAsset(url: url)
        let metadata = try await asset.load(.metadata)

        for item in metadata {
            let key = item.keySpace.map { "\($0.rawValue)/" } ?? ""
            let keyName = item.key.map { "\($0)" } ?? "unknown"
            let value = try? await item.load(.value)
            result["\(key)\(keyName)"] = value.map { "\($0)" } ?? "<nil>"
        }

        // Check for timed metadata tracks
        let tracks = try await asset.loadTracks(withMediaType: .metadata)
        if !tracks.isEmpty {
            result["_timedMetadataTrackCount"] = "\(tracks.count)"
            for (i, track) in tracks.enumerated() {
                let formatDescriptions = try await track.load(.formatDescriptions)
                result["_timedMetadataTrack\(i)_formats"] = "\(formatDescriptions.count)"

                // Try to read the metadata samples
                if let reader = try? AVAssetReader(asset: asset) {
                    let output = AVAssetReaderTrackOutput(track: track, outputSettings: nil)
                    reader.add(output)
                    reader.startReading()
                    var sampleCount = 0
                    while let sampleBuffer = output.copyNextSampleBuffer() {
                        sampleCount += 1
                        // Try to extract the data from the sample buffer
                        if let dataBuffer = CMSampleBufferGetDataBuffer(sampleBuffer) {
                            var length: Int = 0
                            var pointer: UnsafeMutablePointer<Int8>?
                            CMBlockBufferGetDataPointer(dataBuffer, atOffset: 0, lengthAtOffsetOut: nil, totalLengthOut: &length, dataPointerOut: &pointer)
                            if let pointer = pointer, length > 0 {
                                let data = Data(bytes: pointer, count: length)
                                if let str = String(data: data, encoding: .utf8) {
                                    result["_timedMetadataTrack\(i)_sample\(sampleCount)"] = str
                                } else {
                                    result["_timedMetadataTrack\(i)_sample\(sampleCount)"] = "<binary: \(length) bytes>"
                                }
                            }
                        }
                    }
                    result["_timedMetadataTrack\(i)_sampleCount"] = "\(sampleCount)"
                }
            }
        } else {
            result["_timedMetadataTrackCount"] = "0"
        }

        // File size
        if let attrs = try? FileManager.default.attributesOfItem(atPath: url.path),
           let size = attrs[.size] as? Int {
            result["_fileSize"] = "\(size)"
        }

        return result
    }

    // MARK: - Trailing Marker Check

    private func hasTrailingMarker(at url: URL) -> Bool {
        guard let data = try? Data(contentsOf: url) else { return false }
        guard data.count >= trailingMarker.count else { return false }
        return data.suffix(trailingMarker.count) == trailingMarker
    }

    // MARK: - Report Printing

    private func printMetadata(_ meta: [String: String], trailing: Bool) {
        for (key, value) in meta.sorted(by: { $0.key < $1.key }) {
            let truncated = value.count > 80 ? String(value.prefix(80)) + "..." : value
            print("  \(key): \(truncated)")
        }
        print("  _trailingMarker: \(trailing ? "PRESENT" : "ABSENT")")
    }

    private func printDiffReport(before: [String: String], after: [String: String],
                                 beforeTrailing: Bool, afterTrailing: Bool,
                                 ext: String) {
        print("\n" + String(repeating: "=", count: 70))
        print("DIFF REPORT — .\(ext)")
        print(String(repeating: "=", count: 70))
        printRow("Field", "Status", "Details")
        print(String(repeating: "-", count: 70))

        // Categorize known fields
        let categories: [(String, String, (String) -> Bool)] = [
            ("Standard: Creation date",       "creationDate",     { $0.contains("creationDate") || $0.contains("CreationDate") }),
            ("Standard: Camera model",        "model",            { $0.contains("model") || $0.contains("Model") }),
            ("Standard: GPS location",        "location",         { $0.contains("location") || $0.contains("Location") || $0.contains("6709") }),
            ("Custom: udta ©wit",             "©wit",             { $0.contains("©wit") }),
            ("Custom: mdta provenance",       "witness",          { $0.contains("witness") }),
            ("Timed metadata: track count",   "trackCount",       { $0 == "_timedMetadataTrackCount" }),
            ("Timed metadata: samples",       "sample",           { $0.contains("sample") && $0.contains("timed") }),
        ]

        for (label, _, matcher) in categories {
            let beforeKeys = before.keys.filter(matcher)
            let afterKeys = after.keys.filter(matcher)

            let allKeys = Set(beforeKeys).union(Set(afterKeys))

            if allKeys.isEmpty {
                printRow(label, "NOT FOUND", "Not present in either file")
                continue
            }

            for key in allKeys.sorted() {
                let bVal = before[key]
                let aVal = after[key]

                let status: String
                let detail: String

                switch (bVal, aVal) {
                case (.some(let b), .some(let a)) where b == a:
                    status = "PRESERVED"
                    detail = b.count > 40 ? String(b.prefix(40)) + "..." : b
                case (.some(let b), .some(let a)):
                    status = "REWRITTEN"
                    detail = "\(b.prefix(20)) → \(a.prefix(20))"
                case (.some(_), .none):
                    status = "STRIPPED"
                    detail = "Present before, absent after"
                case (.none, .some(let a)):
                    status = "ADDED"
                    detail = "Not in source, added by Photos: \(a.prefix(30))"
                case (.none, .none):
                    status = "ABSENT"
                    detail = ""
                }

                let fieldLabel = allKeys.count > 1 ? "\(label) [\(key)]" : label
                printRow(fieldLabel, status, detail)
            }
        }

        // Trailing marker
        let trailingStatus: String
        if beforeTrailing && afterTrailing { trailingStatus = "PRESERVED" }
        else if beforeTrailing && !afterTrailing { trailingStatus = "STRIPPED" }
        else if !beforeTrailing && afterTrailing { trailingStatus = "ADDED" }
        else { trailingStatus = "ABSENT" }
        printRow("Raw trailing bytes", trailingStatus, "Bytes appended after mdat atom")

        // Any keys in after not in before (Photos added something)
        let newKeys = Set(after.keys).subtracting(Set(before.keys)).filter { !$0.hasPrefix("_") }
        if !newKeys.isEmpty {
            print("\n  Photos ADDED these metadata keys:")
            for key in newKeys.sorted() {
                print("    + \(key): \(after[key] ?? "")")
            }
        }

        print(String(repeating: "=", count: 70))
        print()
    }

    private func printRow(_ field: String, _ status: String, _ detail: String) {
        let f = field.padding(toLength: 45, withPad: " ", startingAt: 0)
        let s = status.padding(toLength: 12, withPad: " ", startingAt: 0)
        print("  \(f) \(s) \(detail)")
    }

    // MARK: - Helpers

    private func createBlackPixelBuffer(width: Int, height: Int) -> CVPixelBuffer {
        var pixelBuffer: CVPixelBuffer?
        CVPixelBufferCreate(
            kCFAllocatorDefault,
            width, height,
            kCVPixelFormatType_32BGRA,
            [kCVPixelBufferCGImageCompatibilityKey: true,
             kCVPixelBufferCGBitmapContextCompatibilityKey: true] as CFDictionary,
            &pixelBuffer
        )

        let buffer = pixelBuffer!
        CVPixelBufferLockBaseAddress(buffer, [])
        let baseAddress = CVPixelBufferGetBaseAddress(buffer)!
        memset(baseAddress, 0, CVPixelBufferGetDataSize(buffer))
        CVPixelBufferUnlockBaseAddress(buffer, [])
        return buffer
    }

    private func createTimedMetadataInput() -> AVAssetWriterInput? {
        // Create a timed metadata track with identifier
        let spec: [String: Any] = [
            kCMMetadataFormatDescriptionKey_Namespace as String: "mdta",
            kCMMetadataFormatDescriptionKey_Value as String: mdtaKey,
            kCMMetadataFormatDescriptionKey_DataType as String: kCMMetadataBaseDataType_UTF8 as String,
        ]

        var formatDesc: CMFormatDescription?
        let status = CMMetadataFormatDescriptionCreateWithMetadataSpecifications(
            allocator: kCFAllocatorDefault,
            metadataType: kCMMetadataFormatType_Boxed,
            metadataSpecifications: [spec] as CFArray,
            formatDescriptionOut: &formatDesc
        )

        guard status == noErr, let desc = formatDesc else {
            print("WARNING: Could not create timed metadata format description (status=\(status))")
            return nil
        }

        let input = AVAssetWriterInput(mediaType: .metadata, outputSettings: nil, sourceFormatHint: desc)
        return input
    }

    private func createTimedMetadataSample() -> CMSampleBuffer {
        let data = provenanceValue.data(using: .utf8)!

        var blockBuffer: CMBlockBuffer?
        data.withUnsafeBytes { rawBuffer in
            CMBlockBufferCreateWithMemoryBlock(
                allocator: kCFAllocatorDefault,
                memoryBlock: nil,
                blockLength: data.count,
                blockAllocator: kCFAllocatorDefault,
                customBlockSource: nil,
                offsetToData: 0,
                dataLength: data.count,
                flags: 0,
                blockBufferOut: &blockBuffer
            )
            guard let buffer = blockBuffer else { return }
            CMBlockBufferReplaceDataBytes(
                with: rawBuffer.baseAddress!,
                blockBuffer: buffer,
                offsetIntoDestination: 0,
                dataLength: data.count
            )
        }

        var sampleBuffer: CMSampleBuffer?
        var timing = CMSampleTimingInfo(
            duration: CMTime(value: 30, timescale: 30),
            presentationTimeStamp: .zero,
            decodeTimeStamp: .invalid
        )
        var sampleSize = data.count

        CMSampleBufferCreateReady(
            allocator: kCFAllocatorDefault,
            dataBuffer: blockBuffer!,
            formatDescription: nil,
            sampleCount: 1,
            sampleTimingEntryCount: 1,
            sampleTimingArray: &timing,
            sampleSizeEntryCount: 1,
            sampleSizeArray: &sampleSize,
            sampleBufferOut: &sampleBuffer
        )

        return sampleBuffer!
    }
}
