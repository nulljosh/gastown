import Foundation

/// Colonists only walk. The player's orders set the path and job; ResourceSystem does the work.
@MainActor
final class JobSystem {
    /// A tap on a supply pile is the order, and this says who answers it: the ones you picked, or else every
    /// free hand, or else (everyone is busy) the nearest one working somewhere else. Same rule as web crewFor.
    /// It only ever runs on a tap. Nobody finds work alone.
    func crew(for node: ResourceModel, picked: Set<UUID>, gameState gs: GameState) -> [UUID] {
        if !picked.isEmpty { return gs.colonists.filter { picked.contains($0.id) }.map(\.id) }
        let free = gs.colonists.filter { $0.job == .idle && $0.chase == nil }
        if !free.isEmpty { return free.map(\.id) }
        func worksHere(_ c: ColonistModel) -> Bool {
            guard c.job == .gather else { return false }
            let col = c.pathCols.last ?? c.col, row = c.pathRows.last ?? c.row
            return abs(col - node.col) + abs(row - node.row) <= 1
        }
        func dist(_ c: ColonistModel) -> Int { abs(c.col - node.col) + abs(c.row - node.row) }
        return gs.colonists.filter { !worksHere($0) }.min { dist($0) < dist($1) }.map { [$0.id] } ?? []
    }

    /// Player-issued move order.
    @discardableResult
    func commandMove(colonistId: UUID, destCol: Int, destRow: Int, gameState: GameState, pathfinder: Pathfinder) -> Bool {
        guard let i = gameState.colonists.firstIndex(where: { $0.id == colonistId }) else { return false }
        let path = pathfinder.findPath(
            fromCol: gameState.colonists[i].col,
            fromRow: gameState.colonists[i].row,
            toCol: destCol,
            toRow: destRow
        )
        guard !path.isEmpty else { return false }
        gameState.colonists[i].job = .idle
        gameState.colonists[i].chase = nil
        gameState.colonists[i].pathCols = path.map(\.col)
        gameState.colonists[i].pathRows = path.map(\.row)
        gameState.colonists[i].pathIndex = 0
        return true
    }

    /// Player-issued gather order: walk to the node and work it until told otherwise (nodes respawn).
    @discardableResult
    func commandGather(colonistId: UUID, node: ResourceModel, gameState: GameState, pathfinder: Pathfinder) -> Bool {
        guard let i = gameState.colonists.firstIndex(where: { $0.id == colonistId }) else { return false }
        let c = gameState.colonists[i]
        let beside = abs(c.col - node.col) + abs(c.row - node.row) <= 1
        let path = beside ? [] : pathfinder.findPathNear(fromCol: c.col, fromRow: c.row, toCol: node.col, toRow: node.row)
        guard beside || !path.isEmpty else { return false }
        gameState.colonists[i].job = .gather
        gameState.colonists[i].chase = nil
        gameState.colonists[i].pathCols = path.map(\.col)
        gameState.colonists[i].pathRows = path.map(\.row)
        gameState.colonists[i].pathIndex = 0
        return true
    }

    func tick(gameState: GameState) {
        for i in gameState.colonists.indices where gameState.colonists[i].hasPath {
            gameState.colonists[i].advancePath()
            if let pos = gameState.colonists[i].currentPathPosition {
                gameState.colonists[i].col = pos.col
                gameState.colonists[i].row = pos.row
            }
        }
    }
}
