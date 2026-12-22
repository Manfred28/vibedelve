# V2 phase 10: One water (the new UI)

## Built
- **The den** replaces the hub: a cave you swim in, with trophies, a dummy that hits back, a conch that calls a friend, and a gate for every hunt in the shaft below. Closed gates are overgrown. A crack beside a beaten gate is the short way.
- **The fight view:** health, dashes, topple beads and part damage sit on the two bodies. No panels. Holding `F` shows names and numbers.
- **The carcass:** loot is torn out in at most three strikes, and only then the way home opens, for each hunter on their own.
- **The body view** (`Tab`): wearing, building and upgrading organs, all organs of both classes, Essence and skills.
- **Defeat** ends in front of the gate you came through, without a screen in between.
- **Co-op:** friends see each other in the den; the first to dash through a gate takes both along.
- Gamepad support, keyboard only play, and a switch from holding to toggling.
- Pause panel and combat guide as the only plain panels.
- Five den checks, among them the time from the den to every gate.

## Cut
- The hub's five tabs, title screen, result screen, room window, settings popover, icon sets and `lucide-react`.
- The training arena with its list of boss moves. The dummy in the den stays.
- The network test window. Adding `?latency=TARGET_120MS` or `?latency=HIGH_200MS` to the address does the same.
- The last chosen hunt in the saved profile. The gate you return to replaces it.

## Changed on the way
- The cursor's aim follows the camera on every frame, also in fights. Before, it only changed when the mouse moved.
- The den's gates moved closer together (180 apart) and its current got stronger, so that Bastion also reaches every hunt in 5s.
- New profiles started with the sound at zero, because a missing setting was read as 0. Fixed.
- Downed hunters get up when the boss dies, so that they can collect their loot.

## Verification
- Typecheck, build, all contract checks and the balance gate pass.
- Played in the browser with scripted input: den, gate, way in, fight, kill, carcass, building an organ, way home, defeat and return, pause panel, guide, Bastion with late-game gear, Essence and skills.
- Co-op with two tabs on one computer: calling, joining, a guest starting a hunt, a kill, and each hunter going home alone.

## Known issues
- Nobody has played it yet. The score in `docs/UI_DESIGN.md` needs people.
- The gamepad was tested with a simulated one only.
- Co-op was not tested over a real connection.
