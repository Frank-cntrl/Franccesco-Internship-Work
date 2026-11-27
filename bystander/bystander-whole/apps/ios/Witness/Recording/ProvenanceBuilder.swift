import CoreLocation
import Foundation
import UIKit

/// Builds provenance metadata for each encrypted chunk.
///
/// Provenance includes device timestamp, GPS (if available), signing algorithm,
/// and the device's public key. This metadata is serialized as JSON and included
/// in the plaintext wire format (D13) before encryption.
///
/// ## iOS-specific behavior (D29)
/// - `algorithm` is always `"P-256"` (Secure Enclave ECDSA)
/// - `device_public_key` is the X9.62 uncompressed P-256 public key (65 bytes),
///   base64url-encoded without padding (RFC 4648 section 5)
///
/// ## Base64url encoding (RFC 4648 section 5)
/// Standard base64 with `+` -> `-`, `/` -> `_`, no `=` padding.
/// This is JSON-safe and URL-safe, matching JOSE/JWT conventions.
final class ProvenanceBuilder: ProvenanceBuilderProtocol {

    private let signer: DeviceSignerProtocol
    private let locationManager: CLLocationManager?

    /// Base64url-encoded device public key (computed once, cached).
    private lazy var publicKeyBase64url: String = {
        Self.base64urlEncode(signer.publicKey)
    }()

    init(signer: DeviceSignerProtocol, locationManager: CLLocationManager? = nil) {
        self.signer = signer
        self.locationManager = locationManager
    }

    // MARK: - ProvenanceBuilderProtocol

    var signingPublicKey: Data {
        signer.publicKey
    }

    var algorithm: String {
        signer.algorithm
    }

    /// Build provenance metadata for a single chunk.
    ///
    /// - Parameters:
    ///   - sessionId: UUID string identifying the recording session
    ///   - chunkIndex: Zero-based chunk index within the session
    ///   - total: Total number of chunks (set only on the final chunk)
    ///   - cameraPosition: `"front"` or `"back"`, passed from CameraManager
    /// - Returns: ProvenanceInput with all fields populated
    func buildProvenance(
        sessionId: String,
        chunkIndex: UInt32,
        total: UInt32?,
        cameraPosition: String? = nil
    ) -> ProvenanceInput {
        let now = Int64(Date().timeIntervalSince1970 * 1000)

        // GPS data (if location services are available and authorized)
        let location = locationManager?.location
        let gpsTimestamp: Int64? = location.map { Int64($0.timestamp.timeIntervalSince1970 * 1000) }
        let gpsLat: Double? = location?.coordinate.latitude
        let gpsLon: Double? = location?.coordinate.longitude
        let gpsAccuracy: Float? = location.map { Float($0.horizontalAccuracy) }
        let gpsAltitude: Double? = location?.altitude

        // Device metadata
        var systemInfo = utsname()
        uname(&systemInfo)
        let modelIdentifier = withUnsafePointer(to: &systemInfo.machine) {
            $0.withMemoryRebound(to: CChar.self, capacity: 1) {
                String(cString: $0)
            }
        }

        return ProvenanceInput(
            session_id: sessionId,
            chunk_index: chunkIndex,
            total: total,
            os_timestamp: now,
            gps_timestamp: gpsTimestamp,
            gps_lat: gpsLat,
            gps_lon: gpsLon,
            gps_accuracy: gpsAccuracy,
            gps_altitude: gpsAltitude,
            algorithm: signer.algorithm,
            device_public_key: publicKeyBase64url,
            device_manufacturer: "Apple",
            device_model: modelIdentifier,
            os_version: "iOS \(UIDevice.current.systemVersion)",
            camera_position: cameraPosition
        )
    }

    // MARK: - Base64url Encoding

    /// Encode data as base64url without padding (RFC 4648 section 5).
    ///
    /// - `+` -> `-`
    /// - `/` -> `_`
    /// - No `=` padding
    static func base64urlEncode(_ data: Data) -> String {
        data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    /// Decode base64url-encoded string back to Data.
    static func base64urlDecode(_ string: String) -> Data? {
        var base64 = string
            .replacingOccurrences(of: "-", with: "+")
            .replacingOccurrences(of: "_", with: "/")

        // Re-add padding
        let remainder = base64.count % 4
        if remainder > 0 {
            base64.append(String(repeating: "=", count: 4 - remainder))
        }

        return Data(base64Encoded: base64)
    }
}
