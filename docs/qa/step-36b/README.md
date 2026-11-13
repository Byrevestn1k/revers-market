# Step 36B — geo privacy frontend QA

Status: ready for independent Sol review; Step 36 as a whole is not yet independently reviewed.

- Tested against the real local Express API and a separate PostgreSQL/PostGIS database migrated through 069. Local QA accounts were used only in the isolated database.
- Chromium at 1280, 390 and 320 px: created and published a Product and Buy Request, selected a map point, switched precise display on and off, saved, reopened, and checked the resulting public coordinates through the API. A closed Buy Request's exact point was revoked. A Product draft was saved and reopened at 320 px.
- A Buy Request with an existing Seller Offer: toggled precision and saved at 1280, 390 and 320 px; its delivery options stayed unchanged.
- Chromium at 1280, 1024, 768, 390 and 320 px: checked both creation forms and both editing forms, including the precision control and horizontal overflow. The Product editing help panel was opened and closed while preserving the entered name and precision.
- At 1280, 390 and 320 px the guided help was opened on both creation forms and advanced to the location step; the precision control remained interactive and the entered name and selection persisted after closing help.
- At 1280, 390 and 320 px, opened Product and Buy Request map markers in both precision modes and checked the corresponding labels and horizontal overflow. Public detail page labels were checked in both modes at the same widths.
- `npm run typecheck`, `npm run build`, `vitest run frontend/src/address-model.test.ts`, and `vitest run frontend/src/map-clusters.test.ts` passed. The build reported the existing large-chunk advisory.
- Step 36A backend tests were not repeated because backend code was not changed. Physical devices, real mobile keyboards, and live push delivery were not tested.
