# MinaDental cloud preview

The deployed md-status function exposes only health and schema readiness. It checks the presence of seven application tables with RLS enabled. This is not a staff session, an RLS policy audit or a clinical API. Keep gateway JWT verification enabled. Use the project legacy anon token only in MD_SUPABASE_ANON_JWT when running node scripts/check-edge-status.mjs. Never use the service role token.

The optional firebase.preview.json is for a static test build with synthetic data only. It provides no API rewrites. The app still relies on same-origin Express endpoints and cannot use the status endpoint as its backend. Never deploy this configuration to the live channel. Build from the tested branch and use the Firebase Hosting emulator first. The edge origin allowlist is limited to the project's two standard hosting origins. Preview channel URLs need separate explicit review before use.

Before release, verify the administrator account, rotate previously exposed database credentials, verify remote staff permissions and tenant isolation, and test write, retry, conflict and restore flows in a disposable environment. Verify independent encrypted storage and mobile sync. Do not enable clinical writes or import patient data based on a readiness check.

## Firebase identity diagnostic

GET /functions/v1/md-identity/check accepts a Firebase ID token as Bearer only after the platform gateway validates it. Never send credentials in URLs. Configure the Supabase third-party Firebase provider first and verify the Firebase project ID against the app config. The account must sign in through Google, have verified email and an authenticated role claim. Do not overwrite any existing custom role. A gateway 401 means no successful end-to-end login has been established. Keep verify_jwt enabled.

The diagnostic returns only booleans. Even a successful identity check grants no clinic access. Do not reuse this endpoint as staff authorization or revocation checking. Test with an approved non-patient test user, map their stable provider ID to an active staff entry separately and enforce revocation and clinic scoping before enabling clinical APIs. No token belongs in console logs or issue reports.
