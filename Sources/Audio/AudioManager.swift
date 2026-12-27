import AVFoundation

/// The soundtrack and effects in web/audio (made by scripts/gen_audio.py), the same files the web game plays.
/// Toggles: UserDefaults keys "soundEnabled" and "musicEnabled".
@MainActor
final class AudioManager {
    static let shared = AudioManager()

    enum Effect: String { case tap, order, brick, food, place, deny, remove, join, win }

    private var effects: [Effect: AVAudioPlayer] = [:]
    private var lastPlayed: [Effect: Date] = [:]
    private var music: AVAudioPlayer?
    private var track = "music_day"

    private init() {
        #if os(iOS)
        try? AVAudioSession.sharedInstance().setCategory(.ambient)   // the silent switch wins, other music keeps playing
        #endif
    }

    var soundEnabled: Bool {
        get { UserDefaults.standard.object(forKey: "soundEnabled") as? Bool ?? true }
        set { UserDefaults.standard.set(newValue, forKey: "soundEnabled") }
    }

    var musicEnabled: Bool {
        get { UserDefaults.standard.object(forKey: "musicEnabled") as? Bool ?? true }
        set { UserDefaults.standard.set(newValue, forKey: "musicEnabled"); startMusic() }
    }

    func play(_ effect: Effect, volume: Float = 1) {
        guard soundEnabled else { return }
        // Gathering is a steady knock, not a rattle.
        let gap: TimeInterval = effect == .brick || effect == .food ? 0.42 : 0.04
        guard Date().timeIntervalSince(lastPlayed[effect] ?? .distantPast) >= gap else { return }
        lastPlayed[effect] = Date()
        if effects[effect] == nil { effects[effect] = player(effect.rawValue) }
        effects[effect]?.volume = volume * 0.7
        effects[effect]?.currentTime = 0
        effects[effect]?.play()
    }

    func night(_ isNight: Bool) {
        let name = isNight ? "music_night" : "music_day"
        guard name != track || music == nil else { return }
        track = name
        startMusic()
    }

    private func startMusic() {
        let old = music
        old?.setVolume(0, fadeDuration: 1.5)
        Task { try? await Task.sleep(for: .seconds(1.6)); old?.stop() }   // stays on the main actor
        music = nil
        guard musicEnabled, let next = player(track) else { return }
        next.numberOfLoops = -1
        next.volume = 0
        next.play()
        next.setVolume(0.32, fadeDuration: 2)
        music = next
    }

    private func player(_ name: String) -> AVAudioPlayer? {
        guard let url = Bundle.main.url(forResource: name, withExtension: "mp3") else { return nil }
        return try? AVAudioPlayer(contentsOf: url)
    }
}
