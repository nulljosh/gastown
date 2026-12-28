import SpriteKit

@MainActor
final class ColonistNode: SKSpriteNode {
    let colonistId: UUID
    private var isMoving = false
    private let look: Int
    private let ring: SKShapeNode
    private let mark: SKSpriteNode

    init(id: UUID, look: Int) {
        self.colonistId = id
        self.look = look % 4   // four coats and toques, by place in the crew, so people who arrive together differ

        // Yellow ring under the feet when picked.
        ring = SKShapeNode(ellipseOf: CGSize(width: 30, height: 12))
        ring.strokeColor = SKColor(red: 1, green: 0.87, blue: 0.35, alpha: 1)
        ring.fillColor = .clear
        ring.lineWidth = 3
        ring.position = CGPoint(x: 0, y: -13)
        ring.zPosition = -1
        ring.isHidden = true

        // A free hand asks for work: a small yellow mark over the head.
        mark = SKSpriteNode(color: SKColor(red: 1, green: 0.87, blue: 0.35, alpha: 1), size: CGSize(width: 8, height: 10))
        mark.position = CGPoint(x: 0, y: 34)
        let edge = SKSpriteNode(color: SKColor(red: 0.04, green: 0.05, blue: 0.11, alpha: 1), size: CGSize(width: 10, height: 12))
        edge.zPosition = -0.1
        mark.addChild(edge)
        for (y, h) in [(1.0, 4.0), (-3.0, 2.0)] {
            let bit = SKSpriteNode(color: SKColor(red: 0.04, green: 0.05, blue: 0.11, alpha: 1), size: CGSize(width: 2, height: h))
            bit.position = CGPoint(x: 0, y: y)
            bit.zPosition = 0.1
            mark.addChild(bit)
        }
        mark.run(.repeatForever(.sequence([.moveBy(x: 0, y: 2, duration: 0.35), .moveBy(x: 0, y: -2, duration: 0.35)])))

        super.init(texture: TileMap.texture("colonist_\(look)_idle"), color: .clear, size: CGSize(width: 40, height: 40))
        self.anchorPoint = CGPoint(x: 0.5, y: 0.35)   // the feet stand near the middle of the tile
        self.name = "colonist_\(id.uuidString)"
        self.zPosition = 10
        addChild(ring)
        addChild(mark)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError() }

    /// People standing on one square fan out around it, so four never look like one, and a pile under them
    /// stays in sight. Same table as huddle() in web/js/renderer.js (y points down there, up here).
    static func huddle(_ colonists: [ColonistModel], piles: [ResourceModel]) -> [UUID: CGVector] {
        let table: [(CGFloat, CGFloat)] = [(-15, -3), (15, -3), (-9, 13), (9, 13), (0, -19), (-23, 9), (23, 9), (0, 22)]
        let standing = Dictionary(grouping: colonists.filter { !$0.hasPath }) { [$0.col, $0.row] }
        let covered = Set(piles.map { [$0.col, $0.row] })
        var slots: [UUID: CGVector] = [:]
        for (square, people) in standing where people.count > 1 || covered.contains(square) {
            for (i, person) in people.enumerated() {
                let (dx, dy) = table[i % table.count]
                slots[person.id] = CGVector(dx: dx, dy: -dy)
            }
        }
        return slots
    }

    /// Picked, free or working: the three things you need to see at a glance.
    func update(model: ColonistModel, picked: Bool, showFree: Bool) {
        ring.isHidden = !picked
        mark.isHidden = !(showFree && model.job == .idle && model.chase == nil && !model.hasPath)
        let working = model.job == .gather && !model.hasPath && !isMoving
        if working, action(forKey: "work") == nil {
            run(.repeatForever(.sequence([.moveBy(x: 0, y: 2, duration: 0.16), .moveBy(x: 0, y: -2, duration: 0.16)])), withKey: "work")
        } else if !working, action(forKey: "work") != nil {
            removeAction(forKey: "work")
        }
    }

    func moveToward(target: CGPoint, speed: CGFloat) {
        let dx = target.x - position.x
        let dy = target.y - position.y
        let dist = sqrt(dx * dx + dy * dy)
        if dist < 2 {
            if action(forKey: "work") == nil { position = target }
            if isMoving {
                isMoving = false
                removeAction(forKey: "walk")
                texture = TileMap.texture("colonist_\(look)_idle")
            }
            return
        }
        if !isMoving {
            isMoving = true
            removeAction(forKey: "work")
            let frames = [TileMap.texture("colonist_\(look)_walk1"), TileMap.texture("colonist_\(look)_walk2")]
            run(.repeatForever(.animate(with: frames, timePerFrame: 0.14)), withKey: "walk")
        }
        let step = min(speed, dist)
        position.x += (dx / dist) * step
        position.y += (dy / dist) * step
    }
}
