# Step 36 P2 — shared public location QA

Status: ready for independent Sol re-review. All database checks used isolated PostgreSQL/PostGIS instances and synthetic accounts; no main database migration was run.

Migration 070 keeps a private, persistent mapping keyed by owner and the exact six-decimal coordinates already stored on the listing. It reuses an existing valid approximate point where possible, generates a cryptographically random 30–100 m displacement when needed, and uses a unique constraint and conflict handling for simultaneous writes. The mapping remains after listings move away or are deleted, until the owner is deleted.

Validation:

- The real Express API created 100 Products and 100 Buy Requests for one owner at one coordinate; a guest map request returned 200 identical approximate points. Their average equalled that single point. The test also covered a different owner, returning to a previous point, exact-display opt-in and revocation, radius and stable result order, and 20 simultaneous database inserts across both listing tables. Adjacent distinct stored coordinates had distinct mapping keys.
- A second 200-listing HTTP run stopped and restarted the Express process, checked four original listings, and created another listing that reused the same public point.
- On a separately prepared 069 database with synthetic historical Products, Buy Requests, a Seller Offer, a completed Deal and an in-progress Deal, the standard migrator applied 070. Private coordinates, links, statuses, quantities, order items and snapshots matched before and after; both participants retained access and delivery data. Re-running the migrator did not regenerate points.
- Legacy profile-only records with an explicitly public matching profile point were unified with the same owner's listings. Missing or revoked profile locations were not used as private fallbacks. A separate legacy run replaced invalid approximate geometries with safe shared points and suppressed an invalid unapproved profile-only point.
- Backend typecheck passed. Focused tests passed: `shared-listing-geo.integration.test.ts`, `geo-nearby-privacy.integration.test.ts`, `delivery-options.integration.test.ts`, `delivery-compatibility.test.ts`, `map-service.test.ts`, and `demand-matching.test.ts`. To repeat the persisted integration test, set `DATABASE_URL` to an isolated migrated database and run `npm run test --workspace backend -- src/shared-listing-geo.integration.test.ts`; the test uses the existing settlement verification service.
- Frontend and Step 36B browser tests were not repeated because no frontend code changed. Map results retain the existing title/relevance ordering; the API does not offer a distance-sort option.

Points revealed before this migration cannot be recalled. Different owners or different stored coordinates deliberately retain independent points, so information from several such points or an independently public profile may still be correlated. Approximation is not absolute anonymity. Profile-only historical records without a currently eligible public profile point are hidden from the map until the owner supplies a location.
