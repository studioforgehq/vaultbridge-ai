# VaultBridge AI

**Private by architecture.** A split-trust document and contract copilot for the web and a Chrome MV3 side panel, built by **StudioForge** for the `#BuildHybridAI 2026` submission brief.

**Live Production Demo:** [https://vaultbridge-ai-hq.web.app](https://vaultbridge-ai-hq.web.app) (connected to live Firebase AI Logic, App Check via reCAPTCHA Enterprise, Anonymous Auth, Remote Config, and sanitized 6-field Firestore history).

Raw identities remain in an in-memory browser vault. Firebase AI Logic receives tokenized text, and the browser restores identities only after inference. Judges can try three fictional contracts immediately, with no account or configuration. When run locally without Firebase credentials, that experience is explicitly labeled **Local Deterministic Fallback / Preview Mode**; it never impersonates Gemini Nano or cloud Gemini.

## Run in one minute

Requires **Node 24.12+** (Node 24 LTS recommended) and npm. Java 21+ is needed only for the Firestore emulator tests.

```sh
npm ci
npm run dev
# Open http://localhost:5173
```

Click a sample contract to run an audit in one click, or use **Run private audit** in the **ACTIVE DOCUMENT** header. Samples stay visible on mobile. The regression suite currently contains **327 passing application tests**. Try **Cloud payload proof** to compare the local vault, prepared sanitized prompt, and re-hydrated report. The preview is a known-pattern scanner, with concrete clause quotes and suggested negotiation language. No API key is required.

```sh
npm test                 # Unit, Firebase SDK integration-boundary, React component tests
npm run typecheck        # Strict TypeScript, both surfaces and tests
npm run build            # Builds apps/web/dist and apps/extension/dist
npm run test:rules       # Firestore emulator access-control tests; Java 21+
npm run preview          # Production web app, including offline shell caching
```

## The split-trust boundary

```mermaid
flowchart LR
  subgraph Browser["Device · private trust zone"]
    D[Document + follow-up question] --> V[Deterministic detector + reversible token vault]
    V --> S[Sanitized document + tokens]
    S --> G[Zero-leak gate + residual scan]
    S --> N[Firebase AI Logic · ONLY_ON_DEVICE triage]
    R[Local re-hydration] --> UI[Risk audit · redlines · Q&A · exports]
    V -. local mapping only .-> R
    RC[Remote Config + local defaults] --> P[Adaptive router]
    P --> N
  end
  G --> P
  P -->|sanitized input only| H[Firebase AI Logic hybrid model]
  H -->|ON_DEVICE or IN_CLOUD response| R
  UI -->|fixed validated metadata only| F[Per-user Firestore history]
  A[Anonymous Auth + App Check] --> H
  A --> F
```

The same React workspace and engine run in both surfaces. The extension has no content script, page-scraping permission, broad host access, or remote executable code. A user explicitly selects text and invokes the context menu. Selected text passes through `chrome.storage.session` (RAM, not `storage.local`), is claimed and acknowledged by UUID through the background worker, and is deleted by a two-minute `chrome.alarms` deadline if unconsumed. Alarms wake suspended MV3 workers; Chrome may delay alarm delivery while the browser or computer is asleep, so claims also reject expired records. Window IDs isolate concurrent selections, and acknowledgements delete only their own handoff. Failed panel openings delete their pending handoff and mark the toolbar with an error. Selections over 100,000 characters are rejected visibly with their original length; no truncated contract is audited. The active document and mapping otherwise live in React memory.

### Pipeline behavior

1. `packages/core/src/piiVault.ts` detects emails, phones, exact-country-length/MOD-97 IBANs, country-aware EU VAT and Swiss tax identifiers, Luhn-validated 13–19-digit cards, currency amounts, labeled identities, case-sensitive known name components, labeled and recognizable unlabeled street/postal addresses, and custom terms. Credentials include Bearer headers/tokens, structurally decoded three-segment JWS/JWT and five-segment JWE candidates (including short payloads and whitespace-formatted JOSE headers), Stripe/vendor keys, full PEM private-key blocks, and SSH key lines. The supported IBAN lengths follow the [SWIFT registry](https://www.swift.com/sites/default/files/files/iban-registry-v101.pdf). Name/email fields are separated, clause prose is preserved, and repeated marker/custom values are expanded once. Overlaps are unioned and exact case variants round-trip locally.
2. `redactSegments()` preserves document/question boundaries while sharing one vault and token counter. Every user-derived sanitized segment passes `assertZeroPiiLeak()` before static instructions are added. Strict residual scanning checks each non-token literal chunk independently; token boundaries never join unrelated characters into invented PII. Remote Config cannot disable base sanitization. If `detectUnreviewedIdentities()` finds likely free-text names in either segment, a cloud-capable route stops before any model construction/request and shows the **Cloud Privacy Review Gate**. **Shield candidates & re-run** adds those terms to the vault immediately; **Approve payload for cloud** confirms review for that run only. Strict On-Device Only remains available. All three fictional samples pass without review friction.
3. Local triage runs only when Nano reports **available** and the user has not explicitly selected cloud. Strict local audits use one structured `ONLY_ON_DEVICE` request. An eligible `PREFER_ON_DEVICE` runtime failure retries once with `ONLY_IN_CLOUD`, using identical sanitized bytes and another budget reservation. Local-only ceilings never retry in cloud. Follow-up Q&A remains stateless single-turn inference.
4. JSON fields/severities are checked locally; quotes anchor exactly or after whitespace, smart-quote, and dash normalization, restoring the original document slice. Invalid individual findings are filtered without discarding valid findings/summary or mislabeling a successful SDK source. Malformed output becomes a labeled local fallback. Empty live findings that disagree with local High-risk rules produce a visible integrity warning with local clause cues. Rules evaluate sentence/contrast/semicolon clauses separately, preserving protective negations without hiding an adverse later clause. The samples retain 6/4/4 findings and scores of 90/63/54. These checks do not make model advice authoritative or eliminate prompt injection.
5. Grounded token re-hydration happens locally after inference. A finding’s title, explanation and counter-clause may restore only tokens present in that finding’s anchored quote. Summary tokens need support in an anchored finding (or a substantive source clause when no findings exist). Q&A tokens need support in the question or relevant document clauses; standalone contact metadata does not support a liability attribution. Unsupported accusatory Q&A claims and ungrounded token attributions produce visible integrity warnings and keep identities tokenized. Grounding is a review aid, not proof that every model claim is true. The inspector shows the exact `generateContent()` payload; the SDK adds its envelope. Only actual `inferenceSource: in_cloud` confirms a cloud response. Safe diagnostics retain stage, SDK code and HTTP status, with actionable category messages instead of raw error/document echoes. Runtime status uses change subscriptions rather than polling.
6. Firestore receives only a fixed title, score, source, count, fixed summary, and server timestamp. Audit controls/export finish before optional background sync, whose UI status times out after eight seconds. No filename, vault, document, question, or model prose is synced.

### Adaptive policy

| Knob                          | Default                 | Effect                                                                                       |
| ----------------------------- | ----------------------- | -------------------------------------------------------------------------------------------- |
| `hybrid_char_threshold`       | `2400`                  | Long audits use cloud-preferred reasoning.                                                   |
| `default_inference_mode`      | `prefer_on_device`      | Local-first default; supports all four SDK modes. Remote `only_on_device` is a hard ceiling. |
| `cloud_model_name`            | `gemini-3.5-flash-lite` | Configures the cloud model; change without rebuilding.                                       |
| `strict_pii_shield`           | `true`                  | Adds a second residual-entity scan; base redaction always applies.                           |
| `max_cloud_calls_per_session` | `8`                     | Counts every cloud-capable attempt, even local-first fallback modes and failed calls.        |

Offline, strict-local override, exhausted budget, or restricted sensitivity in Auto always select `ONLY_ON_DEVICE`. An explicit sanitized-cloud override can escalate restricted sensitivity unless a stronger local policy applies. The browser-tab session budget survives reload via `sessionStorage`; it is a client UX control, not a server billing quota. Configure provider quotas for financial limits.

## Connect real Firebase AI Logic

For an **already provisioned project**, open **Firebase config**, paste its web configuration JSON or Firebase Console `const firebaseConfig = { ... };` snippet, enter App Check configuration, and click **Save & connect Firebase**. This takes seconds and does not require rebuilding. First-time Firebase project provisioning takes longer.

Alternatively, copy `.env.example` to `.env` at the repository root and populate `VITE_FIREBASE_*`. Build-time environment values and browser-local settings are merged; only recognized string fields are accepted. Resetting local settings restores environment defaults. Saving reloads the app and clears the in-memory document/report. The public Firebase web API key is not a Gemini API secret; do not embed a server Gemini key.

1. In [Firebase Console](https://console.firebase.google.com/), create/register a **Web app** and copy its configuration.
2. Open **AI Logic**, select the **Gemini Developer API** backend, and complete API enablement. The app initializes `getAI(app, { backend: new GoogleAIBackend() })`.
3. Enable **Authentication → Anonymous**. Add your hosting domain to authorized domains as applicable. Sign-in failures fall back to a guest session; inference is still attempted and history remains unsynced.
4. Create **Cloud Firestore** and deploy the supplied rules before enabling history. Records live at `users/{uid}/audits/{id}`. Rules deny other users, unauthed writes, updates, extra fields, arbitrary titles/summaries, invalid numbers/sources, and forged timestamps.
5. Register the web app with **App Check** using **reCAPTCHA Enterprise** (`recaptchaEnterpriseSiteKey` / `VITE_FIREBASE_RECAPTCHA_ENTERPRISE_SITE_KEY`) or legacy **reCAPTCHA v3** (`recaptchaSiteKey` / `VITE_FIREBASE_RECAPTCHA_SITE_KEY`), and enable enforcement for the protected services. The drawer reports token verification status; “configured” is not the same as verified.
6. For local development, enter `debugToken: "true"` (or `VITE_FIREBASE_APPCHECK_DEBUG_TOKEN=true`). The app sets `self.FIREBASE_APPCHECK_DEBUG_TOKEN` **before** `initializeAppCheck`. Copy the SDK-generated console token and register it under **App Check → Manage debug tokens**, then retry. You can instead paste a previously registered token. The debug exchange uses a `CustomProvider` placeholder to avoid loading reCAPTCHA scripts. Never publish a debug-token build, commit a token, or add localhost to production reCAPTCHA allowlists.
7. Deploy/import `remoteconfig.template.json`. `fetchAndActivate` has a five-second timeout and a one-minute minimum fetch interval. Configured sessions start with an on-device-only ceiling until loading settles. Validated policy is cached at `vaultbridge.remotePolicy.v1`; fetch errors preserve cached policy, or stay local-only when there is no valid cache. Changing projects clears the cache. After a successful fetch, each key’s source is checked. A template with at least one remote key uses strictly validated remote values plus `DEFAULT_POLICY` for unset keys and caches only the validated policy. Invalid remote values fail closed. A fresh project with no remote keys activates `DEFAULT_POLICY` (`prefer_on_device`) without creating a remote cache and reports **Connected · no remote template (defaults active)**. The UI also distinguishes **Cached remote policy**, **Fetched & activated**, and **Local defaults**. The drawer displays all active values and allows refresh; normal SDK fetch throttling still applies.
8. Run a live audit and inspect **actual** `response.inferenceSource`, latency, requested mode, and sanitized payload. If inference fails, the UI explicitly shows `LOCAL_RULE_FALLBACK`; it does not claim a successful Firebase response.

[Official Firebase hybrid getting started](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started), [hybrid configuration](https://firebase.google.com/docs/ai-logic/hybrid/web/configuration-options), and [structured output](https://firebase.google.com/docs/ai-logic/hybrid/web/generate-structured-output) describe the platform setup and supported features. Hybrid browser inference is experimental; consult current platform documentation before release.

## Gemini Nano and a real offline demo

Use a supported **desktop Chrome 139+** installation and compatible hardware. Check the [Chrome built-in AI requirements](https://developer.chrome.com/docs/ai/get-started) for current availability and hardware constraints.

1. Enable `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` and restart Chrome, as described in Firebase's current hybrid guide. Some Chrome versions expose different built-in AI flags; follow their current instructions rather than assuming a flag exists.
2. Check `await LanguageModel.availability()` in DevTools. This app probes availability without starting a download and displays `available`, `downloadable`, `downloading`, `unavailable`, or `unsupported`.
3. Connect Firebase, then click **Prepare / Download Nano** in **Device & Connection** when availability is `downloadable`. This directly invokes the installed SDK's `GenerativeModel.initializeDeviceModel(onProgress)` from the user gesture and shows download progress. Preparation has no short inference timer; a first download can take several minutes. Keep the tab active and wait for `available` before testing offline.
4. Open the built production app once online so its service worker caches the app shell and local PDF worker. Development Vite pages do not register the offline service worker.
5. Choose **Strict On-Device Only**, disconnect Wi-Fi, and run a sample or a follow-up question. Confirm the offline badge and actual `ON_DEVICE` result. If Nano is unavailable, the clearly labeled deterministic path still works; do not present it as a Nano demo.
6. Reload the production root page offline to verify shell caching. Firebase responses and uploaded documents are never cached by the service worker. PDF import requires a text layer; scanned images need local OCR outside this app.

## Build and load the Chrome MV3 extension

```sh
npm run build:extension
```

Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select `apps/extension/dist`. Select visible text on a webpage, right-click, and choose **Analyze in VaultBridge Side Panel**. The selection appears in the local editor; click **Run private audit**. The toolbar button opens the side panel without capturing a page.

The manifest includes forest-green `V—` icons at 16, 48, and 128 pixels. The shared config drawer disables reCAPTCHA inside the extension and guides users to a registered App Check debug token; its localStorage belongs to the extension origin and is separate from the hosted web app. For live development, enter a registered App Check debug token. **MV3 cannot load reCAPTCHA's remote scripts.** A publicly distributed live extension needs a trusted attestation backend and a `CustomProvider` implementation; that backend is not included. The development extension and its preview pipeline are buildable now. Protected pages, cross-origin document editors, canvas-only editors, browser-internal pages, and applications that do not expose a native text selection may prevent capture. The extension does not bypass those restrictions or claim universal Google Docs support.

## Export and hosting

Markdown and HTML reports download entirely locally. Open the HTML file and print to PDF for a clean report. HTML output escapes document/model content and contains no remote assets or scripts. Exports intentionally contain restored identities and should be handled as confidential.

```sh
npm run build
npx firebase-tools login
npx firebase-tools use --add
npx firebase-tools deploy --only hosting,firestore:rules,remoteconfig
```

`firebase.json` points Hosting at `apps/web/dist`, configures SPA routing and security headers, and avoids caching `sw.js` indefinitely. No deployment or external project changes are performed automatically by this repository.

## Privacy limits and production scope

“Zero leak” means **zero known vault values in user-derived sanitized segments**, not proof of universal PII detection or zero bytes on every network connection. Deterministic detectors can miss unlabeled names, addresses, medical context, unusual identifiers, obfuscated secrets, or indirect identifying details. Likely unreviewed free-text name pairs trigger an enforced cloud review gate; the detector is finite and can still miss other identifying context. Review the sanitized preview, add custom terms, and use strict on-device mode for documents that cannot tolerate residual disclosure. A model is not used as the security boundary.

App Check, Auth, Remote Config, and Firestore send service metadata such as project/app identifiers, attestation tokens, user IDs, and fixed audit metadata. Strict document routing does not disable those Firebase service connections. No analytics SDK, error-reporting upload, or raw-document logging is configured. Browser extensions, a compromised origin, OS memory inspection, and the user's explicit exports are outside the local-vault boundary. The app shell cache contains source bundles, including fictional samples and any build-time web config; never put private documents or debug tokens in source/env for public builds.

Risk scores are severity-weighted indicators (High 18, Medium 9, Low 3, capped at 100), not probabilities or legal determinations. Rule-based reports cover a finite list of patterns. AI proposals require human review. The implementation includes strict typing, runtime response validation, tested privacy boundaries, per-user rules, and buildable deployment assets; real project credentials, a verified Nano-capable Chrome installation, and production extension attestation are required for a fully live release.

## Submission demonstration checklist

- [ ] Record all three fictional samples; show renewal, unlimited-liability, IP, transfer, and non-compete findings.
- [ ] Open the local vault and sanitized payload; point out names, email, bank accounts, tax IDs, salary, and API keys replaced by tokens.
- [ ] Add a custom secret term and show it disappear from the prepared cloud payload.
- [ ] Configure a real Firebase project and show a real `ON_DEVICE` result and an `IN_CLOUD` result. A fallback is not a successful AI demo.
- [ ] Disconnect Wi-Fi after caching the shell/downloading Nano. Show the live offline badge and a real strict-local audit.
- [ ] Change a Remote Config knob, activate it, and show a changed route on a subsequent request.
- [ ] Show App Check verification, anonymous Auth, and a Firestore record containing only the six allowed metadata fields.
- [ ] Load the MV3 build, select text on a compatible page, and run the shared shield and engine in the side panel.
- [ ] Download a local report and run tests, typecheck, both builds, and security-rule tests.
- [ ] Verify the organizer's official entry rules, deadlines, eligibility, licensing, demo-video requirements, and current prize categories before submission. This checklist follows the supplied brief; it does not certify acceptance or prizes.

## Source map

```text
apps/
  web/
    src/
      App.tsx                  Shared document workspace and config drawer
      styles.css               Responsive light/dark security console
      lib/
        firebase.ts            App, AI, App Check, Auth, RC, sanitized Firestore
        hybridEngine.ts        Live SDK calls, shield, triage, routing, hydration
        fileReader.ts          Local text and PDF extraction
        configSnippet.ts       Safe Firebase Console snippet parser
        diagnostics.ts         Bounded diagnostics without raw error echoes
      main.tsx
    public/favicon.svg
    index.html
    vite.config.ts
  extension/
    src/background.ts          Selection context menu and transient handoff
    src/sidepanel.tsx          Shared React workspace
    src/handoff.ts             Typed UUID handoff and TTL
    public/icon16/48/128.png    Extension brand icons
    public/manifest.json
    sidepanel.html
    vite.config.ts
packages/core/src/
  piiVault.ts                   Shared reversible detector and zero-leak assertion
  routingPolicy.ts              Shared adaptive policy
  sampleDocs.ts                 Three rich fictional contracts
  audit.ts                      Local rules and runtime JSON validation
  reportExporter.ts             Local Markdown and escaped HTML exports
tests/                          Vitest, React, SDK-boundary and emulator tests
scripts/generate-sw.mjs          Versioned offline shell, no document caching
firebase.json
firestore.rules
remoteconfig.template.json
.env.example
LICENSE
NOTICE
```

Exact installed SDK declarations, test counts, and completed checks are recorded in [VERIFICATION.md](VERIFICATION.md).

**Apache-2.0 · StudioForge · studioforgehq@proton.me**
