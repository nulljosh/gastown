import Foundation

/// Where a new colony starts. Gastown is the original and the only one on the web. The others change the water and what
/// lies on the sidewalks, never the rules, and scripts/playthrough.sh has to win on all of them.
enum CityMap: String, CaseIterable, Sendable {
    case gastown, kitsilano, granville, stanley

    var name: String {
        switch self {
        case .gastown: return "Gastown"
        case .kitsilano: return "Kitsilano"
        case .granville: return "Granville Island"
        case .stanley: return "Stanley Park"
        }
    }

    /// Nil on Gastown, whose shoreline is WorldGenerator.addWater.
    func isWater(_ row: Int, _ col: Int) -> Bool {
        switch self {
        case .gastown: return false
        case .kitsilano: return row < 24 - (col / 16) % 3 * 2            // a long beach that steps in and out
        case .granville:                                                 // a strip between two channels, three bridges over each
            let channel = (36..<42).contains(row) || (90..<96).contains(row)
            return channel && !(32..<36).contains(col) && !(64..<68).contains(col) && !(96..<100).contains(col)
        case .stanley: return row < 14 || col < 14 || col >= 114          // a park with the sea on three sides
        }
    }

    /// What turns up, how often (one sidewalk tile in `odds`) and how much of it there is.
    var supplies: (types: [ResourceType], odds: Int, scale: Double) {
        switch self {
        case .gastown: return ([.food, .food, .materials, .materials, .materials, .power], 40, 1)
        case .kitsilano: return ([.food, .food, .food, .materials, .materials, .power], 40, 1)     // plenty to eat, less to build with
        case .granville: return ([.food, .food, .materials, .materials, .materials, .power], 64, 2) // fewer piles, twice the size
        case .stanley: return ([.food, .materials, .materials, .materials, .materials, .power], 36, 1) // timber, and little food
        }
    }
}

@MainActor
struct WorldGenerator {
    static let gridSize = 128
    static let avenueSpacing = 16
    static let streetSpacing = 12
    static let avenueWidth = 4
    static let streetWidth = 3
    static let sidewalkWidth = 1

    static func generate(_ map: CityMap = .gastown) -> (grid: [[TileType]], resources: [ResourceModel]) {
        var grid = Array(repeating: Array(repeating: TileType.building, count: gridSize), count: gridSize)
        var resources: [ResourceModel] = []

        for row in 0..<gridSize {
            for col in 0..<gridSize {
                let isAvenue = isAvenueColumn(col)
                let isStreet = isStreetRow(row)
                let isAvenueSidewalk = isAvenueSidewalkColumn(col)
                let isStreetSidewalk = isStreetSidewalkRow(row)

                if isAvenue || isStreet {
                    grid[row][col] = .road
                } else if isAvenueSidewalk || isStreetSidewalk {
                    grid[row][col] = .sidewalk
                }
            }
        }

        for row in stride(from: streetSpacing, to: gridSize, by: streetSpacing) {
            for col in stride(from: avenueSpacing, to: gridSize, by: avenueSpacing) {
                if row < gridSize && col < gridSize {
                    grid[row][col] = .subway
                }
            }
        }

        for row in 0..<gridSize {
            for col in 0..<gridSize {
                if grid[row][col] == .building {
                    let adjAvenue = isAvenueSidewalkColumn(col - 1) || isAvenueSidewalkColumn(col + 1)
                    if adjAvenue && Int.random(in: 0..<5) == 0 {
                        grid[row][col] = .billboard
                    }
                }
            }
        }

        if map == .gastown { addWater(&grid) } else { addWater(&grid, map) }

        let (resourceTypes, odds, scale) = map.supplies
        for row in 0..<gridSize {
            for col in 0..<gridSize {
                if grid[row][col] == .sidewalk && Int.random(in: 0..<odds) == 0 {
                    let rtype = resourceTypes[Int.random(in: 0..<resourceTypes.count)]
                    let base: Double
                    switch rtype {
                    case .food: base = 10
                    case .materials: base = 15
                    case .power: base = 8
                    }
                    let maxAmt = Int(base * scale)
                    resources.append(ResourceModel(
                        id: UUID(),
                        type: rtype,
                        col: col,
                        row: row,
                        remaining: maxAmt,
                        maxAmount: maxAmt,
                        respawnTicks: 60
                    ))
                }
            }
        }

        starterPiles(grid, &resources, scale: scale)
        return (grid, resources)
    }

    /// A new crew always has bricks and food in sight: one pile of each on the sidewalks nearest the start,
    /// unless the scatter already put one there. Same rule as web/js/world.js starterPiles.
    private static func starterPiles(_ grid: [[TileType]], _ resources: inout [ResourceModel], scale: Double) {
        let mid = gridSize / 2
        func dist(_ c: Int, _ r: Int) -> Int { abs(c - mid) + abs(r - mid) }
        var spots: [(c: Int, r: Int)] = []
        for r in (mid - 6)...(mid + 6) { for c in (mid - 6)...(mid + 6) {
            if grid[r][c] == .sidewalk, dist(c, r) >= 2, !resources.contains(where: { $0.col == c && $0.row == r }) { spots.append((c, r)) }
        } }
        spots.sort { dist($0.c, $0.r) < dist($1.c, $1.r) }
        for (type, base) in [(ResourceType.materials, 15.0), (.food, 10.0)] {
            if resources.contains(where: { $0.type == type && dist($0.col, $0.row) <= 6 }) { continue }
            guard let i = spots.firstIndex(where: { s in !resources.contains { abs($0.col - s.c) + abs($0.row - s.r) < 3 } }) else { continue }
            let s = spots.remove(at: i)
            let amount = Int(base * scale)
            resources.append(ResourceModel(id: UUID(), type: type, col: s.c, row: s.r, remaining: amount, maxAmount: amount, respawnTicks: 60))
        }
    }

    /// Vancouver: Burrard Inlet along the north edge and False Creek across the south, each with a
    /// seawall path, and one bridge over the creek. Water is `.empty`. Same shape as web/js/world.js addWater.
    static let inletRows = 0..<9, creekRows = 106..<112, creekCols = 0..<88, bridgeCols = 32..<36
    private static func addWater(_ grid: inout [[TileType]]) {
        for row in 0..<gridSize {
            for col in 0..<gridSize {
                let creek = creekRows.contains(row) && creekCols.contains(col)
                if inletRows.contains(row) || (creek && !bridgeCols.contains(col)) { grid[row][col] = .empty }
                else if row == inletRows.upperBound || ((row == creekRows.lowerBound - 1 || row == creekRows.upperBound) && creekCols.contains(col) && !bridgeCols.contains(col)) { grid[row][col] = .sidewalk }
                else if creek { grid[row][col] = .road }
            }
        }
    }

    /// The other maps: water, a seawall on every tile that touches it, and roads over the bridges.
    private static func addWater(_ grid: inout [[TileType]], _ map: CityMap) {
        for row in 0..<gridSize {
            for col in 0..<gridSize {
                if map.isWater(row, col) { grid[row][col] = .empty; continue }
                let shore = [(row - 1, col), (row + 1, col), (row, col - 1), (row, col + 1)].contains { map.isWater($0.0, $0.1) }
                if shore { grid[row][col] = map == .granville && ((36..<42).contains(row) || (90..<96).contains(row)) ? .road : .sidewalk }
            }
        }
        if map == .granville {   // the bridge decks
            for row in Array(36..<42) + Array(90..<96) { for col in Array(32..<36) + Array(64..<68) + Array(96..<100) { grid[row][col] = .road } }
        }
    }

    private static func isAvenueColumn(_ col: Int) -> Bool {
        let offset = col % avenueSpacing
        return offset >= 0 && offset < avenueWidth
    }

    private static func isStreetRow(_ row: Int) -> Bool {
        let offset = row % streetSpacing
        return offset >= 0 && offset < streetWidth
    }

    private static func isAvenueSidewalkColumn(_ col: Int) -> Bool {
        let offset = col % avenueSpacing
        return offset == avenueWidth || (offset == avenueSpacing - 1 && col > 0)
    }

    private static func isStreetSidewalkRow(_ row: Int) -> Bool {
        let offset = row % streetSpacing
        return offset == streetWidth || (offset == streetSpacing - 1 && row > 0)
    }
}
