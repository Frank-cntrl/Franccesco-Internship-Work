import SwiftUI
import os

/// Contact management screen with two roles visible:
///
/// 1. **My Contacts** (sharer role): contacts the user has invited, with status badges.
///    "Add Contact" button disabled at 3 contacts (ContactStore.maxContacts).
/// 2. **Shared With Me** (contact role): inboxes the user has claimed.
///    Tap to navigate to SharedVideosView.
/// 3. **Paste Invite Link**: text field + button for claiming invites.
struct ContactListView: View {
    @ObservedObject var viewModel: ContactListViewModel
    @State private var showAddContact = false
    @State private var showClaimInvite = false

    // Dependencies passed through for child views
    let contactStore: ContactStore
    let contactsAPI: ContactsAPIClientProtocol
    let keychainManager: KeychainManagerProtocol
    let userId: String
    let sharerEmail: String
    let tokenProvider: TokenProviding
    let videoService: VideoServiceProtocol
    let vault: CryptoVault
    let deviceSigner: DeviceSignerProtocol

    /// Injectable keypair derivation for ClaimInviteViewModel.
    var deriveKeypair: (String) throws -> Data = { _ in
        throw NSError(domain: "witness.video", code: 1,
                      userInfo: [NSLocalizedDescriptionKey: "deriveKeypair not configured"])
    }

    var body: some View {
        NavigationView {
            List {
                myContactsSection
                sharedWithMeSection
                claimInviteSection
            }
            .navigationTitle("Contacts")
            .onAppear {
                viewModel.loadContacts()
                viewModel.loadSharedInboxes()
            }
            .task {
                let token = try? await tokenProvider.getFreshToken()
                await viewModel.syncPendingContacts(accessToken: token)
            }
            .refreshable {
                let token = try? await tokenProvider.getFreshToken()
                await viewModel.refresh(accessToken: token)
            }
            .sheet(isPresented: $showAddContact) {
                NavigationView {
                    AddContactView(viewModel: AddContactViewModel(
                        contactStore: contactStore,
                        contactsAPI: contactsAPI,
                        keychainManager: keychainManager,
                        userId: userId,
                        sharerEmail: sharerEmail,
                        tokenProvider: tokenProvider
                    ))
                    .toolbar(content: {
                        ToolbarItem(placement: .cancellationAction) {
                            Button("Cancel") { showAddContact = false }
                        }
                    })
                }
                .onDisappear {
                    viewModel.loadContacts()
                }
            }
            .sheet(isPresented: $showClaimInvite) {
                NavigationView {
                    ClaimInviteView(viewModel: ClaimInviteViewModel(
                        keychainManager: keychainManager,
                        contactsAPI: contactsAPI,
                        tokenProvider: tokenProvider,
                        userId: userId,
                        deriveKeypair: deriveKeypair
                    ))
                    .toolbar(content: {
                        ToolbarItem(placement: .cancellationAction) {
                            Button("Cancel") { showClaimInvite = false }
                        }
                    })
                }
                .onDisappear {
                    viewModel.loadSharedInboxes()
                }
            }
        }
        .navigationViewStyle(.stack)
    }

    // MARK: - My Contacts Section

    private var myContactsSection: some View {
        Section {
            if viewModel.myContacts.isEmpty {
                Text("No contacts yet")
                    .foregroundColor(.secondary)
            } else {
                ForEach(viewModel.myContacts) { contact in
                    contactRow(contact)
                }
            }

            Button {
                showAddContact = true
            } label: {
                Label("Add Contact", systemImage: "person.badge.plus")
            }
            .disabled(viewModel.myContacts.count >= ContactStore.maxContacts)
        } header: {
            Text("My Contacts")
        } footer: {
            if viewModel.myContacts.count >= ContactStore.maxContacts {
                Text("Maximum of \(ContactStore.maxContacts) contacts reached.")
            }
        }
    }

    private func contactRow(_ contact: TrustedContact) -> some View {
        HStack {
            VStack(alignment: .leading, spacing: 4) {
                Text(contact.displayName)
                    .font(.body)
                Text(statusLabel(for: contact.status))
                    .font(.caption)
                    .foregroundColor(statusColor(for: contact.status))
            }
            Spacer()
            statusIcon(for: contact.status)
        }
        .padding(.vertical, 2)
    }

    private func statusLabel(for status: ContactStatus) -> String {
        switch status {
        case .pending: return "Pending"
        case .active: return "Active"
        case .revoked: return "Revoked"
        }
    }

    private func statusColor(for status: ContactStatus) -> Color {
        switch status {
        case .pending: return .orange
        case .active: return .green
        case .revoked: return .red
        }
    }

    private func statusIcon(for status: ContactStatus) -> some View {
        Group {
            switch status {
            case .pending:
                Image(systemName: "clock")
                    .foregroundColor(.orange)
            case .active:
                Image(systemName: "checkmark.circle.fill")
                    .foregroundColor(.green)
            case .revoked:
                Image(systemName: "xmark.circle.fill")
                    .foregroundColor(.red)
            }
        }
    }

    // MARK: - Shared With Me Section

    private var sharedWithMeSection: some View {
        Section {
            if viewModel.sharedInboxes.isEmpty {
                Text("No shared videos yet")
                    .foregroundColor(.secondary)
            } else {
                ForEach(viewModel.sharedInboxes) { inbox in
                    NavigationLink {
                        SharedVideosView(
                            inboxId: inbox.inboxId,
                            accessSecret: inbox.accessSecret,
                            sharerName: inbox.sharerDisplayName,
                            videoService: videoService,
                            tokenProvider: tokenProvider,
                            vault: vault
                        )
                    } label: {
                        HStack {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(inbox.sharerDisplayName)
                                    .font(.body)
                                Text("Tap to view shared videos")
                                    .font(.caption)
                                    .foregroundColor(.secondary)
                            }
                            Spacer()
                            Image(systemName: "video.fill")
                                .foregroundColor(.blue)
                        }
                    }
                }
            }
        } header: {
            Text("Shared With Me")
        }
    }

    // MARK: - Claim Invite Section

    private var claimInviteSection: some View {
        Section {
            Button {
                showClaimInvite = true
            } label: {
                Label("Claim Invite Link", systemImage: "link.badge.plus")
            }
        } header: {
            Text("Claim Invite")
        } footer: {
            Text("Paste an invite link from someone who wants to share their videos with you.")
        }
    }
}
