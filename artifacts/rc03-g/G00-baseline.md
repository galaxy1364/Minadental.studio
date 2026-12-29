# MinaDental RC03-G — G00 Baseline Evidence

- **Instruction ID:** `MD-RC03-G-STRICT-01`
- **Gate:** `G00`
- **Status:** **`BLOCKED / FAIL`** (First unresolved gate — C2A GitHub Actions failing on both `main` and `feat/v6-track-b-integration`)
- **Release Status:** **`RELEASE HOLD`**
- **Human Approval:** **`NOT_APPROVED / PENDING`**
- **Timestamp (UTC):** `2026-12-29T15:18:00Z`

## 1. Repository & Runtime Baseline

- **Repository:** `galaxy1364/Minadental.studio`
- **Branch:** `feat/v6-track-b-integration` (no local upstream tracking branch configured; `git rev-list --left-right --count HEAD...@{upstream}` exited `128`)
- **HEAD SHA:** `522d0ffcafce0e4ae3ef757359b7629687d954ec`
- **Tree SHA:** `853cf40661a55eb970fa89f70ecedcd07d71231e`
- **Divergence vs `origin/main`:** `0` behind / `103` ahead
- **Working Tree:** `?? package-lock.json` (`git diff --stat`: empty)
- **Runtime:** Node `v22.23.5`, npm `12.2.2`, Docker `minadental-pg-audit` (`Up 2 days`)

## 2. Prior Engineering Evidence Present

- `V11`: **Does not exist** in repository history or `docs/engineering/`.
- `V12`: `docs/engineering/V12_BASELINE.md`, `V12_COVERAGE.csv` (987 `NOT_RUN`), `V12_RELEASE_GATE.md` (`RED/HOLD/BLOCKED`).
- `V13`: `docs/engineering/V13_AUDIT_AND_BUG_001.md`, `V13_MATRIX_PRECHECK.json`.
- `RC01`–`RC03-F`: `MD_RC01_RELEASE_REVIEW.md` through `MD_RC03F_RELEASE_REVIEW.md`.
- `G05` precheck (`idbRemoveOutboxItem(item.id)` in `src/context/ClinicContext.tsx`): `0` matches found (`NONE_FOUND`).

## 3. GitHub Actions C2A Verification

| Run ID | Ref / SHA | Workflow | Result | Root Cause |
| --- | --- | --- | --- | --- |
| `52391421222` | `main` | `C2A mounted provider regression (no release)` | **FAIL** (`exit 1`, Chromium & WebKit `0/1` passed) | `scripts/dossier-mounted-provider.test.mjs` failed |
| `52523664678` | `feat/v6-track-b-integration` (`522d0ff`) | `C2A mounted provider regression (no release)` | **FAIL** (`exit 1`, Chromium & WebKit `0/15` passed) | `TypeError: (void 0) is not a function at Object.relock` (`storage.hasClinicVaultHeader` / vault API removed in `ffb1137`, originally present in `8f06f6e`) |

## 4. Next Action to Unblock G00 → G01

1. Restore `activateClinicCacheScope`, `unlockClinicVault`, `hasClinicVaultHeader` (and `ClinicProvider` props `actorUid`, `authorizedStaff`, `cacheScope`) from `8f06f6e` onto `feat/v6-track-b-integration` without regressing `DB03/DB04/DB06/DB10` or `RC02`/`RC03-A..F`.
2. Re-run GitHub Actions C2A (`mounted (chromium)` and `mounted (webkit)`) until `15/15 PASS` on the exact commit SHA.
3. Obtain independent human review approval before closing `G00` or advancing past `HOLD`.
