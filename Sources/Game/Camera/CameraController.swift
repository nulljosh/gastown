import SpriteKit

@MainActor
final class CameraController {
    let cameraNode: SKCameraNode
    var panDirection: CGPoint = .zero
    private let panSpeed: CGFloat = 400
    private var currentZoom: CGFloat = 1.0
    private let minZoom: CGFloat = 0.5
    private let maxZoom: CGFloat = 3.0

    init() {
        cameraNode = SKCameraNode()
        cameraNode.name = "camera"
    }

    func update(deltaTime: TimeInterval) {
        let dt = CGFloat(deltaTime)
        cameraNode.position.x += panDirection.x * panSpeed * dt * currentZoom
        cameraNode.position.y += panDirection.y * panSpeed * dt * currentZoom
    }

    func panBy(delta: CGPoint) {
        // The delta is already in scene points, zoom included, so the street stays under the finger.
        cameraNode.position.x -= delta.x
        cameraNode.position.y -= delta.y
    }

    func zoom(by amount: CGFloat) {
        currentZoom = max(minZoom, min(maxZoom, currentZoom - amount))
        cameraNode.setScale(currentZoom)
    }

    /// Fingers apart (scale above 1) shows the world bigger, which is a smaller camera scale.
    func pinch(scale: CGFloat) {
        guard scale > 0 else { return }
        currentZoom = max(minZoom, min(maxZoom, currentZoom / scale))
        cameraNode.setScale(currentZoom)
    }

    func centerOn(position: CGPoint) {
        cameraNode.position = position
    }
}
