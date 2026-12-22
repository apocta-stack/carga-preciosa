---
name: verification
description: Run before saying any change to Carga Preciosa is done. Deterministic pass or fail checks, then a look at the pictures.
---

# Verification

1. `npm run verify`. Exit code 0 and "All checks passed", or it is not done.
2. Changed driving, riders, road, obstacles or scoring? Also `npm run verify -- --full`.
3. Changed anything visible? Open the matching pictures in `shots/` (`scene-*.png`, `dev-*.png`) and look: whole truck bed visible, nothing overlapping, road is earth.
4. Two failed fixes for the same problem: go back to the last commit and try a smaller piece.
5. Report the numbers, and say what was not checked.

Difficulty should stay near: careful driver wins almost always, average most runs, reckless about half.
