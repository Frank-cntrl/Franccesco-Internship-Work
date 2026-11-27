import SwiftUI
import os

/// View for adding a trusted contact by creating an inbox and sharing an invite link.
/// States: enterName -> creatingInbox -> shareLinkReady -> done (dismiss).
struct AddContactView: View {
    @ObservedObject var viewModel: AddContactViewModel
    @Environment(\.dismiss) private var dismiss

    @State private var showShareSheet = false

    private let log = Logger(subsystem: "witness.video", category: "AddContactView")

    var body: some View {
        VStack(spacing: 24) {
            switch viewModel.state {
            case .enterName:
                enterNameView
            case .creatingInbox:
                creatingInboxView
            case .shareLinkReady(let url):
                shareLinkReadyView(url: url)
            case .error(let message):
                errorView(message: message)
            }
        }
        .padding()
        .navigationTitle("Add Contact")
    }

    // MARK: - State Views

    private var enterNameView: some View {
        VStack(spacing: 16) {
            Image(systemName: "person.badge.plus")
                .font(.system(size: 48))
                .foregroundColor(.accentColor)

            Text("Add a trusted contact who can view your recordings")
                .font(.body)
                .foregroundColor(.secondary)
                .multilineTextAlignment(.center)

            TextField("Contact name", text: $viewModel.displayName)
                .textFieldStyle(.roundedBorder)
                .autocapitalization(.words)
                .onChange(of: viewModel.displayName) { newValue in
                    if newValue.count > 50 {
                        viewModel.displayName = String(newValue.prefix(50))
                    }
                }

            Button("Create Invite") {
                Task {
                    await viewModel.createContact()
                }
            }
            .buttonStyle(.borderedProminent)
            .disabled(viewModel.displayName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        }
    }

    private var creatingInboxView: some View {
        VStack(spacing: 16) {
            ProgressView()
                .scaleEffect(1.5)
            Text("Creating invite...")
                .font(.body)
                .foregroundColor(.secondary)
        }
    }

    private func shareLinkReadyView(url: URL) -> some View {
        VStack(spacing: 16) {
            Image(systemName: "checkmark.circle.fill")
                .font(.system(size: 48))
                .foregroundColor(.green)

            Text("Invite created for \(viewModel.displayName.trimmingCharacters(in: .whitespacesAndNewlines))")
                .font(.title3)
                .multilineTextAlignment(.center)

            Text("Send this invite to your contact so they can view your shared videos.")
                .font(.body)
                .foregroundColor(.secondary)
                .multilineTextAlignment(.center)

            Button("Send Invite") {
                showShareSheet = true
            }
            .buttonStyle(.borderedProminent)

            Button("Done") {
                dismiss()
            }
            .buttonStyle(.bordered)
        }
        .sheet(isPresented: $showShareSheet) {
            ShareSheet(items: [url])
        }
    }

    private func errorView(message: String) -> some View {
        VStack(spacing: 16) {
            Image(systemName: "exclamationmark.triangle.fill")
                .font(.system(size: 48))
                .foregroundColor(.red)

            Text(message)
                .font(.body)
                .foregroundColor(.secondary)
                .multilineTextAlignment(.center)

            Button("Try Again") {
                viewModel.state = .enterName
            }
            .buttonStyle(.borderedProminent)
        }
    }
}

// MARK: - Share Sheet

struct ShareSheet: UIViewControllerRepresentable {
    let items: [Any]

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }

    func updateUIViewController(_ uivc: UIActivityViewController, context: Context) {}
}
