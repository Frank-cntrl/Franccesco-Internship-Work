import Foundation
import os

/// ViewModel for the contact list screen.
///
/// Wraps ContactStore for the "My Contacts" (sharer) section and reads
/// claimed inbox credentials from Keychain for the "Shared With Me" (contact) section.
///
/// Drives sync-on-appear: when the view appears, pending contacts are polled
/// for claimed status via the backend.
@MainActor
final class ContactListViewModel: ObservableObject {
    @Published var myContacts: [TrustedContact] = []
    @Published var sharedInboxes: [SharedInboxInfo] = []
    @Published var isLoading = false

    private let contactStore: ContactStore
    private let contactsAPI: ContactsAPIClientProtocol
    private let keychainManager: KeychainManagerProtocol
    private let userId: String
    private let log = Logger(subsystem: "witness.video", category: "ContactListViewModel")

    /// Info about a claimed inbox (contact role).
    struct SharedInboxInfo: Identifiable {
        var id: String { inboxId }
        let inboxId: String
        let accessSecret: Data
        let sharerDisplayName: String
    }

    init(
        contactStore: ContactStore,
        contactsAPI: ContactsAPIClientProtocol,
        keychainManager: KeychainManagerProtocol,
        userId: String
    ) {
        self.contactStore = contactStore
        self.contactsAPI = contactsAPI
        self.keychainManager = keychainManager
        self.userId = userId
    }

    /// Load contacts from ContactStore (sharer role).
    func loadContacts() {
        myContacts = contactStore.allContacts()
    }

    /// Load claimed inboxes from Keychain index (contact role).
    ///
    /// Reads the `witness_claimed_inboxes_<userId>` index key, then fetches
    /// each inbox's stored credentials from `witness_shared_inbox_<inboxId>`.
    func loadSharedInboxes() {
        let indexKey = "witness_claimed_inboxes_\(userId)"
        var result: [SharedInboxInfo] = []

        guard let indexData = try? keychainManager.getData(forKey: indexKey),
              let inboxIds = try? JSONDecoder().decode([String].self, from: indexData) else {
            sharedInboxes = []
            return
        }

        for inboxId in inboxIds {
            let credKey = "witness_shared_inbox_\(inboxId)"
            guard let cred = try? keychainManager.getData(forKey: credKey),
                  let json = try? JSONSerialization.jsonObject(with: cred) as? [String: Any],
                  let accessSecretB64 = json["access_secret"] as? String,
                  let accessSecret = Data(base64urlEncoded: accessSecretB64),
                  let sharerName = json["sharer_display_name"] as? String else {
                log.warning("loadSharedInboxes: skipping inbox \(inboxId, privacy: .public) — missing or invalid credentials")
                continue
            }

            result.append(SharedInboxInfo(
                inboxId: inboxId,
                accessSecret: accessSecret,
                sharerDisplayName: sharerName
            ))
        }

        sharedInboxes = result
    }

    /// Sync pending contacts with the backend (poll for claimed status).
    func syncPendingContacts(accessToken: String?) async {
        isLoading = true
        defer { isLoading = false }

        await contactStore.syncPendingContacts(api: contactsAPI, accessToken: accessToken)
        loadContacts()
    }

    /// Convenience: reload everything.
    func refresh(accessToken: String?) async {
        loadContacts()
        loadSharedInboxes()
        await syncPendingContacts(accessToken: accessToken)
    }

    // MARK: - Claimed Inbox Index

    /// Append an inbox ID to the claimed inboxes index in Keychain.
    /// Called after successfully claiming an invite.
    static func addClaimedInbox(
        inboxId: String,
        keychainManager: KeychainManagerProtocol,
        userId: String
    ) {
        let indexKey = "witness_claimed_inboxes_\(userId)"

        var inboxIds: [String] = []
        if let existingData = try? keychainManager.getData(forKey: indexKey),
           let existing = try? JSONDecoder().decode([String].self, from: existingData) {
            inboxIds = existing
        }

        guard !inboxIds.contains(inboxId) else { return }
        inboxIds.append(inboxId)

        if let encoded = try? JSONEncoder().encode(inboxIds) {
            try? keychainManager.setData(encoded, forKey: indexKey)
        }
    }
}
