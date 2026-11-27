import CryptoKit
import Foundation
import os

enum AddContactState: Equatable {
    case enterName
    case creatingInbox
    case shareLinkReady(URL)
    case error(String)
}

@MainActor
final class AddContactViewModel: ObservableObject {
    @Published var state: AddContactState = .enterName
    @Published var displayName: String = ""

    private let contactStore: ContactStore
    private let contactsAPI: ContactsAPIClientProtocol
    private let keychainManager: KeychainManagerProtocol
    private let userId: String
    private let sharerEmail: String
    private let tokenProvider: TokenProviding
    private let log = Logger(subsystem: "witness.video", category: "AddContactViewModel")

    init(
        contactStore: ContactStore,
        contactsAPI: ContactsAPIClientProtocol,
        keychainManager: KeychainManagerProtocol,
        userId: String,
        sharerEmail: String,
        tokenProvider: TokenProviding
    ) {
        self.contactStore = contactStore
        self.contactsAPI = contactsAPI
        self.keychainManager = keychainManager
        self.userId = userId
        self.sharerEmail = sharerEmail
        self.tokenProvider = tokenProvider
    }

    func createContact() async {
        // 1. Validate displayName
        let trimmed = displayName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, trimmed.count <= 50 else {
            log.warning("createContact: invalid name (length=\(trimmed.count))")
            state = .error("Name must be 1-50 characters")
            return
        }

        // 2. Generate revoke_token (32 random bytes)
        var revokeToken = Data(count: 32)
        let revokeStatus = revokeToken.withUnsafeMutableBytes { ptr in
            SecRandomCopyBytes(kSecRandomDefault, 32, ptr.baseAddress!)
        }
        guard revokeStatus == errSecSuccess else {
            log.error("createContact: SecRandomCopyBytes failed for revoke_token")
            state = .error("Failed to generate secure token")
            return
        }

        // 3. Generate access_secret (32 random bytes)
        var accessSecret = Data(count: 32)
        let accessStatus = accessSecret.withUnsafeMutableBytes { ptr in
            SecRandomCopyBytes(kSecRandomDefault, 32, ptr.baseAddress!)
        }
        guard accessStatus == errSecSuccess else {
            log.error("createContact: SecRandomCopyBytes failed for access_secret")
            state = .error("Failed to generate secure token")
            return
        }

        // 4. Compute SHA-256(revoke_token) -> lowercase hex
        let hash = SHA256.hash(data: revokeToken)
        let revokeTokenHash = hash.map { String(format: "%02x", $0) }.joined()

        // 5. Transition to .creatingInbox
        state = .creatingInbox

        do {
            // Get fresh JWT
            let accessToken = try await tokenProvider.getFreshToken()

            // 6. Call createInbox
            let (inboxId, locator) = try await contactsAPI.createInbox(
                revokeTokenHash: revokeTokenHash,
                accessToken: accessToken
            )

            // 7. Read sharer's X25519 public key from Keychain
            let pubkeyKey = "witness_x25519_pubkey_\(userId)"
            guard let sharerPubkey = try keychainManager.getData(forKey: pubkeyKey) else {
                log.error("createContact: X25519 pubkey not found in Keychain")
                state = .error("Vault initialization required")
                return
            }

            // 8. Build claim_bundle JSON
            let claimBundle: [String: Any] = [
                "access_secret": accessSecret.base64urlEncodedString(),
                "inbox_id": inboxId,
                "sharer_x25519_pubkey": sharerPubkey.base64urlEncodedString(),
                "sharer_display_name": sharerEmail,
            ]

            // 9. JSON-encode -> base64url-encode -> fragment
            let jsonData = try JSONSerialization.data(withJSONObject: claimBundle, options: [.sortedKeys])
            let fragment = jsonData.base64urlEncodedString()

            // 10. Construct URL
            guard let url = URL(string: "https://witness.app/invite/\(locator)#\(fragment)") else {
                log.error("createContact: failed to construct invite URL")
                state = .error("Failed to create invite link")
                return
            }

            // 11. Save contact to ContactStore
            let contact = TrustedContact(
                id: UUID().uuidString,
                displayName: trimmed,
                inboxId: inboxId,
                x25519Pubkey: nil,
                revokeToken: revokeToken,
                status: .pending,
                createdAt: Date()
            )
            try contactStore.addContact(contact)

            // 12. Transition to .shareLinkReady
            state = .shareLinkReady(url)
            log.info("createContact: success, inbox=\(inboxId, privacy: .public)")

        } catch {
            log.error("createContact: failed — \(error.localizedDescription, privacy: .public)")
            state = .error("Failed to create contact")
        }
    }
}
