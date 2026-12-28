import SpriteKit

@MainActor
final class BuildingNode: SKSpriteNode {
    let buildingId: UUID
    let buildingType: BuildingType
    private var stage = 3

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
        raise(to: model.stage ?? 3)
    }

    /// The Steam Clock shows only as much of itself as has been raised. True when it just grew.
    @discardableResult
    func raise(to newStage: Int) -> Bool {
        guard buildingType == .beacon, newStage != stage else { return false }
        stage = newStage
        let full = TileMap.texture(buildingType.rawValue), up = CGFloat(stage) / 3
        let part = SKTexture(rect: CGRect(x: 0, y: 0, width: 1, height: up), in: full)
        part.filteringMode = .nearest
        texture = part
        size = CGSize(width: size.width, height: size.width * full.size().height / max(full.size().width, 1) * up)
        return true
    }

    /// "+50%" over a drill that touches a generator.
    func setBoosted(_ boosted: Bool) {
        let name = "boost"
        if boosted, childNode(withName: name) == nil {
            let label = SKLabelNode(fontNamed: GastownFont.name(.bold))
            label.name = name
            label.text = "+50%"
            label.fontSize = 9
            label.fontColor = SKColor(red: 1, green: 0.87, blue: 0.35, alpha: 1)
            label.position = CGPoint(x: TileMap.tileSize / 2, y: TileMap.tileSize + 1)
            label.zPosition = 1
            addChild(label)
        } else if !boosted {
            childNode(withName: name)?.removeFromParent()
        }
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
            if buildingType == .dog {   // how far it sees
                let reach = CGFloat(ThiefSystem.dogReach), side = (2 * reach + 1) * TileMap.tileSize
                let range = SKShapeNode(rect: CGRect(x: -reach * TileMap.tileSize, y: -reach * TileMap.tileSize, width: side, height: side))
                range.strokeColor = frame.strokeColor.withAlphaComponent(0.7)
                range.lineWidth = 2
                frame.addChild(range)
            }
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
