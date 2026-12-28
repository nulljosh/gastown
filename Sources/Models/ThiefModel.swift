import Foundation

/// Someone after your supplies. Not saved: whoever was about is gone on load.
struct ThiefModel: Identifiable, Sendable {
    var id = UUID()
    var col: Int
    var row: Int
    var homeCol: Int
    var homeRow: Int
    var pathCols: [Int] = []
    var pathRows: [Int] = []
    var loot: Loot?

    struct Loot: Sendable {
        var type: ResourceType
        var amount: Int
    }
}
