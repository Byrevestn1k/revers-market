import { defineConfig, devices } from '@playwright/test'

// The guarded API and proxy must already be running; never start the default dev server.
if (process.env.E2E_BASE_URL !== 'http://127.0.0.1:5181') throw new Error('Step 36 requires the isolated QA proxy')
export default defineConfig({
    testDir: '.',
    testMatch: ['step36-acceptance.spec.ts', 'public-landmark.spec.ts', 'listing-city.spec.ts', 'map-city-race.spec.ts'],
    workers: 1,
    reporter: 'list',
    use: { baseURL: process.env.E2E_BASE_URL, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
    projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
