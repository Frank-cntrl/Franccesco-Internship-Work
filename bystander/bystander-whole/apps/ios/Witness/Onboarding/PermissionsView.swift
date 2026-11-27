import SwiftUI

/// Permissions request screen.
///
/// Design spec Section 12: Permissions Request
/// - "Almost ready" + "Witness needs access to record and tag your videos"
/// - Camera (required, red icon), Microphone (required, red icon), Location (optional, neutral icon)
/// - "Grant permissions" button
/// - Location privacy note: "Your video location is encrypted"
/// - Camera + mic: Block until granted. Show which is missing + Settings link if denied.
/// - Location: Optional but recommended.
///
/// M1 UI: functional minimum using stock SwiftUI components.
struct PermissionsView: View {
    @ObservedObject var viewModel: OnboardingViewModel

    var body: some View {
        VStack(spacing: 24) {
            Spacer()

            // Header
            VStack(spacing: 8) {
                Image(systemName: "checkmark.shield.fill")
                    .font(.system(size: 36))
                    .foregroundColor(.accentColor)
                Text("Almost ready")
                    .font(.title2)
                    .fontWeight(.bold)
                Text("Witness needs access to record and tag your videos")
                    .font(.subheadline)
                    .foregroundColor(.secondary)
                    .multilineTextAlignment(.center)
            }

            // Permission rows
            VStack(spacing: 16) {
                permissionRow(
                    icon: "camera.fill",
                    title: "Camera",
                    subtitle: "Required to record video",
                    isRequired: true
                )
                permissionRow(
                    icon: "mic.fill",
                    title: "Microphone",
                    subtitle: "Required to record audio",
                    isRequired: true
                )
                permissionRow(
                    icon: "location.fill",
                    title: "Location",
                    subtitle: "Optional \u{00B7} Your video location is encrypted",
                    isRequired: false
                )
            }
            .padding(.horizontal, 24)

            // Missing permissions warning
            if !viewModel.missingPermissions.isEmpty {
                VStack(spacing: 8) {
                    Text("Missing: \(viewModel.missingPermissions.joined(separator: ", "))")
                        .font(.caption)
                        .foregroundColor(.red)

                    if viewModel.showSettingsLink {
                        Button {
                            if let url = URL(string: UIApplication.openSettingsURLString) {
                                UIApplication.shared.open(url)
                            }
                        } label: {
                            Text("Open Settings")
                                .font(.caption)
                        }
                    }
                }
            }

            Spacer()

            // Grant permissions button
            Button {
                Task {
                    await viewModel.requestPermissions()
                }
            } label: {
                Text("Grant permissions")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.large)
            .padding(.horizontal, 24)
            .padding(.bottom, 32)
        }
        .padding()
    }

    @ViewBuilder
    private func permissionRow(icon: String, title: String, subtitle: String, isRequired: Bool) -> some View {
        HStack(spacing: 16) {
            Image(systemName: icon)
                .font(.title3)
                .foregroundColor(isRequired ? .red : .secondary)
                .frame(width: 32)

            VStack(alignment: .leading, spacing: 2) {
                HStack {
                    Text(title)
                        .font(.body)
                        .fontWeight(.medium)
                    if isRequired {
                        Text("Required")
                            .font(.caption2)
                            .foregroundColor(.red)
                    }
                }
                Text(subtitle)
                    .font(.caption)
                    .foregroundColor(.secondary)
            }

            Spacer()
        }
    }
}

#if DEBUG
struct PermissionsView_Previews: PreviewProvider {
    static var previews: some View {
        PermissionsView(viewModel: OnboardingViewModel(
            persistence: UserDefaultsOnboardingPersistence(),
            recoveryCodeGenerator: RustRecoveryCodeGenerator(),
            permissionsManager: SystemPermissionsManager(),
            pinService: APIPINService(),
            vaultManager: VaultManager(),
            tokenManager: TokenManager()
        ))
    }
}
#endif
