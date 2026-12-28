import SpriteKit

@MainActor
final class ThiefNode: SKSpriteNode {
    private var walking = false
    private let flag = SKSpriteNode(color: SKColor(red: 0.91, green: 0.25, blue: 0.28, alpha: 1), size: CGSize(width: 8, height: 10))
    private let bag = SKSpriteNode(color: .clear, size: CGSize(width: 20, height: 20))

    init() {
        super.init(texture: TileMap.texture("thief_idle"), color: .clear, size: CGSize(width: 40, height: 40))
        anchorPoint = CGPoint(x: 0.5, y: 0.35)
        zPosition = 11
        flag.position = CGPoint(x: 0, y: 34)
        bag.position = CGPoint(x: 0, y: 36)
        bag.isHidden = true
        addChild(flag)
        addChild(bag)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError() }

    /// Red mark on the way in, what they grabbed on the way out.
    func update(model: ThiefModel, target: CGPoint) {
        flag.isHidden = model.loot != nil
        bag.isHidden = model.loot == nil
        if let loot = model.loot { bag.texture = TileMap.texture("res_\(loot.type.rawValue)") }
        let dx = target.x - position.x, dy = target.y - position.y, dist = hypot(dx, dy)
        if dist >= 2 {
            let step = min(1.2, dist)
            position = CGPoint(x: position.x + dx / dist * step, y: position.y + dy / dist * step)
            if !walking {
                walking = true
                let frames = [TileMap.texture("thief_walk1"), TileMap.texture("thief_walk2")]
                run(.repeatForever(.animate(with: frames, timePerFrame: 0.12)), withKey: "walk")
            }
        } else if walking {
            walking = false
            removeAction(forKey: "walk")
            texture = TileMap.texture("thief_idle")
        }
    }
}
