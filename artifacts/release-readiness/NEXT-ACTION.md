# Next Actions (`RELEASE STATUS = HOLD`)

All automated software, security, C2A/C2B browser (`42/42`), Phase-0 (`8/8`), `DB01–DB10` (`10/10`), `MD-RC02`, `MD-RC03-A/B/C/D/E/F`, and PG16 backup/restore (`RTO=7.89s`, `27/27` tables exact) checks are **`PASS`** on `rc/md-prod-rc1`.

## Remaining Non-Agent Gates Before R6 Pilot (Real Patient Data)
1. **Owner (GitHub Admin):** Enable Branch Protection on `main` requiring `ci-audit` and `c2a-gate` (`MD-GOV-BP-01`, currently `HTTP 404`).
2. **ChatGPT (`C01/B03`):** Review PR #5 (`6ef6084`) + `rc/md-prod-rc1` + raw Run `52559340275`; clarify `MD-B03-002` if external.
3. **Owner + DevOps:** Rotate Supabase live DB password (`V10-SEC-ROTATE`), verify Google Cloud HTTP-referrer restriction on Firebase Web `apiKey`, and approve staging run of `rc03d`/`rc03e` SQL proposals.
4. **Owner (Physical Devices):** Verify `1.3.0 / 10700` install/update/offline/restart on real Android, iPhone (`iOS 27`), and Windows (if in scope).
5. **Owner Approval (R6):** Explicitly authorize merging PR #5 and starting a small controlled clinic pilot.
