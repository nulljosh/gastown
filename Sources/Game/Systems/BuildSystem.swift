import SpriteKit

@MainActor
final class BuildSystem {
    var ghostNode: SKSpriteNode?

    func canPlace(type: BuildingType, col: Int, row: Int, tileMap: TileMap, gameState: GameState) -> Bool {
        if type == .beacon && gameState.buildings.contains(where: { $0.type == .beacon }) { return false }   // one clock, raised in place
        let ts = type.tileSize
        for r in row..<(row + ts.h) {
            for c in col..<(col + ts.w) {
                guard let tile = tileMap.tileAt(col: c, row: r), tile.isWalkable else { return false }
                // never wall a survivor in
                if gameState.colonists.contains(where: { $0.col == c && $0.row == r }) { return false }
            }
        }
        if type == .drill { // one drill per ore patch
            guard let node = ColonySystem.nodeNear(gameState, col: col, row: row),
                  !gameState.buildings.contains(where: { $0.type == .drill && ColonySystem.nodeNear(gameState, col: $0.col, row: $0.row)?.id == node.id }) else { return false }
        }
        return gameState.canAfford(type)
    }

    /// A tap does not have to land on the exact tile. The nearest spot that works, or nil.
    /// A drill goes beside the nearest supply pile that has no drill yet. Same rule as web snapSpot.
    func snapSpot(type: BuildingType, col: Int, row: Int, tileMap: TileMap, gameState gs: GameState, reach: Int = 3) -> (col: Int, row: Int)? {
        if type == .drill {
            let piles = gs.resourceNodes.map { (n: $0, d: abs($0.col - col) + abs($0.row - row)) }
                .filter { $0.d <= reach + 1 }.sorted { $0.d < $1.d }
            for (n, _) in piles {
                let spots = [(0, 1), (1, 0), (-1, 0), (0, -1)].map { (col: n.col + $0.0, row: n.row + $0.1) }
                    .filter { canPlace(type: .drill, col: $0.col, row: $0.row, tileMap: tileMap, gameState: gs) }
                if let best = spots.min(by: { abs($0.col - col) + abs($0.row - row) < abs($1.col - col) + abs($1.row - row) }) { return best }
            }
            return nil
        }
        for d in 0...reach {
            for dr in -d...d { for dc in -d...d where max(abs(dc), abs(dr)) == d {
                if canPlace(type: type, col: col + dc, row: row + dr, tileMap: tileMap, gameState: gs) { return (col + dc, row + dr) }
            } }
        }
        return nil
    }

    func place(type: BuildingType, col: Int, row: Int, tileMap: TileMap, gameState: GameState, pathfinder: Pathfinder) -> BuildingModel? {
        guard canPlace(type: type, col: col, row: row, tileMap: tileMap, gameState: gameState) else { return nil }

        for (resource, amount) in gameState.cost(of: type) ?? [:] {
            gameState.resources[resource, default: 0] -= amount
        }

        let ts = type.tileSize
        for r in row..<(row + ts.h) {
            for c in col..<(col + ts.w) {
                tileMap.built.insert(r * tileMap.columns + c)   // street under a building of yours, not roof
                tileMap.setTile(.building, col: c, row: r)
                pathfinder.removeNode(col: c, row: r)
            }
        }

        // Anyone routed through the new footprint re-plans; a stale path would walk them into the wall.
        for i in gameState.colonists.indices {
            let c = gameState.colonists[i]
            guard c.hasPath else { continue }
            let crosses = (c.pathIndex..<c.pathCols.count).contains { k in
                c.pathCols[k] >= col && c.pathCols[k] < col + ts.w && c.pathRows[k] >= row && c.pathRows[k] < row + ts.h
            }
            if crosses { gameState.colonists[i].pathCols = []; gameState.colonists[i].pathRows = []; gameState.colonists[i].pathIndex = 0 }
        }

        let model = BuildingModel(id: UUID(), type: type, col: col, row: row, stage: type == .beacon ? 1 : nil)
        gameState.buildings.append(model)
        gameState.log("Built \(type.displayName)")
        return model
    }

    @discardableResult
    func demolish(id: UUID, tileMap: TileMap, gameState: GameState, pathfinder: Pathfinder) -> Bool {
        guard let idx = gameState.buildings.firstIndex(where: { $0.id == id }), gameState.buildings[idx].type != .beacon else { return false }   // the clock stays
        let building = gameState.buildings[idx]
        let ts = building.type.tileSize
        for r in building.row..<(building.row + ts.h) {
            for c in building.col..<(building.col + ts.w) {
                tileMap.setTile(.sidewalk, col: c, row: r)
                tileMap.built.remove(r * tileMap.columns + c)
                pathfinder.addNode(col: c, row: r)
            }
        }
        gameState.buildings.remove(at: idx)
        gameState.log("Demolished \(building.type.displayName)")
        return true
    }

    /// The building itself, faint, where it would land; a red tile where nothing fits.
    func updateGhost(col: Int, row: Int, type: BuildingType, ok: Bool, parent: SKNode) {
        ghostNode?.removeFromParent()
        let ts = type.tileSize
        let w = CGFloat(ts.w) * TileMap.tileSize
        let ghost: SKSpriteNode
        if ok {
            let tex = SKTexture(imageNamed: type.rawValue)
            tex.filteringMode = .nearest
            ghost = SKSpriteNode(texture: tex, size: CGSize(width: w, height: w * tex.size().height / max(tex.size().width, 1)))
            ghost.alpha = 0.7
        } else {
            ghost = SKSpriteNode(color: SKColor(red: 0.91, green: 0.25, blue: 0.28, alpha: 0.35), size: CGSize(width: w, height: CGFloat(ts.h) * TileMap.tileSize))
        }
        ghost.anchorPoint = CGPoint(x: 0, y: 0)
        ghost.position = CGPoint(x: CGFloat(col) * TileMap.tileSize, y: CGFloat(row) * TileMap.tileSize)
        ghost.zPosition = 15
        ghost.name = "ghost"
        parent.addChild(ghost)
        ghostNode = ghost
    }

    func removeGhost() {
        ghostNode?.removeFromParent()
        ghostNode = nil
    }
}
