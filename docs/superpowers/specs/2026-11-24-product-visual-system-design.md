# AI Visual Trading Product Visual System Redesign

## Status

Design approved in conversation on 2026-11-24. Awaiting review of this written specification before implementation planning.

## Goal

Create a consistent, professional trading product interface across desktop and mobile. Improve visual hierarchy, legibility, and trust while retaining the recognizable AI trading office and the current product workflows.

This is a visual redesign. It does not change trading strategies, balances, authentication behavior, deposit/withdrawal rules, APIs, or settlement logic.

## Current product surfaces

The client currently serves these user-facing surfaces:

- Public landing page at `/` and guest authentication flows in the account drawer.
- Strategy workspace at `/workspace`, including strategy setup, available balance, start/stop state, performance, and task history.
- Trading office at `/office`, including agent activity, candidate/decision details, portfolio positions, and recent executions.
- History at `/history`.
- Account drawer, including profile, balances, deposit, withdrawal, and account controls.
- Withdrawal administration at `/withdrawal-admin`.

Shared styling currently lives across `src/client/styles.css`, `src/client/workspace/styles.css`, `src/client/account/styles.css`, `src/client/i18n/styles.css`, and `src/client/withdrawalAdmin/styles.css`. The public app imports Google Fonts; the office scene uses substantial grid, glow, and scanline decoration. These are visual implementation details to consolidate or replace in the implementation plan.

## Design direction

Use a professional trading terminal visual language:

- Deep graphite canvas with restrained, layered surfaces and subtle borders.
- Remove decorative neon, strong glow, excessive scanlines, and high-contrast grid backgrounds from information-heavy areas.
- Keep the brand violet for identity, primary actions, and selected states. Use green and red consistently for positive and negative financial movement; reserve amber for risk, warnings, and pending states.
- Give balances, prices, percentages, and quantities clear hierarchy and tabular numerals.
- Use one shared spacing, radius, border, focus, button, form, status, and card system across all product surfaces.
- Preserve the office as a distinctive product feature, but make it secondary to actionable market and portfolio information. Agent animation must reflect real agent/task status and remain calm when idle.

## Typography

- Replace the page-wide dependency on remotely fetched Google Fonts with a reliable system-first font stack so the interface remains legible when third-party font requests fail.
- Use a clean sans-serif stack with platform Chinese fallbacks (for example, `Inter`, `-apple-system`, `BlinkMacSystemFont`, `PingFang SC`, `Microsoft YaHei`, and generic sans-serif); use a restrained monospace stack only for prices, identifiers, timestamps, and technical evidence.
- Establish a small, consistent type scale for page title, section title, body, metadata, and numeric emphasis. Avoid tiny all-caps text for essential labels.
- Preserve localization and support long translated labels, Chinese simplified/traditional, Arabic right-to-left layout, and browser text scaling.

## Page design

### Public landing and authentication

- Establish a clear product identity, concise explanation, and one primary registration/login action.
- Use a compact preview of the trading workspace as supporting product imagery, not as a dense full-screen dashboard.
- Keep Google and email authentication visually distinct and understandable; preserve existing account behavior.
- Make the guest view responsive and readable without requiring external fonts or images.

### Strategy workspace

- Organize content in this order: account funding source and available balance, strategy amount and controls, running status, performance summary, and strategy history.
- Make start eligibility and reasons easy to read without relying on color alone.
- Use consistent balance and amount formatting, visible focus states, and touch-sized controls.

### Trading office

- Treat the portfolio as the main operational panel: asset, position value, P&L, P&L percent, entry/market price, and a clearly placed user intervention control.
- Show recent executions as a compact chronological list with side, amount, fees, and net result; provide a usable mobile layout rather than forcing a wide table.
- Keep the agent office as a coherent secondary visualization. Use a quieter background, fewer decorative layers, readable role labels, and state-driven activity. Avoid showing invented activity as live work.
- Keep candidate details, evidence, and decision explanations available through compact expandable sections.

### History

- Present runs and trades with consistent status, amount, outcome, and timestamp patterns; support narrow screens and long asset identifiers.

### Account and funding drawer

- Reuse the common design system for profile, asset balances, deposits, withdrawals, records, and account actions.
- Make chain and token selection clear, distinguish available and frozen balances, and visually separate primary actions from supporting data.
- On mobile, use a full-height drawer or page-like sheet with safe-area padding, a persistent close/back affordance, and no horizontal overflow.

### Withdrawal administration

- Apply the same typography, spacing, status colors, form controls, and responsive behavior while retaining its operational queue and review details.

## Images, icons, and charts

- Continue to show token logos from the existing market data source when available. Provide a deterministic local monogram fallback with consistent dimensions, contrast, and accessible alternative text when a logo is absent or fails to load.
- Use one consistent icon treatment and avoid emoji or unrelated glyphs as primary controls or status indicators.
- Build office panels, role illustrations, and charts from existing HTML/CSS/SVG patterns where possible so they remain responsive and state-driven. Do not add large decorative raster backgrounds that obscure data.
- Ensure charts include a textual summary or labels and do not communicate gain/loss through color alone.

## Responsive behavior

- Desktop: use a clear content grid with intentional maximum widths and aligned panel edges. Avoid requiring horizontal scrolling for the main workflow.
- Tablet: progressively collapse secondary panels and keep key account/strategy controls visible.
- Mobile: use a single-column flow, compact but readable metrics, wrapped or stacked trade rows, full-width primary controls, safe-area-aware account flows, and a bottom navigation that does not cover content.
- All interactive targets should be comfortably touchable and keyboard navigable with visible focus.

## Accessibility and localization

- Maintain WCAG-oriented contrast for text and controls, semantic headings and labels, keyboard interaction, and reduced-motion support.
- Respect `prefers-reduced-motion`; office animations should not be required to understand system state.
- Preserve all supported locale dictionaries and the existing locale preference behavior. Check long labels, number/date formatting, simplified/traditional Chinese, and RTL rendering.

## Boundaries and non-goals

- No changes to authentication, trading, funding, withdrawals, backend contracts, database schemas, strategy parameters, or agent decision behavior.
- No new analytics, dashboard metrics, or claims about strategy profitability.
- No new image-generation or icon dependency is required. Existing token images and native SVG/CSS are preferred.
- Do not remove the AI office concept; reduce visual noise and improve its relationship to portfolio and execution data.

## Acceptance criteria

1. Landing, workspace, office, history, account/funding, and withdrawal-admin share a coherent typography, color, spacing, control, and status system.
2. Key financial values and user actions are visibly prioritized, and gain/loss/pending/error states are distinguishable without color alone.
3. The office illustration is calmer and subordinate to live operational data while still reflecting actual system state.
4. Token image failures render a polished local fallback without broken-image artifacts.
5. The core user journey has no horizontal overflow at common mobile widths; tablet and desktop retain clear hierarchy.
6. The interface remains usable if Google Fonts or remote token logos fail to load.
7. Existing locale support, including RTL, is retained without clipped labels or broken layouts.
8. Visual changes do not alter product behavior or financial calculations.
