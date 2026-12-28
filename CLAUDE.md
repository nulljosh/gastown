# gastown

Gastown. 2.3.0 (2026-12-28): thieves and the guard dog; one tap sends the crew. macOS + iOS colony game set in Vancouver, fully player-controlled (no autoplay). 2.0 is the simplification: a swarm you command, machines that run themselves, one goal (raise the Gastown Steam Clock, internal id `beacon`). Live at `https://gastown.jaybulb.com`, web app at `/app`. License Apache 2.0.

## The loop

Live /loop on gastown: fix the game, QA until it works. See `docs/LOOP-HANDOFF.md` for resume state and next steps.

## Rules

- SpriteKit for all rendering, no UIKit/AppKit views in game scene
- Colonists act only on orders. Never reintroduce auto-assignment (removed 2026-07-02 and 2026-08-02). Automation belongs to buildings (drills, generators), never to colonists.
- Rules that exist twice (Beacon cost and win, gather/drill/generator rates, beds, recruits) must match between `Sources/` and `web/js/`. Change both or neither. `node web/sim.mjs` and `scripts/playthrough.sh` must both keep winning.
- 2.0 cut: no needs, stats, traits, XP, weapons, quests, oxygen or cash. Thieves (2026-12-28) are the only enemy: they steal, never hurt or break (`ThiefSystem.swift` and `web/js/thieves.js`, same rules). Saves moved to `nyc2_save_` (web) and `save2_N.json` (native); 1.x saves are ignored.
- The Gastown Sans typeface is built by `scripts/gen_font.py`. Don't hand-edit the .ttf files.
- No emojis. No em dashes in docs.

## Gastown Pro (Apple apps, from 2.1.0)

`Sources/HUD/AppPro.swift` is the same file in every app; `GastownPro.swift` has this app's words and the bar over the title screen. Maps are `CityMap` in `WorldGenerator.swift`: a new one changes water and supplies, never rules, and `scripts/playthrough.sh` must win on all of them. Only Gastown exists on the web. Keep `UITests/Gastown.storekit` the same as App Store Connect. Money: `docs/MONEY.md`.

## Controls (2.2.0)

A tap on a pile is the order (`crewFor` / `JobSystem.crew(for:)` say who answers). Build cards are always on screen; placement snaps (`snapSpot`). No demolish mode, no build menu, no modal tutorial: one help line. How to play is `docs/RULES.md`; keep it true.

## Landing

- The game fills the first screen (an iframe of `/app`), then the trailer and the let's play, like Ho Ho Horde (Joshua, 2026-12-27; replaces the 2026-10-21 "no embedded game" rule).
- `sh scripts/film.sh` records `landing/film/trailer.mp4` and `letsplay.mp4` from `web/js/film.js` with no window. Record again whenever the map, sprites or HUD change.
- Sprites: `uv run --with pillow python3 scripts/gen_sprites.py`. The art is our own; Ho Ho Horde was the inspiration, never the source.

## Structure

- **Sources/**: the only game source tree and the build target (see `project.yml`). Game logic, models, HUD.
- **web/**: the browser game, plain ES modules, no bundler. `scripts/build-site.sh` copies it to `dist/app/`.
- **watchos/**: quick-reference companion app, its own XcodeGen project.
- `Sources-Shared/`, `Sources-macOS/`, `Sources-iOS/`, `nyc-ios/` are gone. Don't recreate them.

## Run

```bash
xcodegen generate && open Gastown.xcodeproj
```

## Key Files

- Sources/Game/Scenes/GameScene.swift: Main gameplay loop, input → command wiring
- Sources/Game/Systems/JobSystem.swift: Colonist orders (commandMove, commandGather)
- Sources/Game/Systems/ColonySystem.swift: machines (generator, drill), recruits, victory (`isVictory`)
- Sources/Game/Systems/Pathfinder.swift: Bitmap plus breadth-first search
- scripts/playthrough/DemoBot.swift: the bot for the headless playthrough. Outside Sources/ on purpose, the app never plays itself
- Sources/Game/Systems/BuildSystem.swift: Building placement and demolition
- Sources/Models/BuildingModel.swift: the five buildings and the Beacon cost (matches `web/js/state.js`)
- Sources/Models/GameState.swift: Central state
- Sources/Models/SaveManager.swift: JSON save/load (3 slots, autosave every 60 ticks)
- scripts/playthrough.sh: headless win check. `scripts/gen_font.py`: Gastown Sans
- Tests/SimTests.swift and web/*.test.mjs: `node --test` runs the web tests

## Ship gotchas
- iPad orientations need a real `Resources/Info-iOS.plist`; the `INFOPLIST_KEY_UISupportedInterfaceOrientations~ipad` build setting is silently dropped (ITMS-90474).
- iOS bundle id is `com.heyitsmejosh.nyc` (matches the ASC record 6782618198), not `.nyc.ios`.
- Store screenshots must show gameplay. The title screen counts as a splash (2.3.3 rejection, 2026-08-26). Capture from a Release sim build.
- `showsFPS`/`showsNodeCount` stay behind `#if DEBUG`.
- Resubmitting after UNRESOLVED_ISSUES means cancelling that submission first.
- Watch app (`watchos/`) is a standalone quick reference ported from `Sources/Models/`: no pairing, network or App Group.

## Open
- Define concrete next steps to ship the game
- Native 2.2.0 has only been checked on GitHub's Macs, never by hand
