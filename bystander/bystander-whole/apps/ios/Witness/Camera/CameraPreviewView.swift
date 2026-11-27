import AVFoundation
import SwiftUI
import UIKit

/// SwiftUI view that wraps an AVCaptureVideoPreviewLayer for camera preview.
///
/// Uses UIViewRepresentable to bridge UIKit's preview layer into SwiftUI.
/// The preview layer is connected to the CameraManager's AVCaptureSession.
///
/// Usage:
/// ```swift
/// CameraPreviewView(session: cameraManager.captureSession)
/// ```
struct CameraPreviewView: UIViewRepresentable {

    /// The AVCaptureSession to display in the preview layer.
    let session: AVCaptureSession

    func makeUIView(context: Context) -> PreviewUIView {
        let view = PreviewUIView()
        view.previewLayer.session = session
        view.previewLayer.videoGravity = .resizeAspectFill
        return view
    }

    func updateUIView(_ uiView: PreviewUIView, context: Context) {
        // Session is already connected; no update needed.
        // If the session changes, the preview layer will reflect it.
        uiView.previewLayer.session = session
    }

    /// UIView subclass that hosts an AVCaptureVideoPreviewLayer as its backing layer.
    class PreviewUIView: UIView {
        override class var layerClass: AnyClass {
            AVCaptureVideoPreviewLayer.self
        }

        var previewLayer: AVCaptureVideoPreviewLayer {
            // swiftlint:disable:next force_cast
            layer as! AVCaptureVideoPreviewLayer
        }
    }
}
