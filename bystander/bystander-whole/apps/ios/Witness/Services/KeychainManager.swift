import Foundation
import os.log
import Security

private let log = Logger(subsystem: "witness.video", category: "Keychain")

/// Errors from Keychain operations.
enum KeychainError: Error, Equatable {
    case unableToStore
    case unableToRetrieve
    case unableToDelete
    case unexpectedStatus(OSStatus)
}

/// Thin wrapper around iOS Keychain for secure storage.
///
/// All items use kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
/// (available after first unlock, not included in backups/migrations).
/// ThisDeviceOnly prevents iCloud Keychain sync and device migration.
/// kSecAttrSynchronizable is explicitly set to false on every query
/// to prevent accidental iCloud sync (E-7).
///
/// Task 3.2: ~50 lines per spec. Conforms to KeychainManagerProtocol
/// defined in tests for dependency injection.
final class KeychainManager: KeychainManagerProtocol {

    private let service: String

    init(service: String = "org.witness.app") {
        self.service = service
    }

    // MARK: - String methods

    func set(_ value: String, forKey key: String) throws {
        guard let data = value.data(using: .utf8) else {
            throw KeychainError.unableToStore
        }

        // Delete existing item first (update = delete + add)
        try? delete(forKey: key)

        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
            kSecAttrSynchronizable as String: false
        ]

        let status = SecItemAdd(query as CFDictionary, nil)
        guard status == errSecSuccess else {
            throw KeychainError.unexpectedStatus(status)
        }
    }

    func get(forKey key: String) throws -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
            kSecAttrSynchronizable as String: false
        ]

        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)

        if status == errSecItemNotFound {
            return nil
        }

        guard status == errSecSuccess, let data = result as? Data else {
            throw KeychainError.unexpectedStatus(status)
        }

        return String(data: data, encoding: .utf8)
    }

    // MARK: - Binary Data methods

    func setData(_ value: Data, forKey key: String) throws {
        // Delete existing item first (update = delete + add)
        try? delete(forKey: key)

        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
            kSecValueData as String: value,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
            kSecAttrSynchronizable as String: false
        ]

        let status = SecItemAdd(query as CFDictionary, nil)
        guard status == errSecSuccess else {
            log.error("setData: key=\(key, privacy: .public) failed OSStatus=\(status)")
            throw KeychainError.unexpectedStatus(status)
        }
        log.info("setData: key=\(key, privacy: .public) \(value.count) bytes")
    }

    func getData(forKey key: String) throws -> Data? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
            kSecAttrSynchronizable as String: false
        ]

        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)

        if status == errSecItemNotFound {
            log.info("getData: key=\(key, privacy: .public) not found")
            return nil
        }

        guard status == errSecSuccess, let data = result as? Data else {
            log.error("getData: key=\(key, privacy: .public) error OSStatus=\(status)")
            throw KeychainError.unexpectedStatus(status)
        }

        log.info("getData: key=\(key, privacy: .public) \(data.count) bytes")
        return data
    }

    // MARK: - Delete methods

    func delete(forKey key: String) throws {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
            kSecAttrSynchronizable as String: false
        ]

        let status = SecItemDelete(query as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else {
            log.error("delete: key=\(key, privacy: .public) failed OSStatus=\(status)")
            throw KeychainError.unexpectedStatus(status)
        }
        log.info("delete: key=\(key, privacy: .public) ok")
    }

    func deleteAll() throws {
        log.info("deleteAll: removing all items for service=\(self.service, privacy: .public)")
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrSynchronizable as String: false
        ]

        let status = SecItemDelete(query as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else {
            log.error("deleteAll: failed OSStatus=\(status)")
            throw KeychainError.unexpectedStatus(status)
        }
        log.info("deleteAll: ok")
    }

}
