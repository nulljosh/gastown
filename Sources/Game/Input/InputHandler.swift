import SpriteKit

@MainActor
final class InputHandler {
    weak var gameState: GameState?
    weak var cameraController: CameraController?

    var onPlaceBuilding: ((Int, Int) -> Void)?
    var onSelectEntity: ((CGPoint) -> Void)?
    var onSave: (() -> Void)?

    #if os(macOS)
    func handleKeyDown(event: NSEvent) {
        guard let gameState else { return }
        let chars = event.charactersIgnoringModifiers ?? ""
        let modifiers = event.modifierFlags

        // Cmd+S -> save
        if modifiers.contains(.command) && chars == "s" {
            onSave?()
            return
        }

        switch chars {
        case "w", "W":
            cameraController?.panDirection.y = 1
        case "s", "S":
            cameraController?.panDirection.y = -1
        case "a", "A":
            cameraController?.panDirection.x = -1
        case "d", "D":
            cameraController?.panDirection.x = 1
        case " ": gameState.isPaused.toggle()
        case "1": gameState.pickBuilding(.shelter)
        case "2": gameState.pickBuilding(.generator)
        case "3": gameState.pickBuilding(.drill)
        case "4": gameState.pickBuilding(.beacon)
        case "5": gameState.pickBuilding(.dog)
        case "x", "X": gameState.removeRequested = true
        default: break
        }

        if event.keyCode == 53 {
            if !gameState.pickedIds.isEmpty || gameState.selectedBuildingId != nil {
                gameState.clearPicked()
                gameState.selectedBuildingId = nil
            } else if gameState.inputMode != .normal {
                gameState.inputMode = .normal
                gameState.selectedBuildingType = nil
            } else {
                gameState.showSettings.toggle()
                gameState.isPaused = gameState.showSettings
            }
        }

        if let key = event.specialKey {
            switch key {
            case .upArrow: cameraController?.panDirection.y = 1
            case .downArrow: cameraController?.panDirection.y = -1
            case .leftArrow: cameraController?.panDirection.x = -1
            case .rightArrow: cameraController?.panDirection.x = 1
            default: break
            }
        }
    }

    func handleKeyUp(event: NSEvent) {
        let chars = event.charactersIgnoringModifiers ?? ""
        switch chars {
        case "w", "W", "s", "S": cameraController?.panDirection.y = 0
        case "a", "A", "d", "D": cameraController?.panDirection.x = 0
        default: break
        }
        if let key = event.specialKey {
            switch key {
            case .upArrow, .downArrow: cameraController?.panDirection.y = 0
            case .leftArrow, .rightArrow: cameraController?.panDirection.x = 0
            default: break
            }
        }
    }
    #endif

    func handleMouseDown(location: CGPoint, tileMap: TileMap) {
        guard let gameState else { return }
        let tilePos = tileMap.tilePosition(worldX: location.x, worldY: location.y)

        switch gameState.inputMode {
        case .normal:
            onSelectEntity?(location)
        case .build:
            onPlaceBuilding?(tilePos.col, tilePos.row)
        }
    }

    func handleScrollWheel(deltaY: CGFloat) {
        cameraController?.zoom(by: deltaY * 0.01)
    }

    func handleTap(location: CGPoint, tileMap: TileMap) {
        handleMouseDown(location: location, tileMap: tileMap)
    }

    func handlePan(delta: CGPoint) {
        cameraController?.panBy(delta: delta)
    }

    func handlePinch(scale: CGFloat) {
        cameraController?.pinch(scale: scale)
    }
}
