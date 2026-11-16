# Step 36 — near-coordinate boundary counterexample

**BLOCKED.** The 10 m fixed-centre grouping prototype fails the requested boundary criterion. No production function, frontend, or migration was changed. The current implementation in migration 070 remains vulnerable to the near-coordinate averaging reported by Sol.

## Reproduction

The opt-in test `backend/src/geo-group-boundary-prototype.integration.test.ts` runs the real Express app against PostgreSQL/PostGIS. It temporarily replaces `owner_approximate_location` **only in the disposable QA database**, then restores it and deletes the synthetic user. The prototype uses immutable group centres, nearest-centre assignment, a per-owner transaction lock, a 10 m membership radius, and independently generated 40–90 m offsets. The latter ensure that a point within 10 m of its group centre remains approximately 30–100 m from its public marker.

The fixture first establishes five distinct group centres approximately 10.05 m around a synthetic target. It then deliberately selects 200 different listing coordinates, all within 0.9 m of that target, with 40 points assigned to each group. The fixture uses private database information to construct the balanced adversarial distribution; the averaging itself uses **only guest API marker coordinates**. It creates 100 Products and 100 Buy Requests with exact display disabled.

The real API returned five different public points for the 200 nearby listings. In one run their mean was 2.35 m from the synthetic target; in another it was 22.11 m. The second run also verified every individual listing's displacement was within 30–100 m, with a 1 cm numerical tolerance. This is a concrete failure even with immutable centres, locking, and adjusted displacement; it is not evidence that every ordinary user's listings yield the same error.

For context only, a separate local simulation of 5,000 independent sets of five random offsets of 40–90 m found 116 averages under 5 m and 503 under 10 m in one run. This is a Monte Carlo illustration with balanced groups, not 5,000 API attacks or a production-frequency estimate.

To reproduce, create and migrate a **throwaway** local PostgreSQL/PostGIS database named `step36_boundary_qa` on `127.0.0.1:55442`, set `DATABASE_URL` to that database and `GEO_GROUP_BOUNDARY_PROTOTYPE=1`, then run:

```text
npm run test --workspace backend -- src/geo-group-boundary-prototype.integration.test.ts
```

The test intentionally replaces a function while it runs; never point it at a shared or production database. It also relies on the existing settlement-verification service. Exact results vary because the offsets are random.

## Candidate for investigation, not an approved fix

An alternative is a per-owner secret-keyed, spatially continuous displacement field rather than independent random offsets separated by hard group boundaries. For example, use a constant 65 m displacement whose direction varies smoothly with position, with a bounded rate of change and an independently generated private key per owner. Derive the field parameters from a cryptographic PRF, persist the key privately, and do not generate a new offset per listing. Then nearby locations share strongly correlated offsets, with no abrupt grid or group boundary; a 30–100 m individual displacement can be maintained. The field must be stable across restarts and historical migrations, and exact display must remain a separate explicit permission.

As a local-plane sanity check, if the angle changes by no more than 0.002 radians per metre, offsets of points within 0.9 m of a target differ in direction by at most 0.0036 radians. Their mean remains at least approximately `65 × cos(0.0018) − 0.9`, or 64.1 m, from that target. This only addresses simple averaging under these assumptions; it is not a proof for the globe or for other attacks.

This is **not a proven secure design**. In particular, a known exact/public location pair may reveal information about the field and nearby locations; chosen-location, prior-publication, cross-owner, spatial-boundary, geographic-accuracy and concurrency attacks need independent analysis. No migration or application implementation of this alternative was made. Full 1/5/10/20 m distribution and historical-migration testing remain unverified because the initial 10 m grouping failed the stipulated stopping criterion.
