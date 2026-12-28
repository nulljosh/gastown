import SwiftUI

/// The game HUD is one look, like the city: navy panels, ink edges, big type, big targets.
/// Same layout and words as the web HUD (web/js/hud.js): supplies and crew on top, the clock bar,
/// one line of help, and the four build cards along the bottom.
enum HUD {
    static let ink = Color(red: 0.04, green: 0.05, blue: 0.11)
    static let panel = Color(red: 0.106, green: 0.141, blue: 0.322)
    static let panel2 = Color(red: 0.165, green: 0.212, blue: 0.447)
    static let edge = Color(red: 0.29, green: 0.353, blue: 0.659)
    static let gold = Color(red: 1, green: 0.87, blue: 0.353)
    static let white = Color(red: 0.94, green: 0.965, blue: 1)
    static let soft = Color(red: 0.675, green: 0.729, blue: 0.847)
    static let red = Color(red: 0.91, green: 0.25, blue: 0.28)

    #if os(macOS)
    static let tap = "CLICK"
    #else
    static let tap = "TAP"
    #endif
}

/// A sprite from the asset catalog, kept as sharp pixels at any size.
struct Pixel: View {
    let name: String
    var height: CGFloat
    var body: some View {
        Image(name).interpolation(.none).resizable().scaledToFit().frame(height: height)
    }
}

private struct Panel: ViewModifier {
    var fill = HUD.panel
    var radius: CGFloat = 12
    func body(content: Content) -> some View {
        content
            .background(RoundedRectangle(cornerRadius: radius).fill(fill))
            .overlay(RoundedRectangle(cornerRadius: radius).strokeBorder(HUD.ink, lineWidth: 2))
            .background(RoundedRectangle(cornerRadius: radius).fill(HUD.ink).offset(y: 3))
    }
}

extension View {
    func panel(_ fill: Color = HUD.panel, radius: CGFloat = 12) -> some View { modifier(Panel(fill: fill, radius: radius)) }
}

/// The first-game coach: one line that moves on when the player does the thing.
enum CoachLine {
    enum Event { case ordered, built }

    static func text(_ step: Int) -> String? {
        switch step {
        case 0: "\(HUD.tap) A PILE OF BRICKS. YOUR CREW GOES TO WORK"
        case 1: "NOW \(HUD.tap) GENERATOR BELOW, THEN THE STREET"
        case 2: "DRILLS MINE FOR YOU. FILL THE BAR, RAISE THE CLOCK"
        default: nil
        }
    }

    @MainActor static func advance(_ gs: GameState, _ event: Event) {
        switch (gs.tutorialStep, event) {
        case (0, .ordered): gs.tutorialStep = 1
        case (1, .built): gs.tutorialStep = 2
        case (2, .built): gs.tutorialStep = nil
        default: break
        }
    }
}

struct HUDView: View {
    @Bindable var gameState: GameState

    var body: some View {
        GeometryReader { geo in
            let compact = geo.size.width < 700
            ZStack {
                VStack(spacing: 8) {
                    topBar(compact: compact)
                    goalBar
                    if let hint { hintLine(hint.text, coach: hint.coach) }
                    if let thief = gameState.thieves.first { thiefAlert(thief) }
                    Spacer(minLength: 0)
                    if let toast = gameState.toast { toastLine(toast) }
                    if let b = gameState.buildings.first(where: { $0.id == gameState.selectedBuildingId }) { buildingLine(b) }
                    ZStack(alignment: .bottomTrailing) {
                        tray(compact: compact).frame(maxWidth: .infinity)
                        if !compact { MiniMap(gameState: gameState) }
                    }
                }
                .padding(10)

                if gameState.isPaused && !gameState.showSettings && !winShowing && offer == nil { pauseCard }
                if let offer, !winShowing { pickCard(offer, short: geo.size.height < 480) }
                if winShowing { winCard }
                if gameState.showSettings { SettingsView(gameState: gameState) }
            }
        }
    }

    // MARK: top

    private func topBar(compact: Bool) -> some View {
        HStack(spacing: compact ? 4 : 6) {
            ForEach([ResourceType.food, .materials, .power], id: \.self) { type in
                chip(icon: "res_\(type.rawValue)", text: "\(gameState.resources[type, default: 0])", compact: compact)
                    .accessibilityLabel("\(type.rawValue) \(gameState.resources[type, default: 0])")
            }
            chip(icon: "colonist_0_idle", text: "\(gameState.colonists.count)/\(ColonySystem.beds(gameState))", compact: compact)
                .accessibilityLabel("crew \(gameState.colonists.count) of \(ColonySystem.beds(gameState)) beds")
            if let free = freeHands.first {
                Button { gameState.cameraJump = (free.col, free.row) } label: {
                    Text("\(freeHands.count) FREE")
                        .font(.gastown(size: compact ? 11 : 15, weight: .bold))
                        .foregroundStyle(HUD.ink)
                        .padding(.horizontal, compact ? 7 : 12)
                        .frame(height: compact ? 36 : 40)
                        .panel(HUD.gold)
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("free")
            }
            Spacer(minLength: 0)
            if !compact {
                Text("DAY \(gameState.currentTick / ColonySystem.ticksPerDay + 1)")
                    .font(.gastown(size: 14, weight: .bold))
                    .foregroundStyle(HUD.soft)
                    .padding(.horizontal, 12)
                    .frame(height: 40)
                    .panel()
            }
            Button { gameState.isPaused = true } label: {
                Text("II")
                    .font(.gastown(size: 15, weight: .bold))
                    .foregroundStyle(HUD.white)
                    .frame(width: compact ? 40 : 44, height: compact ? 40 : 44)
                    .panel()
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Pause")
            .accessibilityIdentifier("pause")
        }
    }

    private func chip(icon: String, text: String, compact: Bool) -> some View {
        HStack(spacing: compact ? 2 : 6) {
            Pixel(name: icon, height: compact ? 22 : 28)
            Text(text)
                .font(.gastown(size: compact ? 13 : 17, weight: .bold))
                .foregroundStyle(HUD.white)
                .monospacedDigit()
                .fixedSize()
        }
        .padding(.leading, compact ? 2 : 6)
        .padding(.trailing, compact ? 6 : 12)
        .frame(height: compact ? 36 : 40)
        .panel()
    }

    /// Under the hint and off to the right: the top bar is full on a phone, and nothing above moves when it shows.
    private func thiefAlert(_ thief: ThiefModel) -> some View {
        HStack {
            Spacer(minLength: 0)
            Button { gameState.cameraJump = (thief.col, thief.row) } label: {
                Text(gameState.thieves.count == 1 ? "1 THIEF" : "\(gameState.thieves.count) THIEVES")
                    .font(.gastown(size: 13, weight: .bold))
                    .foregroundStyle(HUD.white)
                    .padding(.horizontal, 12)
                    .frame(height: 36)
                    .panel(HUD.red)
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("thief")
        }
    }

    private var freeHands: [ColonistModel] {
        gameState.colonists.filter { $0.job == .idle && $0.chase == nil && !$0.hasPath }
    }

    private var goalBar: some View {
        let p = ColonySystem.clockProgress(gameState)
        let won = ColonySystem.isVictory(gameState)
        let stage = gameState.clockStage
        return HStack(spacing: 8) {
            Pixel(name: "beacon", height: 30)
            GeometryReader { bar in
                ZStack(alignment: .leading) {
                    Capsule().fill(HUD.ink)
                    Capsule().fill(HUD.gold).frame(width: max(4, bar.size.width * p))
                }
            }
            .frame(height: 12)
            Text(won ? "THE CLOCK STANDS" : p >= 1 ? "READY. \(stage > 0 ? "RAISE" : "BUILD") THE STEAM CLOCK" : "CLOCK \(stage + 1) OF 3 · \(Int(p * 100))%")
                .font(.gastown(size: 12, weight: .bold))
                .foregroundStyle(HUD.white)
                .fixedSize()
        }
        .padding(.leading, 6)
        .padding(.trailing, 12)
        .frame(height: 34)
        .frame(maxWidth: 440)
        .panel()
        .accessibilityElement(children: .combine)
        .allowsHitTesting(false)
    }

    // MARK: one line of help

    /// Placing a building, then who is picked, then the first-game coach.
    private var hint: (text: String, coach: Bool)? {
        if gameState.inputMode == .build, let type = gameState.selectedBuildingType {
            return (type == .drill ? "\(HUD.tap) BESIDE A PILE. TOUCH A GENERATOR FOR +50%" : "\(HUD.tap) THE STREET TO BUILD", false)
        }
        let picked = gameState.pickedIds
        if !picked.isEmpty {
            let who = picked.count == 1 ? gameState.colonists.first { picked.contains($0.id) }?.name.uppercased() ?? "1 PICKED" : "\(picked.count) PICKED"
            return ("\(who): \(HUD.tap) A PILE OR THE STREET", false)
        }
        if let step = gameState.tutorialStep, let text = CoachLine.text(step) { return (text, true) }
        return nil
    }

    private func hintLine(_ text: String, coach: Bool) -> some View {
        Text(text)
            .font(.gastown(size: 13, weight: .bold))
            .multilineTextAlignment(.center)
            .foregroundStyle(coach ? HUD.ink : HUD.gold)
            .padding(.horizontal, 14)
            .padding(.vertical, 9)
            .panel(coach ? HUD.gold : HUD.ink, radius: 10)
            .allowsHitTesting(false)
            .accessibilityIdentifier("hint")
    }

    private func toastLine(_ text: String) -> some View {
        Text(text)
            .font(.gastown(size: 13, weight: .bold))
            .foregroundStyle(HUD.white)
            .padding(.horizontal, 14)
            .padding(.vertical, 9)
            .background(RoundedRectangle(cornerRadius: 10).fill(HUD.ink.opacity(0.9)))
            .allowsHitTesting(false)
    }

    private func buildingLine(_ b: BuildingModel) -> some View {
        HStack(spacing: 10) {
            Text("\(b.type.displayName.uppercased()): \(b.type == .shelter && gameState.perks.contains(.bunks) ? "BEDS FOR 6 MORE CREW" : b.type.description.uppercased())")
                .font(.gastown(size: 13, weight: .bold))
                .foregroundStyle(HUD.white)
            if b.type != .beacon {   // the clock stays
                Button { gameState.removeRequested = true } label: {
                    Text("REMOVE")
                        .font(.gastown(size: 13, weight: .bold))
                        .foregroundStyle(HUD.white)
                        .padding(.horizontal, 12)
                        .frame(height: 36)
                        .panel(HUD.red, radius: 8)
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("remove")
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .panel(radius: 10)
    }

    // MARK: build cards

    private func tray(compact: Bool) -> some View {
        let ready = ColonySystem.clockProgress(gameState) >= 1 && !ColonySystem.isVictory(gameState)
        return HStack(spacing: compact ? 5 : 8) {
            ForEach(BuildingType.allCases, id: \.self) { type in
                let on = gameState.inputMode == .build && gameState.selectedBuildingType == type
                let dim = !gameState.canAfford(type)
                Button { gameState.pickBuilding(type) } label: {
                    VStack(spacing: 2) {
                        Pixel(name: type.rawValue, height: compact ? 40 : 48).opacity(dim ? 0.45 : 1)
                        Spacer(minLength: 0)
                        Text(type.displayName.uppercased())
                            .font(.gastown(size: compact ? 9.5 : 11, weight: .bold))
                            .foregroundStyle(on ? HUD.ink : dim ? HUD.soft : HUD.white)
                            .lineLimit(1)
                            .minimumScaleFactor(0.8)
                        HStack(spacing: 2) {
                            ForEach((gameState.cost(of: type) ?? [:]).sorted { $0.key.rawValue < $1.key.rawValue }, id: \.key) { res, amount in
                                Pixel(name: "res_\(res.rawValue)", height: compact ? 13 : 16)
                                Text(amount >= 1000 ? "\(amount / 1000)K" : "\(amount)")
                                    .font(.gastown(size: compact ? 11 : 12, weight: .bold))
                                    .foregroundStyle(on ? HUD.ink : HUD.soft)
                                    .padding(.trailing, 3)
                            }
                        }
                    }
                    .padding(.vertical, 7)
                    .padding(.horizontal, 4)
                    .frame(maxWidth: 104)
                    .frame(height: compact ? 96 : 104)
                    .panel(on ? HUD.gold : dim ? HUD.panel : HUD.panel2, radius: 14)
                    .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(HUD.gold, lineWidth: type == .beacon && ready ? 2 : 0))
                    .offset(y: on ? -6 : 0)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Build \(type.displayName)")
                .accessibilityIdentifier("card-\(type.rawValue)")
            }
        }
    }

    // MARK: cards over the game

    private var winShowing: Bool { gameState.victoryShown && !gameState.victoryDismissed }

    private var offer: [Perk]? { gameState.isMenuBackdrop ? nil : gameState.pendingPick }

    private func pickCard(_ offer: [Perk], short: Bool) -> some View {
        ZStack {
            HUD.ink.opacity(0.55).ignoresSafeArea()
            VStack(spacing: 10) {
                if !short { Pixel(name: "beacon", height: 96) }   // a phone on its side has no room for it
                Text("STAGE \(gameState.clockStage) IS UP")
                    .font(.gastown(size: 26, weight: .bold))
                    .foregroundStyle(HUD.gold)
                Text("KEEP ONE UPGRADE")
                    .font(.gastown(size: 13, weight: .bold))
                    .foregroundStyle(HUD.soft)
                ForEach(offer, id: \.self) { perk in
                    Button {
                        if gameState.takePick(perk) { AudioManager.shared.play(.join) }
                    } label: {
                        VStack(spacing: 3) {
                            Text(perk.title).font(.gastown(size: 15, weight: .bold)).foregroundStyle(HUD.white)
                            Text(perk.detail).font(.gastown(size: 12, weight: .bold)).foregroundStyle(HUD.soft)
                        }
                        .frame(width: 300, height: 56)
                        .panel(HUD.panel2)
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("pick-\(perk.rawValue)")
                }
            }
            .padding(20)
            .panel(radius: 20)
            .padding(16)
        }
    }

    private var pauseCard: some View {
        ZStack {
            HUD.ink.opacity(0.55).ignoresSafeArea()
            VStack(spacing: 12) {
                Text("PAUSED")
                    .font(.gastown(size: 30, weight: .bold))
                    .foregroundStyle(HUD.white)
                cardButton("RESUME", fill: HUD.gold, ink: HUD.ink) { gameState.isPaused = false }
                cardButton("SAVE", fill: HUD.panel2, ink: HUD.white) {
                    NotificationCenter.default.post(name: .performSaveToSlot, object: nil, userInfo: ["slot": gameState.lastSaveSlot ?? 1])
                }
                cardButton("SETTINGS", fill: HUD.panel2, ink: HUD.white) { gameState.showSettings = true }
            }
            .padding(24)
            .panel(radius: 20)
        }
    }

    private var winCard: some View {
        ZStack {
            HUD.ink.opacity(0.55).ignoresSafeArea()
            VStack(spacing: 10) {
                Pixel(name: "beacon", height: 144)
                Text("THE STEAM CLOCK STANDS")
                    .font(.gastown(size: 26, weight: .bold))
                    .foregroundStyle(HUD.gold)
                    .multilineTextAlignment(.center)
                Text("DAY \(gameState.currentTick / ColonySystem.ticksPerDay + 1)  ·  CREW OF \(gameState.colonists.count)  ·  \(gameState.bestLine)")
                    .font(.gastown(size: 14, weight: .bold))
                    .foregroundStyle(HUD.soft)
                    .padding(.bottom, 8)
                cardButton("KEEP PLAYING", fill: HUD.gold, ink: HUD.ink) {
                    gameState.victoryDismissed = true
                    gameState.isPaused = false
                }
            }
            .padding(24)
            .panel(radius: 20)
            .padding(16)
        }
    }

    private func cardButton(_ label: String, fill: Color, ink: Color, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(label)
                .font(.gastown(size: 15, weight: .bold))
                .foregroundStyle(ink)
                .frame(width: 200, height: 46)
                .panel(fill)
        }
        .buttonStyle(.plain)
    }
}
