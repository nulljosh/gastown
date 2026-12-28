import Foundation

/// Thieves: the one thing working against you. They walk up to a building, grab a share of your biggest
/// supply and run. A crew member next to them, or a guard dog nearby, sends them packing and you get it back.
/// Same rules as web/js/thieves.js.
@MainActor
final class ThiefSystem {
    static let firstThief = ColonySystem.ticksPerDay, thiefStep = 2, dogReach = 5, maxHaul = 100

    enum News { case spawn, steal(ThiefModel.Loot), bust(ThiefModel.Loot?), gone(ThiefModel.Loot) }

    private static func hash(_ n: Int) -> Int { Int(UInt32(truncatingIfNeeded: n) &* 2654435761) }
    private static func reach(_ a: (Int, Int), _ b: (Int, Int)) -> Int { max(abs(a.0 - b.0), abs(a.1 - b.1)) }
    static func guarded(_ gs: GameState, col: Int, row: Int) -> Bool {
        gs.buildings.contains { $0.type == .dog && reach(($0.col, $0.row), (col, row)) <= dogReach }
    }
    static func gap(_ gs: GameState) -> Int { max(80, 240 - 20 * gs.buildings.count) }

    /// The path without the square they are standing on.
    private func path(_ pf: Pathfinder, from: (Int, Int), to: (Int, Int)) -> [(col: Int, row: Int)] {
        Array(pf.findPathNear(fromCol: from.0, fromRow: from.1, toCol: to.0, toRow: to.1).dropFirst())
    }

    private func send(_ thief: inout ThiefModel, _ steps: [(col: Int, row: Int)]) {
        thief.pathCols = steps.map(\.col)
        thief.pathRows = steps.map(\.row)
    }

    @discardableResult
    func spawn(_ gs: GameState, pathfinder: Pathfinder) -> Bool {
        let loot = gs.buildings.filter { $0.type != .dog }
        guard !loot.isEmpty else { return false }
        let t = gs.currentTick, mark = loot[(Self.hash(t) >> 16) % loot.count]   // the low bits of a round tick are all the same
        for i in 0..<60 {
            let h = Self.hash(t + i * 7919)
            let col = mark.col + (h >> 3) % 29 - 14, row = mark.row + (h >> 17) % 29 - 14
            guard Self.reach((col, row), (mark.col, mark.row)) >= 10, col >= 0, row >= 0,
                  col < WorldGenerator.gridSize, row < WorldGenerator.gridSize,
                  !Self.guarded(gs, col: col, row: row),
                  !gs.colonists.contains(where: { Self.reach(($0.col, $0.row), (col, row)) <= 4 }) else { continue }
            let steps = path(pathfinder, from: (col, row), to: (mark.col, mark.row))
            guard !steps.isEmpty else { continue }
            var thief = ThiefModel(col: col, row: row, homeCol: col, homeRow: row)
            send(&thief, steps)
            gs.thieves.append(thief)
            return true
        }
        return false
    }

    /// A tap on a thief sends one person after them: whoever you picked, else the nearest free hand, else anyone.
    @discardableResult
    func chase(_ gs: GameState, thief: ThiefModel, picked: Set<UUID>) -> [UUID] {
        func dist(_ c: ColonistModel) -> Int { Self.reach((c.col, c.row), (thief.col, thief.row)) }
        var who = gs.colonists.filter { picked.contains($0.id) }.map(\.id)
        if who.isEmpty {
            let free = gs.colonists.filter { $0.job == .idle && $0.chase == nil }
            let pool = free.isEmpty ? gs.colonists.filter { $0.chase == nil } : free
            if let near = pool.min(by: { dist($0) < dist($1) }) { who = [near.id] }
        }
        for i in gs.colonists.indices where who.contains(gs.colonists[i].id) {
            let c = gs.colonists[i]
            if c.chase == nil {   // remember the pile they were on, so they go back to it after
                let col = c.pathCols.last ?? c.col, row = c.pathRows.last ?? c.row
                gs.colonists[i].back = c.job == .gather ? gs.resourceNodes.first { abs($0.col - col) + abs($0.row - row) <= 1 }?.id : nil
            }
            gs.colonists[i].job = .idle
            gs.colonists[i].chase = thief.id
        }
        return who
    }

    private func giveBack(_ gs: GameState, _ thief: ThiefModel) {
        if let loot = thief.loot { gs.resources[loot.type, default: 0] += loot.amount }
    }

    private func chaseTick(_ gs: GameState, jobs: JobSystem, pathfinder: Pathfinder) {
        for i in gs.colonists.indices {
            let c = gs.colonists[i]
            guard let id = c.chase else { continue }
            if let thief = gs.thieves.first(where: { $0.id == id }) {
                guard gs.currentTick % Self.thiefStep == 0 else { continue }
                // The whole path, start included: JobSystem.tick steps past the first square.
                let steps = pathfinder.findPathNear(fromCol: c.col, fromRow: c.row, toCol: thief.col, toRow: thief.row)
                guard !steps.isEmpty else { continue }
                gs.colonists[i].pathCols = steps.map(\.col)
                gs.colonists[i].pathRows = steps.map(\.row)
                gs.colonists[i].pathIndex = 0
                continue
            }
            let pile = gs.resourceNodes.first { $0.id == c.back }
            gs.colonists[i].chase = nil
            gs.colonists[i].back = nil
            gs.colonists[i].pathCols = []
            gs.colonists[i].pathRows = []
            gs.colonists[i].pathIndex = 0
            if let pile { jobs.commandGather(colonistId: c.id, node: pile, gameState: gs, pathfinder: pathfinder) }
        }
    }

    /// Returns what happened, so the game can say it.
    @discardableResult
    func tick(_ gs: GameState, jobs: JobSystem, pathfinder: Pathfinder) -> [News] {
        let t = gs.currentTick
        var news: [News] = [], left: [ThiefModel] = []
        for var thief in gs.thieves {
            if Self.guarded(gs, col: thief.col, row: thief.row) || gs.colonists.contains(where: { Self.reach(($0.col, $0.row), (thief.col, thief.row)) <= 1 }) {
                giveBack(gs, thief)
                news.append(.bust(thief.loot))
                continue
            }
            if t % Self.thiefStep != 0 { left.append(thief); continue }
            if !thief.pathCols.isEmpty {
                let col = thief.pathCols[0], row = thief.pathRows[0]
                if !pathfinder.isWalkable(col: col, row: row) {   // you built across their way
                    let to = (thief.pathCols.last!, thief.pathRows.last!), there = Self.reach((thief.col, thief.row), to) <= 1   // next door is as good as there
                    let steps = there ? [] : path(pathfinder, from: (thief.col, thief.row), to: to)
                    if !there && steps.isEmpty { giveBack(gs, thief); continue }
                    send(&thief, steps)
                } else {
                    thief.pathCols.removeFirst()
                    thief.pathRows.removeFirst()
                    thief.col = col
                    thief.row = row
                }
                left.append(thief)
                continue
            }
            if let loot = thief.loot { news.append(.gone(loot)); continue }
            let type = [ResourceType.materials, .power, .food].reduce(ResourceType.materials) { (gs.resources[$1] ?? 0) > (gs.resources[$0] ?? 0) ? $1 : $0 }
            let have = gs.resources[type] ?? 0
            let loot = ThiefModel.Loot(type: type, amount: min(have, Self.maxHaul, max(10, have / 20)))
            gs.resources[type, default: 0] -= loot.amount
            thief.loot = loot
            send(&thief, path(pathfinder, from: (thief.col, thief.row), to: (thief.homeCol, thief.homeRow)))
            gs.log("A thief took \(loot.amount) \(type.rawValue)")
            news.append(.steal(loot))
            left.append(thief)
        }
        gs.thieves = left
        chaseTick(gs, jobs: jobs, pathfinder: pathfinder)
        if t >= Self.firstThief, t % Self.gap(gs) == 0, gs.thieves.count < 1 + gs.clockStage, spawn(gs, pathfinder: pathfinder) {
            news.append(.spawn)
        }
        return news
    }
}
