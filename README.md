# Sid's Geometry Training

Live: https://math.srivatsan.me (hub) · https://math.srivatsan.me/geometry/ (app)

## Pre-deploy gate (required)

Before every deploy, run:

```
node tests/checker-gate.mjs
```

Exit code 1 means do not deploy. The gate checks numeric equivalence forms a
student actually writes (fractions, exact sqrt expressions, decimals, labels),
replays every historical correct-but-rejected answer from telemetry, and
audits the generated bank across seeds/tiers. To verify production bytes,
download the live page and pass it: `node tests/checker-gate.mjs /path/to/live.html`.

Deploy: push to GitHub, then redeploy the Vercel project
`sid-geometry-training` from the latest commit (pushes do not auto-deploy),
then verify the live file is byte-identical and re-run the gate on it.
