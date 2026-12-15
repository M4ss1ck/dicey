# RNG-authoritative rolls with 3D presentation

Status: accepted

Rolls must stay exactly uniform, as in the original app's rejection-sampled crypto RNG, while the dice are rendered and thrown as realistic 3D physics bodies. Physics-only outcomes depend on engine tuning and hardware and cannot be verified as unbiased, so the crypto RNG stays the source of truth for each die's value; the 3D layer runs its normal tumble and then forces the visible top face to match the RNG value (Teall-style face relabeling, as used by `@3d-dice/dice-box-threejs`). Results, totals, verdicts, and history are recorded only when the roll settles; reduced motion shows the settled 3D dice immediately, and a browser without WebGL falls back to the original 2D SVG dice with the same RNG values.

Consequences: the RNG and scoring logic remain pure and unit-testable, and the 3D layer is a presentation of an already-decided roll rather than the judge of it.
