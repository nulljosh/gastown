import Foundation

enum InputMode: String, Sendable {
    case normal, build
}

@Observable
@MainActor
final class GameState {
    var resources: [ResourceType: Int] = [
        .food: 30,
        .materials: 40,
        .power: 0
    ]
    var colonists: [ColonistModel] = []
    var buildings: [BuildingModel] = []
    var perks: [Perk] = []
    /// What the win card says under the day: a new best, or the one to beat.
    var bestLine = ""
    var resourceNodes: [ResourceModel] = []
    var thieves: [ThiefModel] = []
    var selectedColonistId: UUID?
    var isPaused: Bool = false
    var currentTick: Int = 0
    var currentHour: Int = 0
    var isNight: Bool = false
    var inputMode: InputMode = .normal
    var selectedBuildingType: BuildingType?
    var gameLog: [String] = []
    var selectedBuildingId: UUID?
    /// The HUD asks, the scene does it on its next frame (it owns the nodes and the camera).
    var removeRequested = false
    var cameraJump: (col: Int, row: Int)?
    /// One short line at the bottom of the screen; `say` sets it and it clears itself.
    var toast: String?
    private var toastCount = 0
    var showSettings: Bool = false

    // Multi-select
    var selectedColonistIds: Set<UUID> = []

    // Tutorial
    var tutorialStep: Int? = nil  // nil = done/skipped, 0-2 = the coach line (CoachLine in HUDView.swift)

    // Save system
    var lastSaveSlot: Int? = nil { didSet { saveCount += 1 } } // set on every successful save
    // Stored (so SwiftUI sees the switch flip) and kept across launches.
    var autoSaveEnabled: Bool = UserDefaults.standard.object(forKey: "autoSaveEnabled") as? Bool ?? true {
        didSet { if !isMenuBackdrop { UserDefaults.standard.set(autoSaveEnabled, forKey: "autoSaveEnabled") } }
    }
    /// Bumped on every successful save (through lastSaveSlot), so the settings slot list refreshes.
    var saveCount = 0
    var showSaveIndicator: Bool = false
    var victoryShown: Bool = false
    var victoryDismissed: Bool = false
    /// True only for the city running behind the title menu.
    var isMenuBackdrop: Bool = false

    // Audio
    // Stored rather than computed over UserDefaults: Observation only tracks stored properties.
    var soundEnabled: Bool = AudioManager.shared.soundEnabled {
        didSet { AudioManager.shared.soundEnabled = soundEnabled }
    }
    var musicEnabled: Bool = AudioManager.shared.musicEnabled {
        didSet { AudioManager.shared.musicEnabled = musicEnabled }
    }

    var selectedColonist: ColonistModel? {
        guard let id = selectedColonistId else { return nil }
        return colonists.first { $0.id == id }
    }

    /// A build card: tap it, then the street. Tap it again to put it back. Dim cards say what is missing.
    func pickBuilding(_ type: BuildingType) {
        guard pendingPick == nil else { return }   // choose first
        if inputMode == .build, selectedBuildingType == type {
            inputMode = .normal
            selectedBuildingType = nil
            return
        }
        guard let price = cost(of: type) else { return }   // the clock is finished
        let short = price.filter { (resources[$0.key] ?? 0) < $0.value }.sorted { $0.key.rawValue < $1.key.rawValue }
            .map { "\($0.value - (resources[$0.key] ?? 0)) MORE \($0.key.rawValue.uppercased())" }
        guard short.isEmpty else {
            say("\(type.displayName.uppercased()) NEEDS \(short.joined(separator: " AND "))")
            return
        }
        if type == .beacon, raiseClock() {   // already standing: the card is the whole order
            inputMode = .normal
            selectedBuildingType = nil
            say("STEAM CLOCK: STAGE \(clockStage) OF 3")
            return
        }
        inputMode = .build
        selectedBuildingType = type
        clearPicked()
        selectedBuildingId = nil
    }

    var clockStage: Int { buildings.first { $0.type == .beacon }.map { $0.stage ?? Perk.clockStages.count } ?? 0 }

    /// What the next one costs right now; nil once the clock is finished.
    func cost(of type: BuildingType) -> [ResourceType: Int]? {
        if type == .beacon { return clockStage < Perk.clockStages.count ? Perk.clockStages[clockStage] : nil }
        guard perks.contains(.cheap), type == .generator || type == .drill else { return type.cost }
        return type.cost.mapValues { ($0 + 1) / 2 }
    }

    func canAfford(_ type: BuildingType) -> Bool {
        cost(of: type)?.allSatisfy { (resources[$0.key] ?? 0) >= $0.value } ?? false
    }

    /// The next stage of a clock that is already standing.
    @discardableResult
    func raiseClock() -> Bool {
        guard let i = buildings.firstIndex(where: { $0.type == .beacon }), let price = cost(of: .beacon), canAfford(.beacon) else { return false }
        for (resource, amount) in price { resources[resource, default: 0] -= amount }
        buildings[i].stage = clockStage + 1
        log("Raised the Steam Clock to stage \(clockStage)")
        return true
    }

    /// The three on offer, or nil when nothing is owed.
    var pendingPick: [Perk]? {
        let stage = clockStage
        guard stage >= 1, stage < Perk.clockStages.count, perks.count < min(stage, Perk.picks.count) else { return nil }
        return Perk.picks[perks.count]
    }

    @discardableResult
    func takePick(_ perk: Perk) -> Bool {
        guard pendingPick?.contains(perk) == true else { return false }
        perks.append(perk)
        isPaused = false
        return true
    }

    func say(_ text: String) {
        toast = text
        toastCount += 1
        let mine = toastCount
        Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: 2_200_000_000)
            if self?.toastCount == mine { self?.toast = nil }
        }
    }

    var pickedIds: Set<UUID> {
        var ids = selectedColonistIds
        if let id = selectedColonistId { ids.insert(id) }
        return ids
    }

    func clearPicked() {
        selectedColonistIds = []
        selectedColonistId = nil
    }

    func log(_ message: String) {
        gameLog.append(message)
        if gameLog.count > 50 {
            gameLog.removeFirst()
        }
    }
}
