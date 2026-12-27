import SpriteKit

@MainActor
final class BuildingNode: SKSpriteNode {
    let buildingId: UUID
    let buildingType: BuildingType

    init(model: BuildingModel, tileSize: CGFloat) {
        self.buildingId = model.id
        self.buildingType = model.type
        let ts = model.type.tileSize
        // As wide as its footprint, as tall as its picture: the Steam Clock rises a tile above its two.
        let tex = TileMap.texture(model.type.rawValue)
        let width = CGFloat(ts.w) * tileSize
        let size = CGSize(width: width, height: width * tex.size().height / max(tex.size().width, 1))
        super.init(texture: tex, color: .clear, size: size)
        self.anchorPoint = CGPoint(x: 0, y: 0)
        self.zPosition = 5
        self.name = "building_\(model.id.uuidString)"
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError() }

    /// A yellow frame around the footprint while the building is picked.
    func setPicked(_ picked: Bool) {
        let name = "picked"
        if picked, childNode(withName: name) == nil {
            let ts = buildingType.tileSize
            let frame = SKShapeNode(rect: CGRect(x: 1, y: 1, width: CGFloat(ts.w) * TileMap.tileSize - 2, height: CGFloat(ts.h) * TileMap.tileSize - 2))
            frame.name = name
            frame.strokeColor = SKColor(red: 1, green: 0.87, blue: 0.35, alpha: 1)
            frame.lineWidth = 2
            frame.fillColor = .clear
            frame.zPosition = -0.5
            addChild(frame)
        } else if !picked {
            childNode(withName: name)?.removeFromParent()
        }
    }

    func playPlaceAnimation() {
        setScale(0.1)
        run(SKAction.scale(to: 1.0, duration: 0.2))
        run(SKAction.sequence([
            SKAction.fadeAlpha(to: 0.5, duration: 0.1),
            SKAction.fadeAlpha(to: 1.0, duration: 0.1)
        ]))
    }
}
