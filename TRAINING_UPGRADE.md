# GDRT — Adaptive Training & Performance Upgrade

Status: implementation backlog; this document does not imply the features are shipped.
Scope: website (not the native GDRT interface). GDRT Connect is an upstream data provider.

## Shared foundation (P0)

- Introduce a versioned per-profile, per-level attempt store, separate from the existing successful-run and XP ledger. Include verified attempt UID, original level ID, start/end progress with original precision, explicit outcome, timestamps, practice/startpos flags, integrity state, and optional measured active duration and mode segments.
- Deduplicate by UID across reload, reconnect and replay; preserve existing owner/profile isolation and backup/import behavior. Retain short deaths and zero-progress attempts for statistics without awarding training credit. Unknown/assisted attempts must not contribute to verified performance, completion or XP. Existing manual runs remain positive coverage evidence, not proof of death or attempts. Avoid treating catalog aliases or startpos-copy IDs as canonical original IDs without a verified mapping.
- Track sample size, source, confidence, coverage gaps and bounded retention. Show data unavailable rather than infer exact activity, durations or failure counts from selected successful runs. Keep the existing auto-booking setting, consent and profile locking behavior.
- Level-structure schema: ordered progress/time segments, gamemode, dual states, speed, gravity, size, transitions, optional musical drop markers and provenance. Accept actual level-object/telemetry data only; never infer a precise mode or musical drop from a skill tag. Distinguish manual markers from verified structure and statistical boundaries.

## Feature requirements

1. **Adaptive level analysis** (P1): use real structural events and statistically supported hotspots to choose learning boundaries, with manual-marker and percent fallback clearly identified. Split long/hard sections, merge overly short sections, train transitions and pre-drop segments. Respect actual duration when known, prefer roughly 10–25% learning runs with reasonable exceptions; keep existing learning caps until migration is deliberately tested. Preserve manual goals, paid XP, completed tasks and phase state.
2. **Death heatmap** (P1): distinguish reached bins and actual deaths, compute conditional deaths/reaches, include short verified attempts, account for startpos and practice separately, and do not count unknown gaps as observed. Use half-open bins with a defined 100% convention, sample-size indicators, grey unknown bins and conservative hotspot ranking.
3. **Dynamic training goals** (P1): adjust only open automatically generated targets based on recent independent successes, failures and transition coverage; require enough evidence and hysteresis to avoid oscillation. Keep minimum evidence and stable reward IDs; changing repetition counts must not create new XP claims. Suggest extra goals for hotspots, never remove earned progress or overwrite custom goals.
4. **Automatic session reports** (P1): group verified attempts by level, profile and inactivity boundaries. Show observed attempts, best normal run, longest startpos run, new records, goal completions and measured active time where available. Separate mode types; show incomplete capture and distinguish observed time from estimated duration.
5. **Completion readiness** (P1): combine section mastery, consistency, continuous coverage, transition and ending reliability; use confidence and a weak-section cap. Show component evidence, missing data and next action. The index is not a calibrated probability of completion.
6. **Smart Training Coach** (P2): rank eligible next actions using hotspot strength, exposure, missing coverage, current phase, goal progress and recent changes. Explain each recommendation and avoid unnecessarily repeating mastered goals. Prefer one actionable goal; permit dismissal and manual selection.
7. **Automatic gamemode recognition** (P1): consume verified mode events/level objects; support Cube, Ship, Ball, UFO, Wave, Robot, Spider, Swing, Mini and Dual combinations. Handle simultaneous modes, speed/gravity changes and unavailable data. Never invent segments from catalog-wide skill tags.
8. **Personal skill analysis** (P2): aggregate measured mode/skill outcomes across multiple levels with difficulty, exposure, practice context and sample-size normalization; separate personal performance from GDDP XP. Sparse data remains unknown; never penalize an unobserved skill. Explain source and confidence.
9. **Automatic level completions** (P1): accept only explicitly complete, eligible, clear-integrity, canonical-level-ID, normal-mode, non-startpos runs from actual zero to completion. A death at displayed 100%, practice completion, rounded percentages, startpos copy or unknown integrity do not qualify. Call existing idempotent profile completion/XP workflow transactionally. Support valid untracked level completions when identity is confirmed; preserve opt-out and manual corrections.
10. **Performance Center** (P2): consolidated UI with level/period/mode filters, observed attempts, heatmaps, session trends, personal skill data, readiness, goal progress and records. Reuse shared metrics rather than recomputing inconsistent variants; show gaps and sources. Match current website style and mobile layouts.
11. **Automatic Hardest detection** (P1): compare confirmed completions only on comparable existing difficulty/ranking data; never silently replace a manually locked Hardest or downgrade it due to missing data. Handle ties and noncomparable ratings with explicit confirmation; record why a change occurred.
12. **Dynamic Road** (P2): adapt future intermediate levels to verified completions, current Hardest, skill gaps and chosen difficulty preferences. Preserve completed milestones, exclusions, pinned levels and explicit final target. Suggest recalculation rather than unexpectedly rewriting the entire road.
13. **Session comparison** (P1): reuse the session-report store. Compare previous session and recent rolling baseline on the same level/mode; normalize for differing exposure/time and flag insufficient samples. Show percentage-point changes rather than misleading relative percentages where appropriate.
14. **Personal records** (P1): store best verified normal-mode progress, longest contiguous run, best ending run, and first confirmed completion per canonical level. Keep practice/startpos/manual evidence distinct. Persist all-time records independently from raw attempt retention; dedupe replays.

## Order and acceptance

- P0: telemetry and persistence contracts, fixtures, deduplication and migration.
- P1: structure + heatmap, then adaptive goals and readiness; sessions and records; safe automatic completion and Hardest.
- P2: coach, personal skills, Performance Center and dynamic Road.
- Tests: startpos inside a bin, zero-length death, death on boundary/at rounded 100%, practice 100%, invalid/assisted/unknown/duplicate runs, canonical-ID mismatch, missing timing/mode data, sparse and biased samples, replay/reconnect, profile switches, interrupted persistence, backup/import, retention, existing rewards and completed/manual goals, mobile UI and real Connect runtime.
- Completion criterion: code integrated into website, automated tests passing and runtime limitations documented. A design, mockup or standalone helper alone is not a shipped feature.

## Current known blockers

The website stores bounded verified Connect attempts separately from successful training runs. Connect v0.1.8 added position-resolved mode samples. Connect v0.1.9 adds measured active time for eligible attempts. Older records lack these fields and full attempt coverage. Exact portal locations and musical drop events still need suitable source data.

## Performance Center follow-up

The Performance Center now reuses the filtered death heatmap for normal and Startpos modes and compares mean observed progress/run length against up to five previous sessions. The comparison pools attempts and requires at least five current and ten earlier comparable attempts from at least two sessions. Practice is excluded; Startpos positions may differ. All-time records are unaffected. Sessions intersecting the date filter are shown in full, while the heatmap and attempt count are scoped to the selected date range.
