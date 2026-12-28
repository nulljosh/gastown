import SpriteKit

/// A supply pile: one tile, drawn whole, faint while it refills.
@MainActor
final class ResourceNode: SKSpriteNode {
    let resourceId: UUID
    let resourceType: ResourceType

    init(model: ResourceModel, tileSize: CGFloat) {
        self.resourceId = model.id
        self.resourceType = model.type
        super.init(texture: TileMap.texture("res_\(model.type.rawValue)"), color: .clear, size: CGSize(width: tileSize, height: tileSize))
        self.zPosition = 3
        self.name = "resource_\(model.id.uuidString)"
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError() }

    func update(model: ResourceModel) {
        alpha = model.isDepleted ? 0.3 : 1
    }
}
