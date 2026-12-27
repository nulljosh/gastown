# Controls

Every tap, click and key in Gastown. These match `Sources/Game/Input/InputHandler.swift`, `web/js/input.js`
and the Controls list in Settings. For how the game itself works, see [RULES.md](RULES.md).

## Touch (iPhone, iPad, and phones in the browser)

| Gesture | Action |
|---------|--------|
| Tap a supply pile | Send the crew: the ones you picked, or else everyone free, or else the nearest one working somewhere else |
| Tap a person | Pick that person. Tap a pile or the street next and only they go |
| Tap a build card, then the street | Build it. It lands on the nearest spot that fits, and a drill lands beside the nearest pile |
| Tap one of your buildings | Shows what it does, with a REMOVE button |
| Tap FREE | Jump to someone who is waiting for an order |
| Drag | Pan the camera |
| Pinch | Zoom in and out |

## Keyboard and mouse (Mac and browser)

| Input | Action |
|-------|--------|
| Click | The same as a tap above |
| Drag over empty ground | Pick several people with a box (a drag under 6 pt is a click) |
| W A S D or arrow keys | Pan the camera |
| Scroll wheel | Zoom in and out |
| 1 to 4 | Pick a build card (1 shelter, 2 generator, 3 drill, 4 Steam Clock). Press it again to put it back |
| X or Delete | Remove the building you have picked |
| Space | Pause or resume |
| Cmd+S | Save |
| Esc | Put down the card, or clear your picks, or open Settings |

## Notes

- A card that is dim tells you what it still needs when you tap it.
- After each order your picks clear, so the next tap on a pile sends whoever is free.
- People only move or work when you tell them to. Machines are the only thing that works alone.
