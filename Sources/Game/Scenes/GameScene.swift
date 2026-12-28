import SpriteKit
import GameplayKit

@MainActor
final class GameScene: SKScene {
    let gameState: GameState
    var tileMap: TileMap!
    private var timeSystem = TimeSystem()
    private var colonySystem = ColonySystem()
    private var resourceSystem = ResourceSystem()
    var buildSystem = BuildSystem()
    var jobSystem = JobSystem()
    var thiefSystem = ThiefSystem()
    var pathfinder: Pathfinder!
    private var inputHandler = InputHandler()
    var cameraController = CameraController()

    private var colonistNodes: [UUID: ColonistNode] = [:]
    private var buildingNodes: [UUID: BuildingNode] = [:]
    private var resourceNodes: [UUID: ResourceNode] = [:]
    private var thiefNodes: [UUID: ThiefNode] = [:]

    private var lastUpdateTime: TimeInterval = 0
    var backdrop = MenuBackdropClock()

    // Drag selection
    private var selectionStart: CGPoint?
    private var selectionRect: SKShapeNode?
    private var dragMoved = false
    private var nightOverlay = SKSpriteNode()
    private var paintedNight: Bool?

    // For loading from save
    var savedData: SaveData?

    init(gameState: GameState) {
        self.gameState = gameState
        super.init(size: CGSize(width: 4096, height: 4096))
        self.scaleMode = .resizeFill
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError() }

    override func didMove(to view: SKView) {
        backgroundColor = Self.sea

        let grid: [[TileType]]
        if let save = savedData {
            grid = SaveManager.shared.rebuildGrid(from: save)
            gameState.colonists = save.colonists
            gameState.buildings = save.buildings
            gameState.perks = save.perks ?? []
            gameState.resourceNodes = save.resourceNodes
            gameState.resources = save.resources
            gameState.currentTick = save.currentTick
            gameState.currentHour = (save.currentTick % ColonySystem.ticksPerDay) / 10
        } else {
            let result = WorldGenerator.generate(.current)
            grid = result.grid
            gameState.resourceNodes = result.resources
        }

        tileMap = TileMap(grid: grid)
        addChild(tileMap.node)

        pathfinder = Pathfinder(columns: WorldGenerator.gridSize, rows: WorldGenerator.gridSize)
        pathfinder.buildGraph(grid: grid)

        for model in gameState.resourceNodes {
            let node = ResourceNode(model: model, tileSize: TileMap.tileSize)
            node.position = tileMap.worldPosition(col: model.col, row: model.row)
            addChild(node)
            resourceNodes[model.id] = node
        }

        if savedData != nil {
            // Rebuild building nodes from loaded state
            for model in gameState.buildings {
                let node = BuildingNode(model: model, tileSize: TileMap.tileSize)
                node.position = CGPoint(x: CGFloat(model.col) * TileMap.tileSize, y: CGFloat(model.row) * TileMap.tileSize)
                addChild(node)
                buildingNodes[model.id] = node
            }
            // Rebuild colonist nodes from loaded state
            for model in gameState.colonists {
                let node = ColonistNode(id: model.id, look: colonistNodes.count)
                node.position = tileMap.worldPosition(col: model.col, row: model.row)
                addChild(node)
                colonistNodes[model.id] = node
            }
        } else {
            // Fresh game: spawn colonists
            let names = ["Alex", "Jordan", "Casey", "Riley"]
            let center = WorldGenerator.gridSize / 2
            for i in 0..<4 {
                var walkableCol = center + i
                var walkableRow = center
                var found = false
                for dc in 0..<10 where !found {
                    for dr in 0..<10 where !found {
                        let c = center + dc + i
                        let r = center + dr
                        if let tile = tileMap.tileAt(col: c, row: r), tile.isWalkable {
                            walkableCol = c
                            walkableRow = r
                            found = true
                        }
                    }
                }
                let model = ColonistModel(id: UUID(), name: names[i], col: walkableCol, row: walkableRow)
                gameState.colonists.append(model)

                let node = ColonistNode(id: model.id, look: colonistNodes.count)
                node.position = tileMap.worldPosition(col: model.col, row: model.row)
                addChild(node)
                colonistNodes[model.id] = node
            }

        }

        let center = WorldGenerator.gridSize / 2
        camera = cameraController.cameraNode
        addChild(cameraController.cameraNode)
        // Night tint rides on the camera so it covers the view at any pan or zoom (scaled up in update).
        nightOverlay = SKSpriteNode(color: SKColor(red: 0.04, green: 0.06, blue: 0.19, alpha: 1), size: CGSize(width: 8192, height: 8192))
        nightOverlay.zPosition = 90
        nightOverlay.alpha = 0
        cameraController.cameraNode.addChild(nightOverlay)
        cameraController.cameraNode.addChild(Self.rain()) // Vancouver: it always rains a little
        cameraController.centerOn(position: tileMap.worldPosition(col: center, row: center))

        inputHandler.gameState = gameState
        inputHandler.cameraController = cameraController
        inputHandler.onSelectEntity = { [weak self] location in
            self?.selectEntity(at: location)
        }
        inputHandler.onPlaceBuilding = { [weak self] col, row in
            self?.tapPlace(col: col, row: row)
        }
        inputHandler.onSave = { [weak self] in
            self?.performSave()
        }

        NotificationCenter.default.addObserver(
            forName: .performSaveToSlot,
            object: nil,
            queue: .main
        ) { [weak self] notification in
            let slot = notification.userInfo?["slot"] as? Int
            Task { @MainActor in
                if let slot {
                    self?.performSave(slot: slot)
                }
            }
        }

        if savedData != nil {
            gameState.log("Game loaded")
        } else {
            gameState.log("Welcome to Gastown")
        }
        let args = ProcessInfo.processInfo.arguments
        if savedData == nil, !gameState.isMenuBackdrop, args.contains("-colony") { stageColony(beacon: args.contains("-beacon")) }
    }

    /// Light rain in screen space: thin pale streaks falling slightly sideways. Same feel as web renderRain.
    private static func rain() -> SKEmitterNode {
        let e = SKEmitterNode()
        e.particleBirthRate = 140
        e.particleLifetime = 1.6
        e.particleSpeed = 900; e.particleSpeedRange = 200
        e.emissionAngle = -.pi / 2 - 0.25
        e.particleRotation = -0.25
        e.particleSize = CGSize(width: 1.5, height: 14)
        e.particleColor = SKColor(red: 0.75, green: 0.8, blue: 0.92, alpha: 1)
        e.particleColorBlendFactor = 1
        e.particleAlpha = 0.28
        e.particlePositionRange = CGVector(dx: 2600, dy: 0)
        e.position = CGPoint(x: 200, y: 900)
        e.zPosition = 91
        e.advanceSimulationTime(2)
        return e
    }

    override func update(_ currentTime: TimeInterval) {
        let dt = lastUpdateTime == 0 ? 0 : currentTime - lastUpdateTime
        lastUpdateTime = currentTime

        // SpriteKit resolves colours at assign time, so repaint on any theme change (settings or system).
        // ponytail: a Bool compare per frame; swap for an observer if it ever shows in a profile.
        if paintedNight != gameState.isNight {
            paintedNight = gameState.isNight
            tileMap.setNight(gameState.isNight)
        }
        if gameState.removeRequested { gameState.removeRequested = false; removeSelected() }
        for b in gameState.buildings {
            if b.type == .beacon, buildingNodes[b.id]?.raise(to: b.stage ?? 3) == true { AudioManager.shared.play(.place) }
            if b.type == .drill { buildingNodes[b.id]?.setBoosted(ColonySystem.touchesGenerator(gameState, col: b.col, row: b.row)) }
        }
        if !gameState.isMenuBackdrop && gameState.pendingPick != nil { gameState.isPaused = true }   // the city waits while you choose
        if let jump = gameState.cameraJump {
            gameState.cameraJump = nil
            cameraController.centerOn(position: tileMap.worldPosition(col: jump.col, row: jump.row))
        }

        cameraController.update(deltaTime: dt)
        if gameState.isMenuBackdrop { animateBackdrop(dt) }
        let deep = gameState.currentHour >= 22 || gameState.currentHour < 4
        nightOverlay.alpha = gameState.isNight ? (deep ? 0.3 : 0.16) : 0
        moveNodes()
        AudioManager.shared.night(!gameState.isMenuBackdrop && gameState.isNight)

        let due = timeSystem.update(deltaTime: dt, gameState: gameState)
        guard due > 0 else { return }
        for _ in 0..<due where !gameState.isPaused {
            timeSystem.advance(gameState)
            colonySystem.machineTick(gameState: gameState)
            jobSystem.tick(gameState: gameState)
            let had = (gameState.resources[.materials] ?? 0, gameState.resources[.food] ?? 0)
            resourceSystem.tick(gameState: gameState, tileMap: tileMap)
            if !gameState.isMenuBackdrop {
                for news in thiefSystem.tick(gameState, jobs: jobSystem, pathfinder: pathfinder) { tell(news) }
            }
            let joined = colonySystem.recruitTick(gameState: gameState)
            if !gameState.isMenuBackdrop {   // the crew's own work makes a noise, the machines run quietly
                if (gameState.resources[.materials] ?? 0) > had.0 { AudioManager.shared.play(.brick, volume: 0.5) }
                if (gameState.resources[.food] ?? 0) > had.1 { AudioManager.shared.play(.food, volume: 0.5) }
                if joined != nil { AudioManager.shared.play(.join) }
            }
            if !gameState.victoryShown, ColonySystem.isVictory(gameState) {
                gameState.victoryShown = true
                gameState.isPaused = true
                let day = gameState.currentTick / ColonySystem.ticksPerDay + 1, best = UserDefaults.standard.integer(forKey: "bestDay")
                gameState.bestLine = best == 0 || day < best ? "A NEW BEST" : "BEST \(best)"
                if !gameState.isMenuBackdrop && (best == 0 || day < best) { UserDefaults.standard.set(day, forKey: "bestDay") }
                AudioManager.shared.play(.win)
                gameState.log("THE STEAM CLOCK STANDS. Victory on day \(gameState.currentTick / ColonySystem.ticksPerDay + 1).")
            }
        }

        // Auto-save every 60 ticks
        if gameState.autoSaveEnabled && gameState.currentTick > 0 && gameState.currentTick % 60 == 0 {
            if let slot = gameState.lastSaveSlot {
                performSave(slot: slot)
            }
        }

        for model in gameState.resourceNodes {
            if let node = resourceNodes[model.id] {
                node.update(model: model)
            }
        }
    }

    static let sea = SKColor(red: 0.094, green: 0.165, blue: 0.424, alpha: 1)

    /// Every frame, paused or not: the crew walk toward where the rules put them, rings and marks follow
    /// the selection, and on a Mac the building you are placing follows the pointer.
    private func moveNodes() {
        let picked = gameState.pickedIds
        let slots = ColonistNode.huddle(gameState.colonists, piles: gameState.resourceNodes)
        for model in gameState.colonists {
            // New arrivals get a body the first frame they exist.
            let node = colonistNodes[model.id] ?? {
                let n = ColonistNode(id: model.id, look: colonistNodes.count)
                n.position = tileMap.worldPosition(col: model.col, row: model.row)
                addChild(n)
                colonistNodes[model.id] = n
                return n
            }()
            if !gameState.isPaused {
                let square = tileMap.worldPosition(col: model.col, row: model.row), slot = slots[model.id] ?? .zero
                node.moveToward(target: CGPoint(x: square.x + slot.dx, y: square.y + slot.dy), speed: 2.4)
                node.zPosition = 10 - node.position.y * 0.00001   // the lower ones stand in front
            }
            node.update(model: model, picked: picked.contains(model.id), showFree: !gameState.isMenuBackdrop)
        }
        moveThieves()
        for (id, node) in buildingNodes { node.setPicked(id == gameState.selectedBuildingId) }

        #if os(macOS)
        if gameState.inputMode == .build, let type = gameState.selectedBuildingType, let view, let window = view.window {
            let scenePoint = convertPoint(fromView: view.convert(window.mouseLocationOutsideOfEventStream, from: nil))
            let tile = tileMap.tilePosition(worldX: scenePoint.x, worldY: scenePoint.y)
            let at = buildSystem.snapSpot(type: type, col: tile.col, row: tile.row, tileMap: tileMap, gameState: gameState)
            buildSystem.updateGhost(col: at?.col ?? tile.col, row: at?.row ?? tile.row, type: type, ok: at != nil, parent: self)
        } else {
            buildSystem.removeGhost()
        }
        #else
        buildSystem.removeGhost()
        #endif
    }

    #if os(macOS)
    override func keyDown(with event: NSEvent) {
        inputHandler.handleKeyDown(event: event)
    }

    override func keyUp(with event: NSEvent) {
        inputHandler.handleKeyUp(event: event)
    }

    override func mouseDown(with event: NSEvent) {
        let location = event.location(in: self)
        if gameState.inputMode == .normal {
            dragMoved = false
            selectionStart = location
            return
        }
        inputHandler.handleMouseDown(location: location, tileMap: tileMap)
    }

    override func mouseDragged(with event: NSEvent) {
        guard let start = selectionStart else { return }
        let current = event.location(in: self)
        // Jitter under 6 pt is a click, not an empty drag-box that clears the selection.
        if !dragMoved, hypot(current.x - start.x, current.y - start.y) < 6 * cameraController.cameraNode.xScale { return }
        dragMoved = true
        updateSelectionRect(from: start, to: current)
    }

    override func mouseUp(with event: NSEvent) {
        if let start = selectionStart {
            let end = event.location(in: self)
            if dragMoved {
                finalizeSelection(from: start, to: end)
            } else {
                inputHandler.handleMouseDown(location: start, tileMap: tileMap)
            }
            selectionStart = nil
            selectionRect?.removeFromParent()
            selectionRect = nil
            return
        }
    }

    override func scrollWheel(with event: NSEvent) {
        inputHandler.handleScrollWheel(deltaY: event.deltaY)
    }
    #else
    private var touchStartLocation: CGPoint?
    private var touchMoved = false

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
        guard let touch = touches.first else { return }
        touchStartLocation = touch.location(in: self)
        touchMoved = false
    }

    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) {
        guard let touch = touches.first, let start = touchStartLocation else { return }
        let current = touch.location(in: self)
        let previous = touch.previousLocation(in: self)
        if hypot(current.x - start.x, current.y - start.y) > 8 {
            touchMoved = true
        }
        if touchMoved {
            inputHandler.handlePan(delta: CGPoint(x: current.x - previous.x, y: current.y - previous.y))
        }
    }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
        guard let touch = touches.first, let start = touchStartLocation else { return }
        if !touchMoved {
            inputHandler.handleTap(location: start, tileMap: tileMap)
        }
        touchStartLocation = nil
        touchMoved = false
        _ = touch
    }

    func applyPinch(scale: CGFloat) {
        inputHandler.handlePinch(scale: scale)
    }
    #endif

    private func updateSelectionRect(from start: CGPoint, to end: CGPoint) {
        selectionRect?.removeFromParent()
        let rect = CGRect(
            x: min(start.x, end.x),
            y: min(start.y, end.y),
            width: abs(end.x - start.x),
            height: abs(end.y - start.y)
        )
        let node = SKShapeNode(rect: rect)
        node.strokeColor = ScenePalette.title.withAlphaComponent(0.8)
        node.fillColor = ScenePalette.title.withAlphaComponent(0.15)
        node.lineWidth = 2
        node.zPosition = 100
        addChild(node)
        selectionRect = node
    }

    private func finalizeSelection(from start: CGPoint, to end: CGPoint) {
        let rect = CGRect(
            x: min(start.x, end.x),
            y: min(start.y, end.y),
            width: abs(end.x - start.x),
            height: abs(end.y - start.y)
        )
        gameState.clearPicked()
        for (id, node) in colonistNodes where rect.contains(node.position) {
            gameState.selectedColonistIds.insert(id)
        }
        if gameState.selectedColonistIds.count == 1 {
            gameState.selectedColonistId = gameState.selectedColonistIds.first
        }
    }

    /// The whole game is taps. Tap a supply pile and the crew goes to work it (JobSystem.crew says who).
    /// Tap one of the crew first to send just them, to a pile or anywhere on the street.
    /// Tap a building of yours to see it. Same rules as web/js/main.js selectEntity.
    private func selectEntity(at location: CGPoint) {
        let gs = gameState
        let picked = gs.pickedIds
        let t = tileMap.tilePosition(worldX: location.x, worldY: location.y)
        // A thief wins the tap: they are the thing in a hurry.
        if let thief = gs.thieves.first(where: { thiefNodes[$0.id]?.frame.insetBy(dx: -10, dy: -10).contains(location) == true }) {
            let who = thiefSystem.chase(gs, thief: thief, picked: picked)
            if let first = who.first {
                let name = gs.colonists.first { $0.id == first }?.name.uppercased() ?? ""
                gs.say(who.count == 1 ? "\(name) IS AFTER THEM" : "\(who.count) AFTER THEM")
                AudioManager.shared.play(.order)
            }
            gs.clearPicked()
            gs.selectedBuildingId = nil
            return
        }
        // People huddle around a square, so the closest one wins, and a pile keeps its own middle.
        func far(_ p: CGPoint) -> CGFloat { hypot(location.x - p.x, location.y - p.y) }
        let onPile = gs.resourceNodes.contains { $0.col == t.col && $0.row == t.row }
        let pileFar = onPile ? far(tileMap.worldPosition(col: t.col, row: t.row)) : .infinity
        let hit = colonistNodes
            .filter { $0.value.frame.insetBy(dx: -6, dy: -6).contains(location) }
            .map { (id: $0.key, far: far(CGPoint(x: $0.value.position.x, y: $0.value.position.y + 6))) }
            .min { $0.far < $1.far }
        if let hit, hit.far < pileFar {
            let again = picked == [hit.id]
            gs.clearPicked()
            if !again { gs.selectedColonistIds = [hit.id]; gs.selectedColonistId = hit.id }
            gs.selectedBuildingId = nil
            AudioManager.shared.play(.tap)
            return
        }
        let building = gs.buildings.first { b in
            let ts = b.type.tileSize
            return t.col >= b.col && t.col < b.col + ts.w && t.row >= b.row && t.row < b.row + ts.h
        }
        // The pile itself, or (fat fingers) one a tile away, unless that tile is a building of yours.
        func near(_ n: ResourceModel) -> Int { max(abs(n.col - t.col), abs(n.row - t.row)) }
        let pile = gs.resourceNodes.first { near($0) == 0 } ?? (building == nil ? gs.resourceNodes.first { near($0) == 1 } : nil)
        if let pile {
            let crew = jobSystem.crew(for: pile, picked: picked, gameState: gs)
            let sent = crew.filter { jobSystem.commandGather(colonistId: $0, node: pile, gameState: gs, pathfinder: pathfinder) }
            if let first = sent.first {
                ping(at: tileMap.worldPosition(col: pile.col, row: pile.row))
                CoachLine.advance(gs, .ordered)
                AudioManager.shared.play(.order)
                let name = gs.colonists.first { $0.id == first }?.name.uppercased() ?? ""
                gs.say(sent.count == 1 ? "\(name) IS ON IT" : "\(sent.count) ON IT")
            } else {
                gs.say(crew.isEmpty ? "EVERYONE IS ALREADY HERE" : "NO WAY THERE")
                AudioManager.shared.play(.deny)
            }
            gs.clearPicked()
            gs.selectedBuildingId = nil
            return
        }
        if let building, picked.isEmpty {
            gs.selectedBuildingId = gs.selectedBuildingId == building.id ? nil : building.id
            return
        }
        gs.selectedBuildingId = nil
        guard !picked.isEmpty else { return }
        let moved = picked.filter { jobSystem.commandMove(colonistId: $0, destCol: t.col, destRow: t.row, gameState: gs, pathfinder: pathfinder) }
        if moved.isEmpty { gs.say("NO WAY THERE") } else { ping(at: tileMap.worldPosition(col: t.col, row: t.row)) }
        AudioManager.shared.play(moved.isEmpty ? .deny : .order)
        gs.clearPicked()
    }

    private func moveThieves() {
        for (id, node) in thiefNodes where !gameState.thieves.contains(where: { $0.id == id }) {
            thiefNodes[id] = nil
            node.run(.sequence([.fadeOut(withDuration: 0.3), .removeFromParent()]))
        }
        for model in gameState.thieves {
            let target = tileMap.worldPosition(col: model.col, row: model.row)
            let node = thiefNodes[model.id] ?? {
                let n = ThiefNode()
                n.position = target
                addChild(n)
                thiefNodes[model.id] = n
                return n
            }()
            if !gameState.isPaused { node.update(model: model, target: target) }
        }
    }

    private func tell(_ news: ThiefSystem.News) {
        func haul(_ l: ThiefModel.Loot) -> String { "\(l.amount) \(l.type.rawValue.uppercased())" }
        switch news {
        case .spawn:
            gameState.say("A THIEF! \(HUD.tap) THEM")
            AudioManager.shared.play(.deny)
        case .steal(let loot):
            gameState.say("THIEF TOOK \(haul(loot)). CATCH THEM")
            AudioManager.shared.play(.remove)
        case .bust(let loot):
            gameState.say(loot.map { "GOT \(haul($0)) BACK" } ?? "THIEF CHASED OFF")
            AudioManager.shared.play(.order)
        case .gone(let loot):
            gameState.say("THIEF GOT AWAY WITH \(haul(loot))")
        }
    }

    /// Where an order landed: a square that opens out and fades.
    private func ping(at point: CGPoint) {
        let ring = SKShapeNode(rectOf: CGSize(width: 28, height: 28))
        ring.strokeColor = SKColor(red: 1, green: 0.87, blue: 0.35, alpha: 1)
        ring.lineWidth = 3
        ring.fillColor = .clear
        ring.position = point
        ring.zPosition = 20
        addChild(ring)
        ring.run(.sequence([.group([.scale(to: 1.9, duration: 0.4), .fadeOut(withDuration: 0.4)]), .removeFromParent()]))
    }

    /// Exact placement: the staged colony and the tests use it. A player's tap goes through `tapPlace`.
    @discardableResult
    func placeBuilding(col: Int, row: Int) -> Bool {
        guard let type = gameState.selectedBuildingType,
              let model = buildSystem.place(type: type, col: col, row: row, tileMap: tileMap, gameState: gameState, pathfinder: pathfinder) else { return false }
        let node = BuildingNode(model: model, tileSize: TileMap.tileSize)
        node.position = CGPoint(x: CGFloat(col) * TileMap.tileSize, y: CGFloat(row) * TileMap.tileSize)
        addChild(node)
        node.playPlaceAnimation()
        buildingNodes[model.id] = node
        AudioManager.shared.play(.place)
        return true
    }

    /// A build card was tapped, then the street: the building lands on the nearest spot that fits.
    private func tapPlace(col: Int, row: Int) {
        guard let type = gameState.selectedBuildingType else { return }
        guard let at = buildSystem.snapSpot(type: type, col: col, row: row, tileMap: tileMap, gameState: gameState),
              placeBuilding(col: at.col, row: at.row) else {
            gameState.say(type == .drill ? "A DRILL GOES BESIDE A SUPPLY PILE" : "NO ROOM THERE. TRY THE STREET")
            AudioManager.shared.play(.deny)
            return
        }
        CoachLine.advance(gameState, .built)
        gameState.inputMode = .normal
        gameState.selectedBuildingType = nil
    }

    private func removeSelected() {
        guard let id = gameState.selectedBuildingId,
              buildSystem.demolish(id: id, tileMap: tileMap, gameState: gameState, pathfinder: pathfinder) else { return }
        buildingNodes.removeValue(forKey: id)?.removeFromParent()
        AudioManager.shared.play(.remove)
        gameState.selectedBuildingId = nil
    }

    private func performSave(slot: Int? = nil) {
        let targetSlot = slot ?? gameState.lastSaveSlot ?? 1
        do {
            try SaveManager.shared.save(slot: targetSlot, gameState: gameState, grid: tileMap.grid)
            gameState.lastSaveSlot = targetSlot
            gameState.showSaveIndicator = true
            gameState.log("Game saved to slot \(targetSlot)")
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in
                self?.gameState.showSaveIndicator = false
            }
        } catch {
            gameState.log("Save failed: \(error.localizedDescription)")
        }
    }
}
