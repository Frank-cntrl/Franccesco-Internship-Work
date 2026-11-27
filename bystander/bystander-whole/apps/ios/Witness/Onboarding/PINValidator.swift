import Foundation

/// Validates and sanitizes PIN input for the Witness app.
///
/// Rules (from design spec Section 5):
/// - 4-6 digits accepted
/// - Numeric only (no letters, punctuation, spaces)
/// - Auto-submit on 6th digit, explicit submit for 4-5
///
/// This is a pure utility struct with no dependencies.
enum PINValidator {

    /// Maximum PIN length.
    static let maxLength = 6

    /// Minimum PIN length.
    static let minLength = 4

    /// Validate a PIN string.
    /// Returns true if the PIN is 4-6 numeric digits.
    static func isValid(_ pin: String) -> Bool {
        let length = pin.count
        guard length >= minLength, length <= maxLength else { return false }
        return pin.allSatisfy { $0.isNumber }
    }

    /// Sanitize a PIN input string.
    /// Strips non-digit characters and clamps to maxLength.
    static func sanitize(_ input: String) -> String {
        let digitsOnly = input.filter { $0.isNumber }
        if digitsOnly.count > maxLength {
            return String(digitsOnly.prefix(maxLength))
        }
        return digitsOnly
    }
}
