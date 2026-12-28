import SpriteKit

@MainActor
final class TileMap {
    static let tileSize: CGFloat = 32
    let columns: Int
    let rows: Int
    var grid: [[TileType]]
    let node: SKNode

    init(grid: [[TileType]]) {
        self.grid = grid
        self.rows = grid.count
        self.columns = grid.isEmpty ? 0 : grid[0].count
        self.node = SKNode()
        node.name = "tileMap"
        buildTiles()
    }

    /// Tiles under a building of the player's. They are `.building` to the rules and street to the eye.
    var built: Set<Int> = []
    private var lampPools: [SKSpriteNode] = []
    private var tiles: [SKSpriteNode] = []

    private static var textures: [String: SKTexture] = [:]
    static func texture(_ name: String) -> SKTexture {
        if let t = textures[name] { return t }
        let t = SKTexture(imageNamed: name)
        t.filteringMode = .nearest
        textures[name] = t
        return t
    }

    static func hash(_ c: Int, _ r: Int) -> UInt32 {
        UInt32(truncatingIfNeeded: c &* 73856093) ^ UInt32(truncatingIfNeeded: r &* 19349663)
    }

    private func isBlock(col: Int, row: Int) -> Bool {
        guard let t = tileAt(col: col, row: row), !built.contains(row * columns + col) else { return false }
        return t == .building || t == .billboard
    }

    /// Which picture a tile shows. A city block is one colour, and its bottom row on screen (row - 1 is
    /// down in SpriteKit) shows the street front, with the lights on in most windows. Same rule as web blockSprite.
    private func look(col: Int, row: Int) -> String {
        if built.contains(row * columns + col) { return "tile_sidewalk" }
        let t = grid[row][col]
        guard t == .building else { return "tile_\(t.rawString)" }
        let k = Self.hash(col / 16 + 3, row / 12 + 7) % 4, h = Self.hash(col, row)
        if row > 0, !isBlock(col: col, row: row - 1) { return "tile_wall_\(k)\(h % 3 == 0 ? "_b" : "")" }
        return "tile_roof_\(k)\(h % 9 == 0 ? "_d" : "")"
    }

    private func buildTiles() {
        let size = CGSize(width: TileMap.tileSize, height: TileMap.tileSize)
        for row in 0..<rows {
            for col in 0..<columns {
                let rect = SKSpriteNode(texture: Self.texture(look(col: col, row: row)), size: size)
                rect.anchorPoint = CGPoint(x: 0, y: 0)
                rect.position = CGPoint(x: CGFloat(col) * TileMap.tileSize, y: CGFloat(row) * TileMap.tileSize)
                node.addChild(rect)
                tiles.append(rect)
                guard grid[row][col] == .sidewalk, Self.hash(col, row) % 13 == 0 else { continue }
                // A street lamp and the warm light under it.
                let pool = SKSpriteNode(texture: Self.texture("light_pool"), size: CGSize(width: 160, height: 160))
                pool.position = CGPoint(x: rect.position.x + 16, y: rect.position.y + 24)
                pool.blendMode = .add
                pool.alpha = 0.45
                pool.zPosition = 1
                node.addChild(pool)
                lampPools.append(pool)
                let post = SKSpriteNode(texture: Self.texture("lamp"), size: CGSize(width: 32, height: 48))
                post.anchorPoint = CGPoint(x: 0, y: 0)
                post.position = CGPoint(x: rect.position.x, y: rect.position.y + 4)
                post.zPosition = 4
                node.addChild(post)
            }
        }
    }

    /// Lamps burn brighter after dark.
    func setNight(_ night: Bool) {
        for pool in lampPools { pool.alpha = night ? 0.8 : 0.45 }
    }

    func tileAt(col: Int, row: Int) -> TileType? {
        guard col >= 0, col < columns, row >= 0, row < rows else { return nil }
        return grid[row][col]
    }

    func setTile(_ type: TileType, col: Int, row: Int) {
        guard col >= 0, col < columns, row >= 0, row < rows else { return }
        grid[row][col] = type
        for r in [row, row + 1] where r < rows {   // the tile above may gain or lose its street front
            tiles[r * columns + col].texture = Self.texture(look(col: col, row: r))
        }
    }

    func worldPosition(col: Int, row: Int) -> CGPoint {
        CGPoint(
            x: CGFloat(col) * TileMap.tileSize + TileMap.tileSize / 2,
            y: CGFloat(row) * TileMap.tileSize + TileMap.tileSize / 2
        )
    }

    func tilePosition(worldX: CGFloat, worldY: CGFloat) -> (col: Int, row: Int) {
        let col = Int(worldX / TileMap.tileSize)
        let row = Int(worldY / TileMap.tileSize)
        return (max(0, min(col, columns - 1)), max(0, min(row, rows - 1)))
    }
}
