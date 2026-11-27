import Foundation

/// Formats recovery codes for display and clipboard copy.
///
/// Recovery codes are 256-bit values encoded as Crockford Base32:
/// 52 display characters + 1 check digit = 53 characters total.
///
/// Display: 13 groups of 4 characters (check digit NOT shown).
/// Clipboard: Full code with dashes including check digit.
///
/// Crockford Base32 alphabet: 0123456789ABCDEFGHJKMNPQRSTVWXYZ
/// Excluded: I, L, O, U (ambiguous characters).
enum RecoveryCodeFormatter {

    /// Group size for display and clipboard formatting.
    static let groupSize = 4

    /// Number of display groups (excluding check digit).
    static let displayGroupCount = 13

    /// Number of display characters (excluding check digit).
    static let displayCharCount = displayGroupCount * groupSize  // 52

    /// Format a raw recovery code into groups of 4 for display.
    /// Takes the first 52 characters (stripping check digit for display).
    /// Returns an array of 13 strings, each 4 characters.
    static func formatGroups(_ rawCode: String) -> [String] {
        splitIntoGroups(String(rawCode.prefix(displayCharCount)))
    }

    /// Format a raw recovery code with dashes for clipboard copy.
    /// Includes the check digit. Format: A3K7-WN8P-R2FX-...-V5DH-M5
    static func formatWithDashes(_ rawCode: String) -> String {
        splitIntoGroups(rawCode).joined(separator: "-")
    }

    /// Split a string into groups of `groupSize` characters.
    private static func splitIntoGroups(_ string: String) -> [String] {
        var groups: [String] = []
        var index = string.startIndex
        while index < string.endIndex {
            let end = string.index(index, offsetBy: groupSize, limitedBy: string.endIndex) ?? string.endIndex
            groups.append(String(string[index..<end]))
            index = end
        }
        return groups
    }
}
