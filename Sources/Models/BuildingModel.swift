import Foundation

/// Machines run on their own (ColonySystem.machineTick). The Beacon is the win. Same list as web/js/state.js.
enum BuildingType: String, Codable, Sendable, CaseIterable {
    case shelter
    case generator
    case drill
    case beacon
    case dog

    var displayName: String {
        switch self {
        case .shelter: "Shelter"
        case .generator: "Generator"
        case .drill: "Drill"
        case .beacon: "Steam Clock"
        case .dog: "Guard Dog"
        }
    }

    var cost: [ResourceType: Int] {
        switch self {
        case .shelter: [.materials: 10]
        case .generator: [.materials: 15]
        case .drill: [.materials: 12, .power: 2]
        case .beacon: [.materials: 400]   // stage one; GameState.cost(of:) knows the rest
        case .dog: [.materials: 20]
        }
    }

    var description: String {
        switch self {
        case .shelter: "Beds for 4 more crew"
        case .generator: "Makes power"
        case .drill: "Mines a pile for you, burns power"
        case .beacon: "Three stages. Raise it to win"
        case .dog: "Chases off thieves nearby"
        }
    }

    var tileSize: (w: Int, h: Int) {
        switch self {
        case .shelter, .generator, .beacon: (2, 2)
        case .drill, .dog: (1, 1)
        }
    }
}

struct BuildingModel: Identifiable, Codable, Sendable {
    var id: UUID
    var type: BuildingType
    var col: Int
    var row: Int
    /// The Steam Clock only: 1 to 3 as it is raised.
    var stage: Int?
}

/// One of the three upgrades a finished clock stage offers. Same list as web/js/state.js.
enum Perk: String, Codable, Sendable {
    case backs, bunks, cheap, boilers, bits, door

    static let picks: [[Perk]] = [[.backs, .bunks, .cheap], [.boilers, .bits, .door]]
    static let clockStages: [[ResourceType: Int]] = [[.materials: 400], [.materials: 2000, .power: 250], [.materials: 5600, .power: 750]]

    var title: String {
        switch self {
        case .backs: "STRONG BACKS"
        case .bunks: "BUNK BEDS"
        case .cheap: "CHEAP RIGS"
        case .boilers: "BIG BOILERS"
        case .bits: "HARD BITS"
        case .door: "OPEN DOOR"
        }
    }

    var detail: String {
        switch self {
        case .backs: "Your crew gathers 50% faster"
        case .bunks: "Every shelter holds 6"
        case .cheap: "Generators and drills cost half"
        case .boilers: "Generators make 50% more"
        case .bits: "Drills dig 50% more"
        case .door: "Newcomers twice a day, no food needed"
        }
    }
}
