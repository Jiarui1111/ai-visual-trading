# Interface Languages Implementation Plan

> Execute inline with TDD and one independent final review.

**Goal:** Localize the existing product surfaces and ship a usable desktop/mobile language selector.
**Spec:** `docs/superpowers/specs/2026-11-02-interface-languages-design.md`
**Architecture:** Typed locale metadata, static English/source catalog and per-language dictionaries. Pure translation/formatting helpers are consumed explicitly in render functions; a browser adapter controls preference and language dialog. No runtime translation API.
**Constraints:** 20 languages; preserve all IDs/data/state; RTL Arabic; English fallback; keep AI/history original; no real-user database or service changes.

## Review Focus

- Translation text or interpolation must not become executable HTML.
- Fast language switching and late API responses must not reset drafts, authentication or tasks.
- Missing/unsupported preferences and storage exceptions must recover safely.
- Locale formatting must never enter the integer financial protocol.
- Long translations and RTL must preserve usable controls on 320px screens.

## Tasks

- [x] RED/GREEN pure locale detection, dictionary shape, interpolation/escaping and formatting tests; implement `client/i18n/` core.
- [x] Extract static interface copy into catalog and explicit render calls; populate20 locale dictionaries; retain original source display only for runtime content.
- [x] RED/GREEN language dialog/preference tests; add browser language initialization, selector, persistence, focus and RTL styles.
- [x] Integrate live updates with account/workspace renders, preserve form/selection and update dates/numbers.
- [x] Full check plus isolated browser language/RTL/mobile/draft tests and existing regression.
- [x] Independent security/code review; fix material findings with regressions; English commits and authorized push.
