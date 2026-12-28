<img src="icon.svg" width="80" height="80" alt="Gastown icon">

![version](https://img.shields.io/badge/version-v2.3.0-blue) [![tests](https://github.com/nulljosh/gastown/actions/workflows/test.yml/badge.svg)](https://github.com/nulljosh/gastown/actions/workflows/test.yml) ![license](https://img.shields.io/badge/license-Apache%202.0-green)

Raise the Steam Clock.

Gastown is a small colony game set in rainy Vancouver. Tap a pile of bricks and your crew goes to work. Build a drill beside it and the drill takes over. Five buildings, three supplies and one goal: raise the Gastown Steam Clock. People only do what you ask. Machines run by themselves.

<a href="https://apps.apple.com/app/id6782618198"><img src="landing/app-store.svg" alt="Download on the App Store" height="40"></a>

<img src="screenshots/gastown-1.jpg" width="600" alt="Gastown at night: the crew beside a shelter, two generators and a drill, street lamps lit, build cards along the bottom">

<img src="screenshots/gastown-2.jpg" width="280" alt="Gastown on a phone: four people waiting on a wet street, a pile of bricks, and four build cards"> <img src="screenshots/gastown-3.jpg" width="280" alt="Gastown on a phone: the Steam Clock raised and the win card">

## How to play

Tap a supply pile to send your crew. Tap a build card, then the street. That is all of it. The full rules are in [docs/RULES.md](docs/RULES.md).

## Features

- **One tap sends the crew.** Everyone who is free walks to the pile you tapped and works it until you say otherwise. Tap one person first to send only them.
- **Five buildings.** Shelters add four beds. Generators make power. A drill beside a pile mines it and burns power. A guard dog chases off thieves. The Steam Clock is the win.
- **Thieves.** From day two they grab your supplies and run. Tap one to send someone after them.
- **Three supplies.** Food, bricks and power.
- **The crew grows.** A free bed and 10 food bring one more person each day, up to 20.
- **Win.** Raise the Steam Clock in three stages: 8,000 bricks and 1,000 power in all. The first two stages each let you keep one of three upgrades.
- **Nothing to lose.** Nobody gets hungry or hurt and there is no timer.
- **Saves.** Autosave runs about once a minute. There are three save slots.
- **Apple.** iPhone, iPad and Mac, with three more maps in Gastown Pro.
- **Web.** The same game runs in a browser, with WebMCP tools for browser agents.
- **Apple Watch.** A quick reference for building costs.

## Run

```bash
xcodegen generate && open Gastown.xcodeproj
```

Needs Xcode 16 or later. The app targets iOS 17 and macOS 15.

Other ways in:

- **Web.** `cd web && python3 -m http.server 8000`, then open http://localhost:8000. Modules need a server, so `file://` will not work.
- **Headless playthrough.** `scripts/playthrough.sh 200` plays the bot to the win with no window.
- **Films.** `sh scripts/film.sh` records the trailer and the let's play from the web game, with no window.
- **Apple Watch.** `cd watchos && xcodegen generate && open GastownWatch.xcodeproj`

## Tests

```bash
node --test
xcodebuild test -project Gastown.xcodeproj -scheme Gastown -destination 'platform=macOS' -only-testing:SimTests
```

`node --test` runs the web tests, including `web/winnable.test.mjs`, which plays the game to a win. The Swift tests live in `Tests/SimTests.swift`.

## Docs

- [Rules](docs/RULES.md): how to play, on one page.
- [Controls](docs/CONTROLS.md): every key, click and tap.
- [Whitepaper](docs/WHITEPAPER.md): how the game works and why.
- [Architecture](docs/ARCHITECTURE.md) and [Web API](docs/API.md).
- [Changelog](docs/CHANGELOG.md).

Found a security problem? Email info@jaybulb.com. See [SECURITY.md](docs/SECURITY.md).

## Privacy

Gastown collects nothing. Saves stay on your device. There are no accounts, no analytics and no network calls. The full [privacy policy](https://gastown.jaybulb.com/app/privacy) is on the site.

## License

Apache License 2.0. See [LICENSE](LICENSE). Copyright 2026 Joshua Trommel.

The Gastown Sans typeface is Inter, renamed. It stays under the SIL Open Font License 1.1, see [Resources/Fonts/OFL.txt](Resources/Fonts/OFL.txt).
