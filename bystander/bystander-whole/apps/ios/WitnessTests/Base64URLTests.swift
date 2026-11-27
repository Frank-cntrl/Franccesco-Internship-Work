import XCTest
@testable import Witness

final class Base64URLTests: XCTestCase {

    /// Data([0xfb, 0xff, 0xfe]) base64 is "+//+" which base64url should be "-__-".
    func testBase64URLCharacterSubstitution() {
        let data = Data([0xfb, 0xff, 0xfe])
        XCTAssertEqual(data.base64urlEncodedString(), "-__-",
            "base64url must replace + with - and / with _")
    }

    /// Data([0x01]) base64 is "AQ==" which base64url should be "AQ" (padding stripped).
    func testBase64URLPaddingStripped() {
        let data = Data([0x01])
        XCTAssertEqual(data.base64urlEncodedString(), "AQ",
            "base64url must strip = padding")
    }

    /// Empty data produces empty string.
    func testBase64URLEmptyData() {
        let data = Data()
        XCTAssertEqual(data.base64urlEncodedString(), "",
            "Empty data should produce empty base64url string")
    }
}
