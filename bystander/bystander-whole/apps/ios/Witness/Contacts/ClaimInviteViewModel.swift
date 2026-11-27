import CryptoKit
import Foundation
import os

// MARK: - Claim Invite State

enum ClaimInviteState: Equatable {
    case idle
    case confirmClaim(sharerName: String)
    case claiming
    case claimed(inboxId: String)
    case error(String)
}

// MARK: - Claim Bundle

struct ClaimBundle: Equatable {
    let accessSecret: Data      // 32 bytes
    let inboxId: String
    let sharerX25519Pubkey: Data // 32 bytes
    let sharerDisplayName: String
    let locator: String          // from URL path
}

// MARK: - ClaimInviteViewModel

@MainActor
final class ClaimInviteViewModel: ObservableObject {
    @Published var state: ClaimInviteState = .idle
    @Published var inviteURLString: String = ""

    private let keychainManager: KeychainManagerProtocol
    private let contactsAPI: ContactsAPIClientProtocol
    private let tokenProvider: TokenProviding
    private let userId: String
    private let log = Logger(subsystem: "witness.video", category: "ClaimInviteViewModel")

    /// Injectable keypair derivation. In production, wraps `Witness.deriveInboxX25519Keypair`.
    /// Returns the 32-byte derived public key for the given inbox ID.
    var deriveKeypair: (String) throws -> Data

    /// Parsed claim bundle, stored between parse and claim steps.
    private var claimBundle: ClaimBundle?

    init(
        keychainManager: KeychainManagerProtocol,
        contactsAPI: ContactsAPIClientProtocol,
        tokenProvider: TokenProviding,
        userId: String,
        deriveKeypair: @escaping (String) throws -> Data = { _ in
            throw NSError(domain: "witness.video", code: 1,
                          userInfo: [NSLocalizedDescriptionKey: "deriveKeypair not configured"])
        }
    ) {
        self.keychainManager = keychainManager
        self.contactsAPI = contactsAPI
        self.tokenProvider = tokenProvider
        self.userId = userId
        self.deriveKeypair = deriveKeypair
    }

    // MARK: - Parse

    /// Parse the invite URL string and extract the claim bundle from the fragment.
    /// Transitions to `.confirmClaim(sharerName)` on success, `.error` on failure,
    /// or `.claimed(inboxId)` if already claimed.
    func parseInviteURL() {
        guard let url = URL(string: inviteURLString),
              let fragment = url.fragment, !fragment.isEmpty else {
            log.warning("parseInviteURL: missing or empty fragment")
            state = .error("Invalid invite link")
            return
        }

        // Extract locator from path: last component after /invite/
        let pathComponents = url.pathComponents
        guard let inviteIndex = pathComponents.firstIndex(of: "invite"),
              inviteIndex + 1 < pathComponents.count else {
            log.warning("parseInviteURL: no locator in path")
            state = .error("Invalid invite link")
            return
        }
        let locator = pathComponents[inviteIndex + 1]

        // Decode fragment as base64url -> JSON
        guard let fragmentData = Data(base64urlEncoded: fragment),
              let json = try? JSONSerialization.jsonObject(with: fragmentData) as? [String: Any] else {
            log.warning("parseInviteURL: invalid base64url or JSON in fragment")
            state = .error("Invalid invite link")
            return
        }

        // Extract fields
        guard let accessSecretB64 = json["access_secret"] as? String,
              let accessSecret = Data(base64urlEncoded: accessSecretB64),
              let inboxId = json["inbox_id"] as? String,
              let sharerPubkeyB64 = json["sharer_x25519_pubkey"] as? String,
              let sharerPubkey = Data(base64urlEncoded: sharerPubkeyB64),
              let sharerName = json["sharer_display_name"] as? String else {
            log.warning("parseInviteURL: missing required fields in claim bundle")
            state = .error("Invalid invite link")
            return
        }

        // Validate sizes
        guard accessSecret.count == 32 else {
            log.warning("parseInviteURL: access_secret wrong size (\(accessSecret.count))")
            state = .error("Invalid invite link")
            return
        }
        guard sharerPubkey.count == 32 else {
            log.warning("parseInviteURL: sharer_x25519_pubkey wrong size (\(sharerPubkey.count))")
            state = .error("Invalid invite link")
            return
        }
        let trimmedName = sharerName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedName.isEmpty, trimmedName.count <= 50 else {
            log.warning("parseInviteURL: sharer_display_name invalid (length=\(trimmedName.count))")
            state = .error("Invalid invite link")
            return
        }

        // Check if already claimed
        let keychainKey = "witness_shared_inbox_\(inboxId)"
        if let _ = try? keychainManager.getData(forKey: keychainKey) {
            log.info("parseInviteURL: inbox already claimed — \(inboxId, privacy: .public)")
            state = .claimed(inboxId: inboxId)
            return
        }

        // Store bundle and transition
        let bundle = ClaimBundle(
            accessSecret: accessSecret,
            inboxId: inboxId,
            sharerX25519Pubkey: sharerPubkey,
            sharerDisplayName: trimmedName,
            locator: locator
        )
        claimBundle = bundle
        state = .confirmClaim(sharerName: trimmedName)
    }

    // MARK: - Claim

    /// Execute the claim flow after user confirms.
    /// Transitions to `.claimed(inboxId)` on success, `.error` on failure.
    func claimInvite() async {
        guard case .confirmClaim = state else { return }
        guard let bundle = claimBundle else { return }

        state = .claiming

        // 1. Derive X25519 keypair for this inbox
        let derivedPubkey: Data
        do {
            derivedPubkey = try deriveKeypair(bundle.inboxId)
        } catch {
            log.error("claimInvite: deriveKeypair failed — \(error.localizedDescription, privacy: .public)")
            state = .error("Please set up your account first")
            return
        }

        // 2. Compute SHA-256(access_secret) -> hex string
        let hash = SHA256.hash(data: bundle.accessSecret)
        let accessSecretHash = hash.map { String(format: "%02x", $0) }.joined()

        // 3. Call claim endpoint (D25: authenticated with JWT, not access_secret)
        do {
            let jwt = try await tokenProvider.getFreshToken()
            let serverInboxId = try await contactsAPI.claimInbox(
                locator: bundle.locator,
                accessSecretHash: accessSecretHash,
                x25519Pubkey: derivedPubkey,
                accessToken: jwt
            )

            // Verify server-returned inboxId matches bundle expectation
            if serverInboxId != bundle.inboxId {
                log.error("claimInvite: server returned inboxId=\(serverInboxId, privacy: .public) but bundle had \(bundle.inboxId, privacy: .public)")
            }

            // Use server-returned inboxId as canonical source of truth
            let canonicalInboxId = serverInboxId

            // 4. Store credentials in Keychain
            let credentials: [String: Any] = [
                "access_secret": bundle.accessSecret.base64urlEncodedString(),
                "inbox_id": canonicalInboxId,
                "sharer_display_name": bundle.sharerDisplayName
            ]
            let credentialData = try JSONSerialization.data(withJSONObject: credentials)
            try keychainManager.setData(credentialData, forKey: "witness_shared_inbox_\(canonicalInboxId)")

            // Update the claimed inboxes index so ContactListView can enumerate them
            ContactListViewModel.addClaimedInbox(
                inboxId: canonicalInboxId,
                keychainManager: keychainManager,
                userId: userId
            )

            log.info("claimInvite: success — inbox=\(canonicalInboxId, privacy: .public)")
            state = .claimed(inboxId: canonicalInboxId)
        } catch let error as ContactsAPIError where error == .notFound {
            log.warning("claimInvite: 404 — invite expired or already claimed")
            state = .error("Invite expired or already claimed")
        } catch {
            log.error("claimInvite: failed — \(error.localizedDescription, privacy: .public)")
            state = .error("Failed to claim invite")
        }
    }
}
