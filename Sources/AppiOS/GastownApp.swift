import SwiftUI
import SpriteKit

@main
struct GastownApp: App {
    /// `-calm` (UI tests): no city behind the title screen. A UI test reads every node on screen, hidden or not, and
    /// the city's tiles made each look take over a minute.
    static let calm: Bool = {
        #if DEBUG
        ProcessInfo.processInfo.arguments.contains("-calm")
        #else
        false
        #endif
    }()

    @State private var themeChoice = Theme.choice
    @State private var gameState = GameState()
    // ponytail: `-colony` (store screenshots and QA) skips the menu; GameScene stages the colony.
    @State private var showMenu = !ProcessInfo.processInfo.arguments.contains("-colony")
    @State private var loadSlot: Int? = nil
    @State private var menuBackdrop = GameState.menuBackdrop()

    var body: some Scene {
        WindowGroup {
            ZStack {
                if showMenu {
                    if !Self.calm {
                        GameSceneView(gameState: menuBackdrop, loadSlot: nil)
                            .accessibilityHidden(true)   // scenery, nothing to read out
                    }
                    MenuSceneView(
                        onNewGame: {
                            gameState = GameState()
                            gameState.tutorialStep = 0
                            loadSlot = nil
                            showMenu = false
                        },
                        onLoadGame: { slot in
                            loadSlot = slot
                            gameState = GameState()
                            gameState.tutorialStep = nil
                            if SaveManager.shared.load(slot: slot) != nil {
                                gameState.lastSaveSlot = slot
                            }
                            showMenu = false
                        }
                    )
                    .overlay(alignment: .bottom) { TitleBar() }
                } else {
                    GameView(gameState: gameState, loadSlot: loadSlot)
                }
            }
            .preferredColorScheme(themeChoice.colorScheme)
            .onReceive(NotificationCenter.default.publisher(for: .themeDidChange)) { _ in
                themeChoice = Theme.choice
            }
            .statusBarHidden()
        }
    }
}

struct MenuSceneView: UIViewRepresentable {
    var onNewGame: () -> Void
    var onLoadGame: (Int) -> Void

    func makeUIView(context: Context) -> SKView {
        let view = SKView()
        view.allowsTransparency = true
        view.backgroundColor = .clear
        let scene = MenuScene(size: CGSize(width: 1280, height: 800))
        scene.scaleMode = .aspectFill
        scene.onNewGame = onNewGame
        scene.onLoadGame = onLoadGame
        view.calmForTests()
        view.presentScene(scene)
        return view
    }

    func updateUIView(_ uiView: SKView, context: Context) {}
}

struct GameView: View {
    @Bindable var gameState: GameState
    var loadSlot: Int?

    var body: some View {
        ZStack {
            GameSceneView(gameState: gameState, loadSlot: loadSlot)
            HUDView(gameState: gameState)
        }
    }
}

struct GameSceneView: UIViewRepresentable {
    let gameState: GameState
    var loadSlot: Int?

    func makeUIView(context: Context) -> SKView {
        let view = SKView()
        #if DEBUG
        view.showsFPS = true
        view.showsNodeCount = true
        #endif
        view.ignoresSiblingOrder = true
        let scene = GameScene(gameState: gameState)
        if let slot = loadSlot {
            scene.savedData = SaveManager.shared.load(slot: slot)
        }
        view.calmForTests()
        view.hideTilesFromTests()
        view.presentScene(scene)

        let pinch = UIPinchGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.handlePinch(_:)))
        view.addGestureRecognizer(pinch)
        context.coordinator.scene = scene
        return view
    }

    func updateUIView(_ uiView: SKView, context: Context) {}

    func makeCoordinator() -> Coordinator { Coordinator() }

    @MainActor
    final class Coordinator: NSObject {
        weak var scene: GameScene?

        @objc func handlePinch(_ recognizer: UIPinchGestureRecognizer) {
            let scale = recognizer.scale
            recognizer.scale = 1.0
            Task { @MainActor in
                scene?.applyPinch(scale: scale)
            }
        }
    }
}

private extension SKView {
    /// `-colony` (store pictures, UI tests): keeps the board's thousands of tiles out of what a UI test reads. With them
    /// in, one look took over a minute and timed out, so the test never found the build cards. Nothing on screen changes.
    func hideTilesFromTests() {
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("-colony") { automationElements = [] }
        #endif
    }

    /// `-calm` (UI tests): the scene stops after a second, so a slow CI simulator has time to answer taps on the title screen.
    func calmForTests() {
        guard GastownApp.calm else { return }
        preferredFramesPerSecond = 2
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in self?.isPaused = true }
    }
}
