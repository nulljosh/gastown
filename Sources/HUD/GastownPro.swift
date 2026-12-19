import SwiftUI

extension ProPlan {
    static let app = ProPlan(
        name: "Gastown Pro", base: "com.heyitsmejosh.nyc.pro", firstVersion: "2.1.0", firstBuild: "202612182000",
        symbol: "map.fill",
        points: [("Three more maps: Kitsilano, Granville Island, Stanley Park", "map"),
                 ("Two more saved colonies", "square.stack")],
        alwaysFree: "The whole game stays free on the Gastown map, with every building and one saved colony.",
        privacy: URL(string: "https://gastown.jaybulb.com/privacy.html")!)
}

extension CityMap {
    /// The map the next new game uses. Gastown is free, the rest are Gastown Pro.
    @MainActor static var current: CityMap {
        guard ProStore.shared.isPro else { return .gastown }
        return UserDefaults.standard.string(forKey: "map").flatMap(CityMap.init) ?? .gastown
    }
}

/// Over the title screen: which map a new game uses, and Get Pro.
struct TitleBar: View {
    @AppStorage("map") private var picked = CityMap.gastown
    @ObservedObject private var pro = ProStore.shared
    private var map: CityMap { pro.isPro ? picked : .gastown }

    var body: some View {
        HStack(spacing: 12) {
            Menu {
                ForEach(CityMap.allCases, id: \.self) { m in
                    Button {
                        Task {
                            if m != .gastown { guard await pro.allows() else { return } }
                            picked = m
                        }
                    } label: { if m == map { Label(m.name, systemImage: "checkmark") } else { Text(m.name) } }
                }
            } label: { Label("Map: \(map.name)", systemImage: "map") }
            .accessibilityIdentifier("map")
            // Not ProRow: its sheet would take the white tint below, and the plans would be white on white
            if pro.isPro {
                Label("You have Gastown Pro", systemImage: "checkmark.seal.fill")
            } else if ProStore.canSell {
                Button("Get Gastown Pro") { pro.showingPlans = true }.accessibilityIdentifier("get-pro")
            }
        }
        .font(.gastown(size: 15, weight: .bold))
        .foregroundStyle(.white)
        .buttonStyle(.bordered)
        .buttonBorderShape(.capsule)
        .controlSize(.large)
        .tint(.white)
        .fixedSize()
        .padding(16)
        .proPlans($pro.showingPlans)
        .tint(Theme.accent)   // for the plans; the white above is for the buttons over the scene
    }
}
