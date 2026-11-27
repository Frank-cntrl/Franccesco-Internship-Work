import Foundation

extension Data {
    /// Returns a base64url-encoded string (RFC 4648 Section 5).
    /// Replaces `+` with `-`, `/` with `_`, and strips `=` padding.
    func base64urlEncodedString() -> String {
        base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    /// Decode a base64url-encoded string (RFC 4648 Section 5).
    /// Restores `+`/`/` from `-`/`_` and re-pads with `=`.
    init?(base64urlEncoded string: String) {
        var base64 = string
            .replacingOccurrences(of: "-", with: "+")
            .replacingOccurrences(of: "_", with: "/")
        while base64.count % 4 != 0 { base64.append("=") }
        self.init(base64Encoded: base64)
    }
}
