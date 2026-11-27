import Foundation
import os

/// Errors from ContactStore operations.
enum ContactStoreError: Error, Equatable {
    case contactLimitReached
    case contactNotFound
    case persistenceError(String)
}

/// Manages trusted contacts persisted in Keychain as a single JSON blob.
///
/// Storage key: `witness_contacts_<userId>` — isolated per user.
/// Pattern follows VaultManager's saveCacheBundle/loadCacheBundle using
/// KeychainManagerProtocol.setData/getData.
@MainActor
final class ContactStore {
    static let maxContacts = 3

    private let keychainManager: KeychainManagerProtocol
    private let userId: String
    private let log = Logger(subsystem: "witness.video", category: "ContactStore")

    private var keychainKey: String { "witness_contacts_\(userId)" }

    init(keychainManager: KeychainManagerProtocol, userId: String) {
        self.keychainManager = keychainManager
        self.userId = userId
    }

    /// Add a contact. Throws `contactLimitReached` if already at max.
    /// Idempotent: silently returns if a contact with the same inboxId already exists.
    func addContact(_ contact: TrustedContact) throws {
        var contacts = loadContacts()
        guard !contacts.contains(where: { $0.inboxId == contact.inboxId }) else {
            log.info("addContact: duplicate inboxId=\(contact.inboxId, privacy: .public), skipping")
            return
        }
        guard contacts.count < ContactStore.maxContacts else {
            log.warning("addContact: limit reached (\(ContactStore.maxContacts))")
            throw ContactStoreError.contactLimitReached
        }
        contacts.append(contact)
        try saveContacts(contacts)
        log.info("addContact: id=\(contact.id, privacy: .public) total=\(contacts.count)")
    }

    /// Returns contacts where status == .active.
    func getActiveContacts() -> [TrustedContact] {
        loadContacts().filter { $0.status == .active }
    }

    /// Returns all contacts regardless of status.
    func allContacts() -> [TrustedContact] {
        loadContacts()
    }

    /// Update the status of a contact by ID.
    func updateStatus(contactId: String, status: ContactStatus) throws {
        var contacts = loadContacts()
        guard let index = contacts.firstIndex(where: { $0.id == contactId }) else {
            throw ContactStoreError.contactNotFound
        }
        contacts[index].status = status
        try saveContacts(contacts)
        log.info("updateStatus: id=\(contactId, privacy: .public) → \(status.rawValue, privacy: .public)")
    }

    /// Update the X25519 public key of a contact by ID.
    func updatePubkey(contactId: String, pubkey: Data) throws {
        var contacts = loadContacts()
        guard let index = contacts.firstIndex(where: { $0.id == contactId }) else {
            throw ContactStoreError.contactNotFound
        }
        contacts[index].x25519Pubkey = pubkey
        try saveContacts(contacts)
        log.info("updatePubkey: id=\(contactId, privacy: .public) \(pubkey.count) bytes")
    }

    // MARK: - Sync

    /// Poll pending contacts for claimed status and update store.
    ///
    /// Best-effort: errors for individual contacts are logged but don't
    /// propagate — other contacts still sync. Only contacts with `.pending`
    /// status are checked; `.active` and `.revoked` are skipped.
    func syncPendingContacts(api: ContactsAPIClientProtocol, accessToken: String?) async {
        let pendingContacts = allContacts().filter { $0.status == .pending }
        for contact in pendingContacts {
            do {
                let result = try await api.checkInboxStatus(
                    inboxId: contact.inboxId,
                    revokeToken: contact.revokeToken,
                    accessToken: accessToken
                )
                if result.claimed, let pubkey = result.x25519Pubkey {
                    guard pubkey.count == 32 else {
                        log.error("Invalid pubkey length for contact \(contact.id, privacy: .private): \(pubkey.count)")
                        continue
                    }
                    try updatePubkey(contactId: contact.id, pubkey: pubkey)
                    try updateStatus(contactId: contact.id, status: .active)
                }
            } catch {
                log.error("Sync failed for contact \(contact.id, privacy: .private): \(error.localizedDescription, privacy: .public)")
                // Best-effort — skip and retry next time
            }
        }
    }

    // MARK: - Private Helpers

    private func loadContacts() -> [TrustedContact] {
        do {
            guard let data = try keychainManager.getData(forKey: keychainKey) else {
                return []
            }
            return try JSONDecoder().decode([TrustedContact].self, from: data)
        } catch {
            log.error("loadContacts: failed — \(error.localizedDescription, privacy: .public)")
            return []
        }
    }

    private func saveContacts(_ contacts: [TrustedContact]) throws {
        do {
            let data = try JSONEncoder().encode(contacts)
            try keychainManager.setData(data, forKey: keychainKey)
        } catch {
            log.error("saveContacts: failed — \(error.localizedDescription, privacy: .public)")
            throw ContactStoreError.persistenceError(error.localizedDescription)
        }
    }
}
