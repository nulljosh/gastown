import Foundation

/// Machines, recruits and the win. Same numbers as web/js/systems.js.
@MainActor
final class ColonySystem {
    static let ticksPerDay = 240
    static let gatherEvery = 4, drillEvery = 4, genEvery = 2, drillReach = 1, drillYield = 1
    static let baseBeds = 4, bedsPerShelter = 4, maxColonists = 20

    /// Machines run on their own, once per building per tick, whether or not anyone is nearby.
    func machineTick(gameState gs: GameState) {
        let t = gs.currentTick
        for b in gs.buildings {
            switch b.type {
            case .generator where t % Self.genEvery == 0:
                gs.resources[.power, default: 0] += gs.perks.contains(.boilers) && t % (Self.genEvery * 2) == 0 ? 2 : 1
            case .drill where t % Self.drillEvery == 0 && (gs.resources[.power] ?? 0) >= 1:
                guard let rn = Self.nodeNear(gs, col: b.col, row: b.row) else { continue }
                gs.resources[.power, default: 0] -= 1
                var dug = Self.drillYield // ore patches never run dry under a drill
                if t % (Self.drillEvery * 2) == 0 {   // every other dig: one extra is +50%
                    if gs.perks.contains(.bits) { dug += 1 }
                    if Self.touchesGenerator(gs, col: b.col, row: b.row) { dug += 1 }
                }
                gs.resources[rn.type, default: 0] += dug
            default: break
            }
        }
    }

    static func nodeNear(_ gs: GameState, col: Int, row: Int) -> ResourceModel? {
        gs.resourceNodes.first { abs($0.col - col) + abs($0.row - row) <= drillReach }
    }

    /// A drill that touches a generator (corners count) digs 50% more.
    static func touchesGenerator(_ gs: GameState, col: Int, row: Int) -> Bool {
        gs.buildings.contains { g in g.type == .generator && col >= g.col - 1 && col <= g.col + 2 && row >= g.row - 1 && row <= g.row + 2 }
    }

    static func beds(_ gs: GameState) -> Int {
        let each = gs.perks.contains(.bunks) ? 6 : bedsPerShelter
        return min(maxColonists, baseBeds + each * gs.buildings.filter { $0.type == .shelter }.count)
    }

    /// How close the next stage of the Steam Clock is, 0 to 1: the lesser of the things it costs.
    static func clockProgress(_ gs: GameState) -> Double {
        guard let price = gs.cost(of: .beacon) else { return 1 }
        return price.map { min(1, Double(gs.resources[$0.key] ?? 0) / Double($0.value)) }.min() ?? 0
    }

    /// Once a day a survivor walks in if there is a free bed and 10 food. Arrives idle; no auto-assign.
    @discardableResult
    func recruitTick(gameState gs: GameState) -> ColonistModel? {
        let open = gs.perks.contains(.door), every = open ? Self.ticksPerDay / 2 : Self.ticksPerDay, meal = open ? 0 : 10
        guard gs.currentTick > 0, gs.currentTick % every == 0, let host = gs.colonists.first else { return nil }
        guard gs.colonists.count < Self.beds(gs), (gs.resources[.food] ?? 0) >= meal else { return nil }
        gs.resources[.food, default: 0] -= meal
        let names = ["Alex", "Jordan", "Casey", "Riley", "Morgan", "Sam", "Taylor", "Avery", "Quinn", "Blake", "Drew", "Emery", "Harper", "Sage", "Rowan", "Kai", "Reese", "Skyler", "Remy", "Kit"]
        let name = names.first { n in !gs.colonists.contains { $0.name == n } } ?? "Survivor \(gs.colonists.count + 1)"
        let c = ColonistModel(id: UUID(), name: name, col: host.col, row: host.row)
        gs.colonists.append(c)
        gs.log("\(name) arrives, looking for work")
        if !gs.isMenuBackdrop { gs.say("\(name.uppercased()) JOINED THE CREW") }
        return c
    }

    /// Victory: the Steam Clock stands at full height. Same rule as the web game.
    static func isVictory(_ gs: GameState) -> Bool {
        gs.clockStage >= Perk.clockStages.count
    }
}
