# Verification record

Round 2 blocker remediation checked 2026-11-27. This record separates executed code checks from external release work.

## Current command results

| Check                      | Observed result                                                                                                                                                                                                                           |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`        | Passed; `tsc --noEmit`, zero errors.                                                                                                                                                                                                      |
| `npm test`                 | **325 passed, 0 failed; 11 test files passed** (103 additional cases over the 222-test baseline).                                                                                                                                         |
| `npm run build`            | Web and extension production builds passed, including local PDF worker, offline app-shell generation, and extension icons.                                                                                                                |
| `npm run format:check`     | Passed; all matched files formatted.                                                                                                                                                                                                      |
| Bundle privacy scan        | 20 built files scanned: zero workspace owner name or personal `/Users/` / `/home/` / Windows user-path hits in `apps/web/dist` and `apps/extension/dist`. Fictional sample identities and the intentional StudioForge attribution remain. |
| Source typing scan         | No explicit `any` casts or TypeScript suppression directives in app/core/test source.                                                                                                                                                     |
| Repeated-marker regression | Existing warmed 1,000-line/duplicate-secret redaction test remains under its 5 ms threshold.                                                                                                                                              |
| `npm run test:rules`       | Not re-run in this remediation. No new emulator pass is claimed.                                                                                                                                                                          |

The builds retain Vite’s nonfatal entry-chunk advisory above 500 kB. No build errors occurred.

```text
Test Files  11 passed (11)
     Tests  325 passed (325)
```

## Round 2 blocker coverage

| Blocker     | Root fix and evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **R2-01**   | Structural base64url JOSE recognition checks a decoded object header and segment structure for JWS/JWT/JWE. Both exact signed audit fixtures, unsigned `alg: none`, opaque payloads, JWE, invalid structures and ordinary dotted host/version strings have regressions. `hybridEngine.test.ts` also uses the installed Firebase browser SDK with controlled fetch to assert neither exact JWT reaches its serialized cloud request body.                                                                                                                                                                       |
| **R2-02**   | `boundedAddress()` preserves sentence punctuation and following contractual clauses while handling multi-comma addresses and common street abbreviations. Vault round trips, High unlimited-liability findings and rendered app findings are verified.                                                                                                                                                                                                                                                                                                                                                         |
| **R2-03**   | Rule matching and protective/negation checks operate on logical clauses, including semicolons and contrast separators. All reported protective counterexamples produce zero findings. The adverse second IP-assignment clause remains quoted and flagged. Raw and sanitized samples retain **6/4/4 findings, scores 90/63/54**.                                                                                                                                                                                                                                                                                |
| **R2-04**   | Known labeled names expand to case-sensitive standalone fragments with common/legal exclusions. Recognizable unlabeled street addresses redact locally. Likely remaining Unicode free-text names in documents or questions block every model construction/request on cloud-capable routes, without reserving a cloud call. Results retain local rule cues and report pending approval. UI tests verify the visible gate, immediate shield/re-run, one-run approval, re-review after edits and pending-question preservation. All samples have zero gate candidates after sanitization.                         |
| **R2-05**   | `rehydrateGroundedAudit()` scopes finding tokens to each anchored quote and summary tokens to grounded findings/substantive source. `rehydrateGroundedAnswer()` uses question/relevant-source support, excludes contact-only metadata for substantive questions and flags unsupported accusatory claims. Fabricated `[PERSON_1] admitted fraud.` remains tokenized with integrity warnings in audit and Q&A. Cross-finding attribution, metadata questions, no-findings summaries, honest grounded identity fixtures and visible Q&A warning rendering are covered. Model triage also uses grounded hydration. |
| **P1-G2-1** | Responsive sample wrapping starts at 850px, aligned with the sidebar collapse. Responsive/extension grids use `minmax(0, 1fr)`, cards can shrink, and phone cards stack. Five production viewport checks below pass.                                                                                                                                                                                                                                                                                                                                                                                           |
| **P1-G2-2** | Loading remains local-only. Successful fetch checks all five Remote Config value sources. Partial remote templates fill unset keys from defaults; valid remote values cache; invalid values fail closed. No-template success activates honest defaults without a fake cache. Fetch errors retain only validated cache or local-only policy.                                                                                                                                                                                                                                                                    |
| **P1-G2-3** | Clearing the paste box clears the error state without wiping manual fields. Editing manual fields clears invalid-paste state and re-enables save. Both independent recovery paths have React regressions.                                                                                                                                                                                                                                                                                                                                                                                                      |

The existing `artifacts/r2-audit/` characterization probes and evidence were inspected and left unchanged for Round 3. Several deliberately assert old defects and are not counted as passing remediation tests. Fixed-behavior regressions live in the regular suite.

## Production layout checks

Used Orca’s embedded browser against the local production preview. Measurements check `document.documentElement.scrollWidth`, body width, control/card bounds and internal card overflow. The 390×844 screenshot was visually inspected: Online, Connect Firebase and all three samples are unclipped. Measurements were taken before running an audit, at scroll position zero.

| Viewport | Root/body width | Horizontal overflow | Desktop primary CTA top–bottom                     |
| -------- | --------------- | ------------------- | -------------------------------------------------- |
| 1440×900 | 1440 / 1440     | None                | 507.30–540.30; above fold                          |
| 1280×800 | 1280 / 1280     | None                | 507.05–540.05; above fold                          |
| 880×800  | 880 / 880       | None                | 507.05–540.05; above fold                          |
| 400×800  | 400 / 400       | None                | Phone; desktop fold rule does not apply            |
| 390×844  | 390 / 390       | None                | Phone; all three sample buttons visible by default |

The same DOM with `.extension` layout styles at 360px also measured 360px root width with no overflowing cards/controls. This is a CSS check, not an unpacked-extension runtime certification.

Local measurement output: `/tmp/vaultbridge-r2-viewports.json`. The existing audit artifacts were not overwritten.

## Installed SDK boundary and release limits

The runtime uses installed `firebase@13.4.0` / `@firebase/ai@3.1.0`. Preparation calls `GenerativeModel.initializeDeviceModel(onProgress)`; inference uses structured output and actual lowercase SDK `inferenceSource` values. Source labels and diagnostics remain honest. Controlled transport tests use the real installed SDK serializer with synthetic credentials and intercepted fetch; they do not call a real project.

Successful live Gemini/Nano inference, actual App Check/Auth/Remote Config/Firestore operation, live Hosting, public repository/video and real unpacked-extension execution remain external release checks. No deployment or live-service certification is claimed. The code preserves the registered debug-token development path for MV3; public extension attestation still needs a trusted backend.

Deterministic identity detection and lexical grounding are finite review safeguards. They do not establish universal PII coverage, complete legal analysis, factual truth of every model sentence or immunity to prompt injection. Review payloads and reports; choose strict local processing when residual disclosure is unacceptable.
