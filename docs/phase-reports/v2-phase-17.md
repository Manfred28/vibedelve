# V2 phase 17: the Wyrm tears in two, Grapple and skill rows move

## Built
- **The Wyrm tears.** After its first knot under half health, or at 40%, it is two halves. The blind back half drifts with the whirlpool. A Lunge into either half ties a knot. For a Ring the halves join.
- **Ouroboros,** its named check on Nightmare: break the joint of the halves, or get out of the circle and let it heal.
- **The whirlpool turns around** at half health on Hard and above.
- **Hits from outside free a partner** from a closed Ring.
- **Grapple is the Wyrm's organ:** new recipe, Apex trait Coil. In the flank of a rope boss it pulls its owner over the body.
- **Skill rows at the first, third and fifth boss:** Crab, Angler, Gyre Wyrm. The Siphon's four nodes moved to the Wyrm unchanged.
- **Save version 9.** The pick of the moved row comes along for a class that has beaten the Normal Wyrm. For others the row is shut until then.
- **Essence ceilings** still count the first three bosses only (changed in phase 18).

## Fixed on the way
- A Ring often gave up although the hunter was in the middle of it.
- Bastion's rear shell softened a crush that comes from every side.

## Not built
- An approach level and modifiers for the Wyrm.

## Measured
- Realistic bots at Expected gear, tuning and holdout: Normal 62 to 82s, Hard 126 to 147s, Nightmare 114 to 152s, 8 to 10 wins of 10.
- A Bastion that parries from one spot: 1 of 10 on Normal, 0 above.
- Bots break the joint of Ouroboros in 13 of 16 tries.
- The other bosses moved a little, because bots carry different skills at each step now. All their gates pass.

## Verification
- `typecheck` and `build` clean. 147 contract checks, five of them new. 271 gated balance cells pass, 65 report-only.
- Looked at in the browser: torn halves, joined Ring, knot, Ouroboros, the guide scene, and the skill rows with a new and an old save.

## Known issues
- **Nobody has played it,** and the build has not been reviewed.
- The Fortress cell with Crusher Maul wins about 75 to 80%, close to its limit of 70%. It did so before this phase too. It now runs on 20 seeds instead of 10.
- The third skill row sits on a hunt that is still optional (fixed in phase 18).
