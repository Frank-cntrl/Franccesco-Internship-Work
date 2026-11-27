import Foundation
import CryptoKit
import Security

public typealias CCResolveBlock = @convention(block) (Any?) -> Void
public typealias CCRejectBlock = @convention(block) (String?, String?, NSError?) -> Void

@objcMembers
public class CryptoCoreImpl: NSObject {
    public static let shared = CryptoCoreImpl()

    private static let MAGIC: [UInt8] = [0x57, 0x54, 0x4E, 0x53] // "WTNS"
    private static let FORMAT_VERSION: UInt8 = 0x01
    private static let HEADER_LEN: Int = 28
    private static let CHUNK_SIZE: Int = 1 << 20 // 1 MiB
    private static let NONCE_LEN: Int = 12
    private static let TAG_LEN: Int = 16
    private static let SE_KEY_TAG: String = "video.bystander.witness.deviceKey"
    private static let HKDF_INFO: Data = Data("bystander.v1.kek".utf8)

    private static let HKDF_SALT: Data = {
        var hasher = SHA256()
        hasher.update(data: Data("bystander.v1.kek.salt".utf8))
        return Data(hasher.finalize())
    }()

    // MARK: - Errors

    private enum CCError: Error {
        case inputNotFound(String)
        case outputExists(String)
        case ioError(String)
        case randFailed
        case seKeyMissing(OSStatus)
        case ecdhFailed(String)
        case keyWrapFailed(String)
        case keyUnwrapFailed(String)
        case encryptFailed(String)
        case decryptAuthFailed(String)
        case metadataInvalid(String)
        case recipientNotFound(String)
        case versionUnsupported(String)
        case internalError(String)
        case invalidInput(String)

        var code: String {
            switch self {
            case .inputNotFound: return "CC_INPUT_NOT_FOUND"
            case .outputExists: return "CC_OUTPUT_EXISTS"
            case .ioError: return "CC_IO_ERROR"
            case .randFailed: return "CC_RAND_FAILED"
            case .seKeyMissing: return "CC_SE_KEY_MISSING"
            case .ecdhFailed: return "CC_ECDH_FAILED"
            case .keyWrapFailed: return "CC_KEY_WRAP_FAILED"
            case .keyUnwrapFailed: return "CC_KEY_UNWRAP_FAILED"
            case .encryptFailed: return "CC_ENCRYPT_FAILED"
            case .decryptAuthFailed: return "CC_DECRYPT_AUTH_FAILED"
            case .metadataInvalid: return "CC_METADATA_INVALID"
            case .recipientNotFound: return "CC_RECIPIENT_NOT_FOUND"
            case .versionUnsupported: return "CC_VERSION_UNSUPPORTED"
            case .internalError: return "CC_INTERNAL_ERROR"
            case .invalidInput: return "CC_INVALID_INPUT"
            }
        }

        var message: String {
            switch self {
            case .inputNotFound(let s): return "input not found: \(s)"
            case .outputExists(let s): return "output already exists: \(s)"
            case .ioError(let s): return "I/O error: \(s)"
            case .randFailed: return "SecRandomCopyBytes failed"
            case .seKeyMissing(let st): return "Secure Enclave key not found (OSStatus=\(st))"
            case .ecdhFailed(let s): return "ECDH failed: \(s)"
            case .keyWrapFailed(let s): return "key wrap failed: \(s)"
            case .keyUnwrapFailed(let s): return "key unwrap failed: \(s)"
            case .encryptFailed(let s): return "chunk encrypt failed: \(s)"
            case .decryptAuthFailed(let s): return "chunk decrypt auth failed: \(s)"
            case .metadataInvalid(let s): return "metadata invalid: \(s)"
            case .recipientNotFound(let s): return "recipient not found: \(s)"
            case .versionUnsupported(let s): return "version unsupported: \(s)"
            case .internalError(let s): return "internal error: \(s)"
            case .invalidInput(let s): return "invalid input: \(s)"
            }
        }
    }

    private func reject(_ rej: CCRejectBlock, _ err: CCError) {
        let nsErr = NSError(
            domain: "CryptoCore",
            code: 0,
            userInfo: [NSLocalizedDescriptionKey: err.message]
        )
        rej(err.code, err.message, nsErr)
    }

    // MARK: - Public API

    @objc(encryptFileWithPlaintextPath:ciphertextPath:recipients:resolver:rejecter:)
    public func encryptFile(
        plaintextPath: String,
        ciphertextPath: String,
        recipients: [[String: Any]],
        resolver: @escaping CCResolveBlock,
        rejecter: @escaping CCRejectBlock
    ) {
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                let result = try self.doEncryptFile(
                    plaintextPath: plaintextPath,
                    ciphertextPath: ciphertextPath,
                    recipients: recipients
                )
                resolver(result)
            } catch let e as CCError {
                self.reject(rejecter, e)
            } catch {
                self.reject(rejecter, .internalError(error.localizedDescription))
            }
        }
    }

    @objc(decryptFileWithCiphertextPath:plaintextPath:metadataJson:recipientLabel:resolver:rejecter:)
    public func decryptFile(
        ciphertextPath: String,
        plaintextPath: String,
        metadataJson: String,
        recipientLabel: String,
        resolver: @escaping CCResolveBlock,
        rejecter: @escaping CCRejectBlock
    ) {
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                let result = try self.doDecryptFile(
                    ciphertextPath: ciphertextPath,
                    plaintextPath: plaintextPath,
                    metadataJson: metadataJson,
                    recipientLabel: recipientLabel
                )
                resolver(result)
            } catch let e as CCError {
                self.reject(rejecter, e)
            } catch {
                self.reject(rejecter, .internalError(error.localizedDescription))
            }
        }
    }

    // MARK: - Streaming upload primitives (see docs/specs/streaming-upload.md)

    @objc(generateContentKeyWithResolver:rejecter:)
    public func generateContentKey(
        resolver: @escaping CCResolveBlock,
        rejecter: @escaping CCRejectBlock
    ) {
        var bytes = [UInt8](repeating: 0, count: 32)
        let status = SecRandomCopyBytes(kSecRandomDefault, 32, &bytes)
        if status != errSecSuccess {
            self.reject(rejecter, .randFailed)
            return
        }
        resolver(["keyB64": Data(bytes).base64EncodedString()])
    }

    @objc(encryptSegmentWithKeyWithPlaintextPath:ciphertextPath:keyB64:segmentIndex:isInit:resolver:rejecter:)
    public func encryptSegmentWithKey(
        plaintextPath: String,
        ciphertextPath: String,
        keyB64: String,
        segmentIndex: NSNumber,
        isInit: Bool,
        resolver: @escaping CCResolveBlock,
        rejecter: @escaping CCRejectBlock
    ) {
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                let result = try self.doEncryptSegmentWithKey(
                    plaintextPath: plaintextPath,
                    ciphertextPath: ciphertextPath,
                    keyB64: keyB64,
                    segmentIndex: UInt32(truncating: segmentIndex),
                    isInit: isInit
                )
                resolver(result)
            } catch let e as CCError {
                self.reject(rejecter, e)
            } catch {
                self.reject(rejecter, .internalError(error.localizedDescription))
            }
        }
    }

    @objc(decryptSegmentWithKeyWithCiphertextPath:plaintextPath:keyB64:segmentIndex:isInit:resolver:rejecter:)
    public func decryptSegmentWithKey(
        ciphertextPath: String,
        plaintextPath: String,
        keyB64: String,
        segmentIndex: NSNumber,
        isInit: Bool,
        resolver: @escaping CCResolveBlock,
        rejecter: @escaping CCRejectBlock
    ) {
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                let result = try self.doDecryptSegmentWithKey(
                    ciphertextPath: ciphertextPath,
                    plaintextPath: plaintextPath,
                    keyB64: keyB64,
                    segmentIndex: UInt32(truncating: segmentIndex),
                    isInit: isInit
                )
                resolver(result)
            } catch let e as CCError {
                self.reject(rejecter, e)
            } catch {
                self.reject(rejecter, .internalError(error.localizedDescription))
            }
        }
    }

    @objc(decryptFileWithKeyWithCiphertextPath:plaintextPath:keyB64:chunkSize:resolver:rejecter:)
    public func decryptFileWithKey(
        ciphertextPath: String,
        plaintextPath: String,
        keyB64: String,
        chunkSize: NSNumber,
        resolver: @escaping CCResolveBlock,
        rejecter: @escaping CCRejectBlock
    ) {
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                let result = try self.doDecryptFileWithKey(
                    ciphertextPath: ciphertextPath,
                    plaintextPath: plaintextPath,
                    keyB64: keyB64,
                    chunkSize: chunkSize.intValue
                )
                resolver(result)
            } catch let e as CCError {
                self.reject(rejecter, e)
            } catch {
                self.reject(rejecter, .internalError(error.localizedDescription))
            }
        }
    }

    @objc(unwrapKeyWithRawPrivWithPrivHex:peerPubHex:wrapNonceB64:wrappedKeyB64:resolver:rejecter:)
    public func unwrapKeyWithRawPriv(
        privHex: String,
        peerPubHex: String,
        wrapNonceB64: String,
        wrappedKeyB64: String,
        resolver: @escaping CCResolveBlock,
        rejecter: @escaping CCRejectBlock
    ) {
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                let result = try self.doUnwrapKeyWithRawPriv(
                    privHex: privHex,
                    peerPubHex: peerPubHex,
                    wrapNonceB64: wrapNonceB64,
                    wrappedKeyB64: wrappedKeyB64
                )
                resolver(result)
            } catch let e as CCError {
                self.reject(rejecter, e)
            } catch {
                self.reject(rejecter, .internalError(error.localizedDescription))
            }
        }
    }

    @objc(saveMnemonicToKeychainWithMnemonic:resolver:rejecter:)
    public func saveMnemonicToKeychain(
        mnemonic: String,
        resolver: @escaping CCResolveBlock,
        rejecter: @escaping CCRejectBlock
    ) {
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                let result = try self.doSaveMnemonicToKeychain(mnemonic: mnemonic)
                resolver(result)
            } catch let e as CCError {
                self.reject(rejecter, e)
            } catch {
                self.reject(rejecter, .internalError(error.localizedDescription))
            }
        }
    }

    @objc(selfRoundTripWithPlaintextSizeBytes:resolver:rejecter:)
    public func selfRoundTrip(
        plaintextSizeBytes: UInt,
        resolver: @escaping CCResolveBlock,
        rejecter: @escaping CCRejectBlock
    ) {
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                let result = try self.doSelfRoundTrip(plaintextSizeBytes: Int(plaintextSizeBytes))
                resolver(result)
            } catch let e as CCError {
                self.reject(rejecter, e)
            } catch {
                self.reject(rejecter, .internalError(error.localizedDescription))
            }
        }
    }

    @objc(uploadFileWithFilePath:url:contentType:resolver:rejecter:)
    public func uploadFile(
        filePath: String,
        url urlString: String,
        contentType: String,
        resolver: @escaping CCResolveBlock,
        rejecter: @escaping CCRejectBlock
    ) {
        guard let url = URL(string: urlString) else {
            reject(rejecter, .internalError("bad URL: \(urlString)"))
            return
        }
        let fm = FileManager.default
        guard fm.fileExists(atPath: filePath) else {
            reject(rejecter, .inputNotFound(filePath))
            return
        }
        var req = URLRequest(url: url)
        req.httpMethod = "PUT"
        req.setValue(contentType, forHTTPHeaderField: "Content-Type")

        let task = URLSession.shared.uploadTask(
            with: req,
            fromFile: URL(fileURLWithPath: filePath)
        ) { [weak self] data, response, error in
            if let error = error {
                self?.reject(rejecter, .ioError("upload: \(error.localizedDescription)"))
                return
            }
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let body = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
            resolver([
                "statusCode": status,
                "body": body,
            ])
        }
        task.resume()
    }

    @objc(downloadFileWithUrl:destPath:resolver:rejecter:)
    public func downloadFile(
        url urlString: String,
        destPath: String,
        resolver: @escaping CCResolveBlock,
        rejecter: @escaping CCRejectBlock
    ) {
        guard let url = URL(string: urlString) else {
            reject(rejecter, .internalError("bad URL: \(urlString)"))
            return
        }
        let fm = FileManager.default
        if fm.fileExists(atPath: destPath) {
            reject(rejecter, .outputExists(destPath))
            return
        }

        let task = URLSession.shared.downloadTask(with: url) { [weak self] tmpURL, response, error in
            if let error = error {
                self?.reject(rejecter, .ioError("download: \(error.localizedDescription)"))
                return
            }
            guard let tmpURL = tmpURL else {
                self?.reject(rejecter, .ioError("no temp URL from download task"))
                return
            }
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            do {
                try fm.moveItem(at: tmpURL, to: URL(fileURLWithPath: destPath))
            } catch {
                self?.reject(rejecter, .ioError("move: \(error.localizedDescription)"))
                return
            }
            let attrs = (try? fm.attributesOfItem(atPath: destPath)) ?? [:]
            let bytes = (attrs[.size] as? NSNumber)?.intValue ?? 0
            resolver([
                "statusCode": status,
                "bytes": bytes,
            ])
        }
        task.resume()
    }

    @objc(writeRandomFileWithPath:bytes:resolver:rejecter:)
    public func writeRandomFile(
        path: String,
        bytes: UInt,
        resolver: @escaping CCResolveBlock,
        rejecter: @escaping CCRejectBlock
    ) {
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                let total = Int(bytes)
                let fm = FileManager.default
                if fm.fileExists(atPath: path) { try fm.removeItem(atPath: path) }
                guard fm.createFile(atPath: path, contents: nil, attributes: nil) else {
                    throw CCError.ioError("could not create \(path)")
                }
                let handle = try FileHandle(forWritingTo: URL(fileURLWithPath: path))
                defer { try? handle.close() }
                var remaining = total
                let bufSize = total == 0 ? 0 : min(64 * 1024, total)
                while remaining > 0 {
                    let n = min(bufSize, remaining)
                    var buf = [UInt8](repeating: 0, count: n)
                    let st = SecRandomCopyBytes(kSecRandomDefault, n, &buf)
                    guard st == errSecSuccess else { throw CCError.randFailed }
                    try handle.write(contentsOf: Data(buf))
                    remaining -= n
                }
                resolver(["bytes": total])
            } catch let e as CCError {
                self.reject(rejecter, e)
            } catch {
                self.reject(rejecter, .ioError(error.localizedDescription))
            }
        }
    }

    @objc(sha256FileWithPath:resolver:rejecter:)
    public func sha256FileObjc(
        path: String,
        resolver: @escaping CCResolveBlock,
        rejecter: @escaping CCRejectBlock
    ) {
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                let hex = try self.sha256Hex(filePath: path)
                resolver(["sha256": hex])
            } catch {
                self.reject(rejecter, .ioError(error.localizedDescription))
            }
        }
    }

    @objc(deleteFileWithPath:resolver:rejecter:)
    public func deleteFile(
        path: String,
        resolver: @escaping CCResolveBlock,
        rejecter: @escaping CCRejectBlock
    ) {
        let fm = FileManager.default
        if fm.fileExists(atPath: path) {
            do {
                try fm.removeItem(atPath: path)
            } catch {
                reject(rejecter, .ioError(error.localizedDescription))
                return
            }
        }
        resolver(NSNull())
    }

    @objc(tempPathWithSuffix:resolver:rejecter:)
    public func tempPath(
        suffix: String,
        resolver: @escaping CCResolveBlock,
        rejecter: @escaping CCRejectBlock
    ) {
        let dir = NSTemporaryDirectory().appending("cryptocore/")
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        let p = dir + "\(UUID().uuidString)\(suffix)"
        resolver(["path": p])
    }

    @objc(writeTextFileWithPath:contents:resolver:rejecter:)
    public func writeTextFile(
        path: String,
        contents: String,
        resolver: @escaping CCResolveBlock,
        rejecter: @escaping CCRejectBlock
    ) {
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                let url = URL(fileURLWithPath: path)
                try contents.write(to: url, atomically: true, encoding: .utf8)
                let attrs = (try? FileManager.default.attributesOfItem(atPath: path)) ?? [:]
                let bytes = (attrs[.size] as? NSNumber)?.intValue ?? 0
                resolver(["bytes": bytes])
            } catch {
                self.reject(rejecter, .ioError(error.localizedDescription))
            }
        }
    }

    @objc(readTextFileWithPath:resolver:rejecter:)
    public func readTextFile(
        path: String,
        resolver: @escaping CCResolveBlock,
        rejecter: @escaping CCRejectBlock
    ) {
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                let contents = try String(contentsOfFile: path, encoding: .utf8)
                resolver(["contents": contents])
            } catch {
                self.reject(rejecter, .ioError(error.localizedDescription))
            }
        }
    }

    @objc(concatFilesWithPaths:destPath:resolver:rejecter:)
    public func concatFiles(
        paths: [String],
        destPath: String,
        resolver: @escaping CCResolveBlock,
        rejecter: @escaping CCRejectBlock
    ) {
        DispatchQueue.global(qos: .userInitiated).async {
            let fm = FileManager.default
            do {
                if fm.fileExists(atPath: destPath) { try fm.removeItem(atPath: destPath) }
                guard fm.createFile(atPath: destPath, contents: nil, attributes: nil) else {
                    throw CCError.ioError("could not create \(destPath)")
                }
                let outHandle = try FileHandle(forWritingTo: URL(fileURLWithPath: destPath))
                defer { try? outHandle.close() }
                var totalBytes = 0
                for path in paths {
                    guard fm.fileExists(atPath: path) else { throw CCError.inputNotFound(path) }
                    let inHandle = try FileHandle(forReadingFrom: URL(fileURLWithPath: path))
                    while true {
                        let chunk = inHandle.readData(ofLength: 256 * 1024)
                        if chunk.isEmpty { break }
                        try outHandle.write(contentsOf: chunk)
                        totalBytes += chunk.count
                    }
                    try? inHandle.close()
                }
                resolver(["bytes": totalBytes])
            } catch let e as CCError {
                self.reject(rejecter, e)
            } catch {
                self.reject(rejecter, .ioError(error.localizedDescription))
            }
        }
    }

    // MARK: - Encrypt

    private func doEncryptFile(
        plaintextPath: String,
        ciphertextPath: String,
        recipients: [[String: Any]]
    ) throws -> [String: Any] {
        let fm = FileManager.default
        guard fm.fileExists(atPath: plaintextPath) else { throw CCError.inputNotFound(plaintextPath) }
        if fm.fileExists(atPath: ciphertextPath) { throw CCError.outputExists(ciphertextPath) }

        let attrs = (try? fm.attributesOfItem(atPath: plaintextPath)) ?? [:]
        let plaintextSize = (attrs[.size] as? NSNumber)?.intValue ?? 0
        let chunkSize = Self.CHUNK_SIZE
        let chunkCount: Int
        if plaintextSize == 0 {
            chunkCount = 0
        } else {
            chunkCount = (plaintextSize + chunkSize - 1) / chunkSize
        }

        let dataKey = SymmetricKey(size: .bits256)

        guard fm.createFile(atPath: ciphertextPath, contents: nil, attributes: nil) else {
            throw CCError.ioError("could not create ciphertext file")
        }

        let inHandle: FileHandle
        let outHandle: FileHandle
        do {
            inHandle = try FileHandle(forReadingFrom: URL(fileURLWithPath: plaintextPath))
            outHandle = try FileHandle(forWritingTo: URL(fileURLWithPath: ciphertextPath))
        } catch {
            try? fm.removeItem(atPath: ciphertextPath)
            throw CCError.ioError("open handle: \(error.localizedDescription)")
        }

        var ciphertextBytesWritten = 0
        do {
            // Write header
            var header = Data()
            header.append(contentsOf: Self.MAGIC)
            header.append(Self.FORMAT_VERSION)
            header.append(contentsOf: [0x00, 0x00, 0x00])
            header.append(contentsOf: u32be(UInt32(chunkSize)))
            header.append(contentsOf: u64be(UInt64(plaintextSize)))
            header.append(contentsOf: u64be(UInt64(chunkCount)))
            try outHandle.write(contentsOf: header)
            ciphertextBytesWritten += header.count

            // Write chunks
            for _ in 0..<chunkCount {
                let chunk = inHandle.readData(ofLength: chunkSize)
                if chunk.isEmpty { throw CCError.ioError("unexpected EOF") }
                let nonce = AES.GCM.Nonce()
                let sealed: AES.GCM.SealedBox
                do {
                    sealed = try AES.GCM.seal(chunk, using: dataKey, nonce: nonce)
                } catch {
                    throw CCError.encryptFailed(error.localizedDescription)
                }
                try outHandle.write(contentsOf: Data(nonce))
                try outHandle.write(contentsOf: sealed.ciphertext)
                try outHandle.write(contentsOf: sealed.tag)
                ciphertextBytesWritten += Self.NONCE_LEN + sealed.ciphertext.count + Self.TAG_LEN
            }
        } catch {
            try? inHandle.close()
            try? outHandle.close()
            try? fm.removeItem(atPath: ciphertextPath)
            if let cc = error as? CCError { throw cc }
            throw CCError.ioError(error.localizedDescription)
        }
        try? inHandle.close()
        try? outHandle.close()

        // Build recipients metadata
        let sePriv = try loadSEPrivateKey()
        let senderPubHex = try secKeyToHex(SecKeyCopyPublicKey(sePriv))
        let videoId = makeUlid()

        var recipientEntries: [[String: Any]] = []
        let dataKeyBytes = dataKey.withUnsafeBytes { Data($0) }

        for (i, r) in recipients.enumerated() {
            guard let label = r["label"] as? String else {
                throw CCError.metadataInvalid("recipient[\(i)].label missing")
            }
            guard let peerPubHex = r["recipientPublicKeyHex"] as? String else {
                throw CCError.metadataInvalid("recipient[\(i)].recipientPublicKeyHex missing")
            }
            let sharedSecret = try ecdh(privKey: sePriv, peerPubKeyHex: peerPubHex)
            let kek = hkdfKEK(sharedSecret: sharedSecret)
            let wrapNonce = AES.GCM.Nonce()
            let sealedKey: AES.GCM.SealedBox
            do {
                sealedKey = try AES.GCM.seal(dataKeyBytes, using: kek, nonce: wrapNonce)
            } catch {
                throw CCError.keyWrapFailed(error.localizedDescription)
            }
            let wrappedKeyBlob = sealedKey.ciphertext + sealedKey.tag

            recipientEntries.append([
                "label": label,
                "recipient_pubkey": peerPubHex.lowercased(),
                "wrap_nonce": Data(wrapNonce).base64EncodedString(),
                "wrapped_key": wrappedKeyBlob.base64EncodedString(),
            ])
        }

        let metadata: [String: Any] = [
            "version": 1,
            "video_id": videoId,
            "sender_pubkey": senderPubHex,
            "aes_chunk_size": chunkSize,
            "recipients": recipientEntries,
        ]
        let metadataJson = try canonicalJson(metadata: metadata)

        return [
            "videoId": videoId,
            "metadataJson": metadataJson,
            "bytesPlaintext": plaintextSize,
            "bytesCiphertext": ciphertextBytesWritten,
            "chunkCount": chunkCount,
            "chunkSize": chunkSize,
        ]
    }

    // MARK: - Decrypt

    private func doDecryptFile(
        ciphertextPath: String,
        plaintextPath: String,
        metadataJson: String,
        recipientLabel: String
    ) throws -> [String: Any] {
        let fm = FileManager.default
        guard fm.fileExists(atPath: ciphertextPath) else { throw CCError.inputNotFound(ciphertextPath) }
        if fm.fileExists(atPath: plaintextPath) { throw CCError.outputExists(plaintextPath) }

        guard let metaData = metadataJson.data(using: .utf8),
              let metaAny = try? JSONSerialization.jsonObject(with: metaData),
              let meta = metaAny as? [String: Any] else {
            throw CCError.metadataInvalid("could not parse JSON")
        }
        guard let version = meta["version"] as? Int, version == 1 else {
            throw CCError.versionUnsupported("metadata.version != 1")
        }
        guard let metaChunkSize = meta["aes_chunk_size"] as? Int else {
            throw CCError.metadataInvalid("aes_chunk_size missing")
        }
        guard let senderPub = meta["sender_pubkey"] as? String else {
            throw CCError.metadataInvalid("sender_pubkey missing")
        }
        guard let recipientsArr = meta["recipients"] as? [[String: Any]] else {
            throw CCError.metadataInvalid("recipients missing")
        }
        guard let entry = recipientsArr.first(where: { ($0["label"] as? String) == recipientLabel }) else {
            throw CCError.recipientNotFound(recipientLabel)
        }
        guard let wrapNonceB64 = entry["wrap_nonce"] as? String,
              let wrappedKeyB64 = entry["wrapped_key"] as? String,
              let wrapNonce = Data(base64Encoded: wrapNonceB64),
              let wrappedKey = Data(base64Encoded: wrappedKeyB64) else {
            throw CCError.metadataInvalid("recipient base64 fields invalid")
        }

        // Derive KEK using SE key + sender_pubkey
        let sePriv = try loadSEPrivateKey()
        let sharedSecret = try ecdh(privKey: sePriv, peerPubKeyHex: senderPub)
        let kek = hkdfKEK(sharedSecret: sharedSecret)

        // Unwrap K
        guard wrappedKey.count >= Self.TAG_LEN else { throw CCError.keyUnwrapFailed("wrapped key too short") }
        let wrappedCt = wrappedKey.prefix(wrappedKey.count - Self.TAG_LEN)
        let wrappedTag = wrappedKey.suffix(Self.TAG_LEN)
        let dataKeyBytes: Data
        do {
            let nonceObj = try AES.GCM.Nonce(data: wrapNonce)
            let box = try AES.GCM.SealedBox(nonce: nonceObj, ciphertext: wrappedCt, tag: wrappedTag)
            dataKeyBytes = try AES.GCM.open(box, using: kek)
        } catch {
            throw CCError.keyUnwrapFailed(error.localizedDescription)
        }
        guard dataKeyBytes.count == 32 else { throw CCError.keyUnwrapFailed("K wrong size") }
        let dataKey = SymmetricKey(data: dataKeyBytes)

        return try decryptFileChunks(
            ciphertextPath: ciphertextPath,
            plaintextPath: plaintextPath,
            dataKey: dataKey,
            expectedChunkSize: metaChunkSize
        )
    }

    /// Decrypt a chunked AES-GCM ciphertext file using a known data key.
    /// Reads the header, validates the on-disk chunk size matches
    /// `expectedChunkSize`, then decrypts each chunk and writes plaintext
    /// to `plaintextPath`. Returns
    /// `{ bytesCiphertext, bytesPlaintext, chunkCount }`.
    ///
    /// Used both by the SE-based `doDecryptFile` (after it has unwrapped K
    /// from a recipient envelope) and by `doDecryptFileWithKey` (which
    /// receives K directly from a recovery-key unwrap).
    private func decryptFileChunks(
        ciphertextPath: String,
        plaintextPath: String,
        dataKey: SymmetricKey,
        expectedChunkSize: Int
    ) throws -> [String: Any] {
        let fm = FileManager.default
        guard fm.fileExists(atPath: ciphertextPath) else { throw CCError.inputNotFound(ciphertextPath) }
        if fm.fileExists(atPath: plaintextPath) { throw CCError.outputExists(plaintextPath) }

        let inHandle: FileHandle
        do {
            inHandle = try FileHandle(forReadingFrom: URL(fileURLWithPath: ciphertextPath))
        } catch {
            throw CCError.ioError("open ciphertext: \(error.localizedDescription)")
        }

        let header = inHandle.readData(ofLength: Self.HEADER_LEN)
        if header.count != Self.HEADER_LEN {
            try? inHandle.close()
            throw CCError.ioError("header truncated")
        }
        guard Array(header.prefix(4)) == Self.MAGIC else {
            try? inHandle.close()
            throw CCError.versionUnsupported("bad magic")
        }
        guard header[4] == Self.FORMAT_VERSION else {
            try? inHandle.close()
            throw CCError.versionUnsupported("format version != 1")
        }
        let chunkSize = Int(readU32be(header, 8))
        let totalPlaintextSize = Int(readU64be(header, 12))
        let chunkCount = Int(readU64be(header, 20))
        if chunkSize != expectedChunkSize {
            try? inHandle.close()
            throw CCError.metadataInvalid("aes_chunk_size mismatch with header")
        }

        guard FileManager.default.createFile(atPath: plaintextPath, contents: nil, attributes: nil) else {
            try? inHandle.close()
            throw CCError.ioError("could not create plaintext file")
        }
        let outHandle: FileHandle
        do {
            outHandle = try FileHandle(forWritingTo: URL(fileURLWithPath: plaintextPath))
        } catch {
            try? inHandle.close()
            try? FileManager.default.removeItem(atPath: plaintextPath)
            throw CCError.ioError("open plaintext: \(error.localizedDescription)")
        }

        var ciphertextBytesRead = Self.HEADER_LEN
        var plaintextBytesWritten = 0

        do {
            for i in 0..<chunkCount {
                let nonceData = inHandle.readData(ofLength: Self.NONCE_LEN)
                let thisChunkPlainSize = (i < chunkCount - 1)
                    ? chunkSize
                    : (totalPlaintextSize - i * chunkSize)
                let ct = inHandle.readData(ofLength: thisChunkPlainSize)
                let tag = inHandle.readData(ofLength: Self.TAG_LEN)
                if nonceData.count != Self.NONCE_LEN || ct.count != thisChunkPlainSize || tag.count != Self.TAG_LEN {
                    throw CCError.ioError("chunk \(i) truncated")
                }
                let nonceObj = try AES.GCM.Nonce(data: nonceData)
                let box = try AES.GCM.SealedBox(nonce: nonceObj, ciphertext: ct, tag: tag)
                let plain: Data
                do {
                    plain = try AES.GCM.open(box, using: dataKey)
                } catch {
                    throw CCError.decryptAuthFailed("chunk \(i): \(error.localizedDescription)")
                }
                try outHandle.write(contentsOf: plain)
                ciphertextBytesRead += Self.NONCE_LEN + ct.count + Self.TAG_LEN
                plaintextBytesWritten += plain.count
            }
        } catch {
            try? inHandle.close()
            try? outHandle.close()
            try? FileManager.default.removeItem(atPath: plaintextPath)
            if let cc = error as? CCError { throw cc }
            throw CCError.ioError(error.localizedDescription)
        }
        try? inHandle.close()
        try? outHandle.close()

        return [
            "bytesCiphertext": ciphertextBytesRead,
            "bytesPlaintext": plaintextBytesWritten,
            "chunkCount": chunkCount,
        ]
    }

    private func doDecryptFileWithKey(
        ciphertextPath: String,
        plaintextPath: String,
        keyB64: String,
        chunkSize: Int
    ) throws -> [String: Any] {
        guard let keyBytes = Data(base64Encoded: keyB64), keyBytes.count == 32 else {
            throw CCError.invalidInput("keyB64 must be 32 bytes base64")
        }
        let dataKey = SymmetricKey(data: keyBytes)
        return try decryptFileChunks(
            ciphertextPath: ciphertextPath,
            plaintextPath: plaintextPath,
            dataKey: dataKey,
            expectedChunkSize: chunkSize
        )
    }

    // MARK: - Streaming segment encrypt/decrypt
    //
    // Each segment is a self-contained AEAD blob: nonce(12) || ciphertext || tag(16).
    // AAD = segment_index (BE32) || is_init (1) || 0x00 0x00 0x00 — binds the
    // ciphertext to its position in the recording so chunks can't be reordered
    // or substituted at rest.

    private func segmentAAD(segmentIndex: UInt32, isInit: Bool) -> Data {
        var aad = Data()
        aad.append(contentsOf: u32be(segmentIndex))
        aad.append(isInit ? 0x01 : 0x00)
        aad.append(contentsOf: [0x00, 0x00, 0x00])
        return aad
    }

    private func doEncryptSegmentWithKey(
        plaintextPath: String,
        ciphertextPath: String,
        keyB64: String,
        segmentIndex: UInt32,
        isInit: Bool
    ) throws -> [String: Any] {
        guard let keyBytes = Data(base64Encoded: keyB64), keyBytes.count == 32 else {
            throw CCError.invalidInput("keyB64 must be 32 bytes base64")
        }
        let key = SymmetricKey(data: keyBytes)

        let fm = FileManager.default
        guard fm.fileExists(atPath: plaintextPath) else {
            throw CCError.inputNotFound(plaintextPath)
        }
        if fm.fileExists(atPath: ciphertextPath) {
            throw CCError.outputExists(ciphertextPath)
        }

        let plaintext: Data
        do {
            plaintext = try Data(contentsOf: URL(fileURLWithPath: plaintextPath))
        } catch {
            throw CCError.ioError("read plaintext: \(error.localizedDescription)")
        }

        let aad = segmentAAD(segmentIndex: segmentIndex, isInit: isInit)
        let nonce = AES.GCM.Nonce()
        let sealed: AES.GCM.SealedBox
        do {
            sealed = try AES.GCM.seal(plaintext, using: key, nonce: nonce, authenticating: aad)
        } catch {
            throw CCError.encryptFailed(error.localizedDescription)
        }

        var output = Data(capacity: Self.NONCE_LEN + sealed.ciphertext.count + Self.TAG_LEN)
        output.append(Data(nonce))
        output.append(sealed.ciphertext)
        output.append(sealed.tag)
        do {
            try output.write(to: URL(fileURLWithPath: ciphertextPath))
        } catch {
            throw CCError.ioError("write ciphertext: \(error.localizedDescription)")
        }

        return [
            "bytesPlaintext": plaintext.count,
            "bytesCiphertext": output.count,
            "segmentIndex": Int(segmentIndex),
            "isInit": isInit,
        ]
    }

    private func doDecryptSegmentWithKey(
        ciphertextPath: String,
        plaintextPath: String,
        keyB64: String,
        segmentIndex: UInt32,
        isInit: Bool
    ) throws -> [String: Any] {
        guard let keyBytes = Data(base64Encoded: keyB64), keyBytes.count == 32 else {
            throw CCError.invalidInput("keyB64 must be 32 bytes base64")
        }
        let key = SymmetricKey(data: keyBytes)

        let fm = FileManager.default
        guard fm.fileExists(atPath: ciphertextPath) else {
            throw CCError.inputNotFound(ciphertextPath)
        }
        if fm.fileExists(atPath: plaintextPath) {
            throw CCError.outputExists(plaintextPath)
        }

        let blob: Data
        do {
            blob = try Data(contentsOf: URL(fileURLWithPath: ciphertextPath))
        } catch {
            throw CCError.ioError("read ciphertext: \(error.localizedDescription)")
        }
        if blob.count < Self.NONCE_LEN + Self.TAG_LEN {
            throw CCError.metadataInvalid("segment blob too short: \(blob.count) bytes")
        }

        let nonceData = blob.prefix(Self.NONCE_LEN)
        let tag = blob.suffix(Self.TAG_LEN)
        let ct = blob.dropFirst(Self.NONCE_LEN).dropLast(Self.TAG_LEN)

        let aad = segmentAAD(segmentIndex: segmentIndex, isInit: isInit)
        let plaintext: Data
        do {
            let nonceObj = try AES.GCM.Nonce(data: nonceData)
            let box = try AES.GCM.SealedBox(nonce: nonceObj, ciphertext: ct, tag: tag)
            plaintext = try AES.GCM.open(box, using: key, authenticating: aad)
        } catch {
            throw CCError.decryptAuthFailed(error.localizedDescription)
        }

        do {
            try plaintext.write(to: URL(fileURLWithPath: plaintextPath))
        } catch {
            throw CCError.ioError("write plaintext: \(error.localizedDescription)")
        }

        return [
            "bytesCiphertext": blob.count,
            "bytesPlaintext": plaintext.count,
            "segmentIndex": Int(segmentIndex),
            "isInit": isInit,
        ]
    }

    // MARK: - Self round-trip

    private func doSelfRoundTrip(plaintextSizeBytes: Int) throws -> [String: Any] {
        let fm = FileManager.default
        let tmpDir = NSTemporaryDirectory().appending("cryptocore-test/")
        try? fm.createDirectory(atPath: tmpDir, withIntermediateDirectories: true)
        let runId = UUID().uuidString
        let plaintextPath = tmpDir + "\(runId).plain"
        let ciphertextPath = tmpDir + "\(runId).enc"
        let decryptedPath = tmpDir + "\(runId).out"

        defer {
            try? fm.removeItem(atPath: plaintextPath)
            try? fm.removeItem(atPath: ciphertextPath)
            try? fm.removeItem(atPath: decryptedPath)
        }

        // Generate random plaintext
        guard fm.createFile(atPath: plaintextPath, contents: nil, attributes: nil) else {
            throw CCError.ioError("create plaintext")
        }
        let writeHandle = try FileHandle(forWritingTo: URL(fileURLWithPath: plaintextPath))
        var remaining = plaintextSizeBytes
        let bufSize = min(64 * 1024, max(1, plaintextSizeBytes))
        while remaining > 0 {
            let n = min(bufSize, remaining)
            var bytes = [UInt8](repeating: 0, count: n)
            let st = SecRandomCopyBytes(kSecRandomDefault, n, &bytes)
            guard st == errSecSuccess else {
                try? writeHandle.close()
                throw CCError.randFailed
            }
            try writeHandle.write(contentsOf: Data(bytes))
            remaining -= n
        }
        try? writeHandle.close()

        // sender's recipient list: just self
        let sePriv = try loadSEPrivateKey()
        let senderPubHex = try secKeyToHex(SecKeyCopyPublicKey(sePriv))
        let recipients: [[String: Any]] = [[
            "label": "self",
            "recipientPublicKeyHex": senderPubHex,
        ]]

        let encStart = Date()
        let encResult = try doEncryptFile(
            plaintextPath: plaintextPath,
            ciphertextPath: ciphertextPath,
            recipients: recipients
        )
        let encryptMs = Int(Date().timeIntervalSince(encStart) * 1000)

        let metadataJson = encResult["metadataJson"] as? String ?? ""

        let decStart = Date()
        _ = try doDecryptFile(
            ciphertextPath: ciphertextPath,
            plaintextPath: decryptedPath,
            metadataJson: metadataJson,
            recipientLabel: "self"
        )
        let decryptMs = Int(Date().timeIntervalSince(decStart) * 1000)

        let h1 = try sha256Hex(filePath: plaintextPath)
        let h2 = try sha256Hex(filePath: decryptedPath)

        return [
            "ok": h1 == h2,
            "bytes": plaintextSizeBytes,
            "chunkCount": encResult["chunkCount"] ?? 0,
            "encryptMs": encryptMs,
            "decryptMs": decryptMs,
            "sha256OriginalHex": h1,
            "sha256DecryptedHex": h2,
            "metadataJson": metadataJson,
        ]
    }

    // MARK: - SE / ECDH helpers

    private func loadSEPrivateKey() throws -> SecKey {
        let tag = Self.SE_KEY_TAG.data(using: .utf8)!
        let query: [String: Any] = [
            kSecClass as String: kSecClassKey,
            kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
            kSecAttrApplicationTag as String: tag,
            kSecReturnRef as String: true,
        ]
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess, item != nil else {
            throw CCError.seKeyMissing(status)
        }
        return (item as! SecKey)
    }

    private func ecdh(privKey: SecKey, peerPubKeyHex: String) throws -> Data {
        guard let peerData = dataFromHex(peerPubKeyHex) else {
            throw CCError.ecdhFailed("bad peer pubkey hex")
        }
        let attrs: [String: Any] = [
            kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
            kSecAttrKeyClass as String: kSecAttrKeyClassPublic,
            kSecAttrKeySizeInBits as String: 256,
        ]
        var error: Unmanaged<CFError>?
        guard let peerKey = SecKeyCreateWithData(peerData as CFData, attrs as CFDictionary, &error) else {
            let detail = error?.takeRetainedValue().localizedDescription ?? "create peer key"
            throw CCError.ecdhFailed(detail)
        }
        let exchangeParams: [String: Any] = [:]
        var exchangeErr: Unmanaged<CFError>?
        guard let shared = SecKeyCopyKeyExchangeResult(
            privKey,
            .ecdhKeyExchangeStandard,
            peerKey,
            exchangeParams as CFDictionary,
            &exchangeErr
        ) as Data? else {
            let detail = exchangeErr?.takeRetainedValue().localizedDescription ?? "key exchange"
            throw CCError.ecdhFailed(detail)
        }
        return shared
    }

    private func doSaveMnemonicToKeychain(mnemonic: String) throws -> [String: Any] {
        guard let data = mnemonic.data(using: .utf8) else {
            throw CCError.invalidInput("mnemonic not utf8")
        }
        let service = "video.bystander.witness.recovery"
        let account = "recovery-code"

        // Idempotent save: delete any existing item first (synchronizable=any so
        // we catch a previously-saved item regardless of which side wrote it).
        let deleteQuery: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecAttrSynchronizable as String: kSecAttrSynchronizableAny,
        ]
        SecItemDelete(deleteQuery as CFDictionary)

        let addQuery: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecAttrSynchronizable as String: kCFBooleanTrue!,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock,
            kSecValueData as String: data,
        ]
        let status = SecItemAdd(addQuery as CFDictionary, nil)
        if status == errSecSuccess {
            return ["saved": true]
        } else {
            throw CCError.internalError("Keychain save failed (OSStatus=\(status))")
        }
    }

    private func doUnwrapKeyWithRawPriv(
        privHex: String,
        peerPubHex: String,
        wrapNonceB64: String,
        wrappedKeyB64: String
    ) throws -> [String: Any] {
        guard let privBytes = dataFromHex(privHex), privBytes.count == 32 else {
            throw CCError.invalidInput("privHex must be 64 hex chars (32 bytes)")
        }
        let priv: P256.KeyAgreement.PrivateKey
        do {
            priv = try P256.KeyAgreement.PrivateKey(rawRepresentation: privBytes)
        } catch {
            throw CCError.invalidInput("priv scalar: \(error.localizedDescription)")
        }

        guard let peerBytes = dataFromHex(peerPubHex), peerBytes.count == 65, peerBytes.first == 0x04 else {
            throw CCError.invalidInput("peerPubHex must be uncompressed P-256 (130 hex chars, leading 04)")
        }
        let peer: P256.KeyAgreement.PublicKey
        do {
            peer = try P256.KeyAgreement.PublicKey(x963Representation: peerBytes)
        } catch {
            throw CCError.invalidInput("peer pubkey: \(error.localizedDescription)")
        }

        let shared: SharedSecret
        do {
            shared = try priv.sharedSecretFromKeyAgreement(with: peer)
        } catch {
            throw CCError.ecdhFailed(error.localizedDescription)
        }
        // SE's SecKeyCopyKeyExchangeResult(.ecdhKeyExchangeStandard) returns the
        // X coordinate of the shared point as 32 raw bytes. CryptoKit's
        // SharedSecret is the same 32 bytes; copy them out so we can feed the
        // existing hkdfKEK (which takes Data).
        let sharedData = shared.withUnsafeBytes { Data($0) }
        let kek = hkdfKEK(sharedSecret: sharedData)

        guard let wrapNonce = Data(base64Encoded: wrapNonceB64) else {
            throw CCError.invalidInput("wrapNonceB64 not base64")
        }
        guard let wrappedKey = Data(base64Encoded: wrappedKeyB64) else {
            throw CCError.invalidInput("wrappedKeyB64 not base64")
        }
        guard wrappedKey.count >= Self.TAG_LEN else {
            throw CCError.keyUnwrapFailed("wrapped key too short")
        }
        let wrappedCt = wrappedKey.prefix(wrappedKey.count - Self.TAG_LEN)
        let wrappedTag = wrappedKey.suffix(Self.TAG_LEN)
        let dataKey: Data
        do {
            let nonceObj = try AES.GCM.Nonce(data: wrapNonce)
            let box = try AES.GCM.SealedBox(nonce: nonceObj, ciphertext: wrappedCt, tag: wrappedTag)
            dataKey = try AES.GCM.open(box, using: kek)
        } catch {
            throw CCError.keyUnwrapFailed(error.localizedDescription)
        }
        guard dataKey.count == 32 else { throw CCError.keyUnwrapFailed("K wrong size") }

        return ["keyB64": dataKey.base64EncodedString()]
    }

    private func hkdfKEK(sharedSecret: Data) -> SymmetricKey {
        let okm = hkdfSha256(
            ikm: sharedSecret,
            salt: Self.HKDF_SALT,
            info: Self.HKDF_INFO,
            outputByteCount: 32
        )
        return SymmetricKey(data: okm)
    }

    // RFC 5869 HKDF-SHA256, hand-rolled to support iOS 13.x where CryptoKit's
    // HKDF helper isn't available. Uses HMAC<SHA256> which is iOS 13+.
    private func hkdfSha256(ikm: Data, salt: Data, info: Data, outputByteCount: Int) -> Data {
        // Extract: PRK = HMAC(salt, IKM)
        let saltKey = SymmetricKey(data: salt)
        let prkRaw = HMAC<SHA256>.authenticationCode(for: ikm, using: saltKey)
        let prkKey = SymmetricKey(data: Data(prkRaw))

        // Expand: T(N) = HMAC(PRK, T(N-1) || info || N)
        let blockCount = (outputByteCount + 31) / 32
        var okm = Data()
        var prev = Data()
        for i in 1...blockCount {
            var input = Data()
            input.append(prev)
            input.append(info)
            input.append(UInt8(i))
            let t = HMAC<SHA256>.authenticationCode(for: input, using: prkKey)
            let tData = Data(t)
            okm.append(tData)
            prev = tData
        }
        return okm.prefix(outputByteCount)
    }

    private func secKeyToHex(_ key: SecKey?) throws -> String {
        guard let k = key else { throw CCError.ecdhFailed("nil pubkey") }
        var error: Unmanaged<CFError>?
        guard let rep = SecKeyCopyExternalRepresentation(k, &error) as Data? else {
            let detail = error?.takeRetainedValue().localizedDescription ?? "external rep"
            throw CCError.ecdhFailed(detail)
        }
        return rep.map { String(format: "%02x", $0) }.joined()
    }

    // MARK: - Format helpers

    private func u32be(_ v: UInt32) -> [UInt8] {
        return [
            UInt8((v >> 24) & 0xff),
            UInt8((v >> 16) & 0xff),
            UInt8((v >> 8) & 0xff),
            UInt8(v & 0xff),
        ]
    }

    private func u64be(_ v: UInt64) -> [UInt8] {
        return (0..<8).reversed().map { UInt8((v >> (UInt64($0) * 8)) & 0xff) }
    }

    private func readU32be(_ d: Data, _ at: Int) -> UInt32 {
        return (UInt32(d[at]) << 24) |
               (UInt32(d[at + 1]) << 16) |
               (UInt32(d[at + 2]) << 8) |
               UInt32(d[at + 3])
    }

    private func readU64be(_ d: Data, _ at: Int) -> UInt64 {
        var v: UInt64 = 0
        for i in 0..<8 { v = (v << 8) | UInt64(d[at + i]) }
        return v
    }

    private func dataFromHex(_ hex: String) -> Data? {
        let h = hex.lowercased()
        if h.count % 2 != 0 { return nil }
        var data = Data(capacity: h.count / 2)
        var idx = h.startIndex
        while idx < h.endIndex {
            let next = h.index(idx, offsetBy: 2)
            guard let byte = UInt8(h[idx..<next], radix: 16) else { return nil }
            data.append(byte)
            idx = next
        }
        return data
    }

    private func makeUlid() -> String {
        // Crockford base32 of 16 random bytes; not standards-compliant ULID, fine as placeholder.
        let alphabet: [Character] = Array("0123456789ABCDEFGHJKMNPQRSTVWXYZ")
        var bytes = [UInt8](repeating: 0, count: 16)
        _ = SecRandomCopyBytes(kSecRandomDefault, 16, &bytes)
        var out = ""
        for b in bytes {
            out.append(alphabet[Int(b >> 3)])
            out.append(alphabet[Int(b & 0x1f)])
        }
        return String(out.prefix(26))
    }

    private func sha256Hex(filePath: String) throws -> String {
        let handle = try FileHandle(forReadingFrom: URL(fileURLWithPath: filePath))
        defer { try? handle.close() }
        var hasher = SHA256()
        while true {
            let chunk = handle.readData(ofLength: 64 * 1024)
            if chunk.isEmpty { break }
            hasher.update(data: chunk)
        }
        let digest = hasher.finalize()
        return digest.map { String(format: "%02x", $0) }.joined()
    }

    private func canonicalJson(metadata: [String: Any]) throws -> String {
        // Manually emit in fixed key order: version, video_id, sender_pubkey, aes_chunk_size, recipients[]
        var s = "{"
        s += "\"version\":\(metadata["version"] as? Int ?? 1),"
        s += "\"video_id\":\(jsonString(metadata["video_id"] as? String ?? "")),"
        s += "\"sender_pubkey\":\(jsonString(metadata["sender_pubkey"] as? String ?? "")),"
        s += "\"aes_chunk_size\":\(metadata["aes_chunk_size"] as? Int ?? Self.CHUNK_SIZE),"
        s += "\"recipients\":["
        let recipients = metadata["recipients"] as? [[String: Any]] ?? []
        for (i, r) in recipients.enumerated() {
            if i > 0 { s += "," }
            s += "{"
            s += "\"label\":\(jsonString(r["label"] as? String ?? "")),"
            s += "\"recipient_pubkey\":\(jsonString(r["recipient_pubkey"] as? String ?? "")),"
            s += "\"wrap_nonce\":\(jsonString(r["wrap_nonce"] as? String ?? "")),"
            s += "\"wrapped_key\":\(jsonString(r["wrapped_key"] as? String ?? ""))"
            s += "}"
        }
        s += "]}"
        return s
    }

    private func jsonString(_ s: String) -> String {
        var out = "\""
        for c in s {
            switch c {
            case "\"": out += "\\\""
            case "\\": out += "\\\\"
            case "\n": out += "\\n"
            case "\r": out += "\\r"
            case "\t": out += "\\t"
            default:
                if c.asciiValue != nil && c.asciiValue! < 0x20 {
                    out += String(format: "\\u%04x", c.asciiValue!)
                } else {
                    out.append(c)
                }
            }
        }
        out += "\""
        return out
    }
}
