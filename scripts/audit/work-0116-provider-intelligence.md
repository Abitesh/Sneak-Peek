# WORK-0116 / TASK-0016 / ERR-193 — Provider selection and recovery

## Production changes

Canonical routes default to the exact active binding. The new Answer defaults switch persists explicit consent to use verified alternatives on the canonical surfaces that support fallback. Those alternatives keep their exact tested bindings and are considered before visible output. Vision What-to-Answer now returns an actionable selection error before dispatch if the active model cannot handle screenshots. The vision route uses the selected model ID. Meeting speech initialization reports an unavailable configured provider instead of automatically choosing Google when the selected credential is missing.

The existing GenerationController distinguishes quota, rate limits, credential or permission errors, unsupported requests, unavailable models and privacy restrictions. It publishes safe reason codes and a reported retry time through the existing provider status registry. A transient 429 with Retry-After up to 1,500 ms allows one cancellable retry of the same binding before commit. Longer cooldowns are reported. Missing retry headers, exhausted quota and committed streams do not trigger that retry. Empty and whitespace-only streams count as failed attempts. A same-model retry does not set fallback-used metadata.

## Evidence

Both new retry tests failed on the prior compiled controller. The final focused run passed 118/118 across transport, routing, health, classifier, model selection and screen wiring. A source assertion expecting the former global vision-model switch was updated to verify the explicit-selection error and absence of the switch. Renderer and Electron typechecks and builds passed.

The compiled macOS desktop ran in an isolated profile. The real AI Providers view showed fallback off by default, allowed enabling it, and persisted the return to off through the production preload and settings store. No provider generation was needed for this check.

## Remaining acceptance

Existing discovery and capability tables still supply some estimates. Provider-specific capability evidence, credential-scoped observation across account changes, persistent long Retry-After enforcement, actual tokens and cold/warm per-model benchmarks remain open. Screen Understanding has its own existing authorized preprocessing policy. No installed package, live provider network access or authorized paid text or vision acceptance was exercised.

Final macOS suites passed with zero failures. Intelligence passed 2,353 with 9 TODO, Electron passed 9,079 with 88 skips, and Projects & Practice passed 119. The first broad Electron run had one obsolete switch assertion and the rerun passed after its correction.
