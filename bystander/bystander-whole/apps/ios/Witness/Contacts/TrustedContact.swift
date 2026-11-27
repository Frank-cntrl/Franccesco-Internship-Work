import Foundation

enum ContactStatus: String, Codable {
    case pending
    case active
    case revoked
}

struct TrustedContact: Codable, Equatable, Identifiable {
    let id: String          // UUID string
    var displayName: String
    let inboxId: String
    var x25519Pubkey: Data? // 32 bytes, nil while pending
    let revokeToken: Data   // 32 bytes
    var status: ContactStatus
    let createdAt: Date
}
