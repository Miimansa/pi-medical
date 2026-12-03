# Claims error attribution viewer

## Objective

Make the five portfolio questions answerable in the viewer: which APIDs, checks,
pipeline parts, breakpoints, and issue classes have the most findings. Preserve
individual finding investigation and the distinction between allegations,
recorded candidate causes, demonstrated causes, and independently reviewed outcomes.

## Observed baseline (2026-12-01)

Browser walkthrough of the `test` workspace: 99 APIDs, 252 findings; 111 probable
and 141 unresolved. Four APIDs tie at eight findings. B1_013 leads checks at 44.
B22 has 72 recorded cause associations, of which 13 are labeled demonstrated.
These are observations of saved records, not independently verified defects or
population error rates. Counts can change when records refresh.

The initial viewer opens one finding, offers no portfolio ranking, searches raw
check IDs instead of their displayed labels, and retains stale detail when a
filter has no results. Pipeline maps mix origins and propagated effects unless
the user inspects each node. Cause certainty and investigation status use
inconsistent wording. The extraction card may show generic metadata instead of
the field implicated in a finding. Historical tracing is called replay even
though corrected execution is unavailable.

## Implementation plan

### 1. Portfolio prioritization and reliable filtering (complete)

- Add an overview above the existing document investigation using the existing
  visual tokens and DOM controller pattern.
- Rank APIDs, checks, pipeline parts, breakpoints, and existing recorded cause
  classes. Show finding counts, distinct APIDs, and demonstrated versus candidate
  cause associations. Offer drill-down from each group to its findings.
- Define pipeline parts explicitly: preprocessing B00-B06, classification
  B07-B11, extraction B12-B16, check execution B17-B25, evaluator E01-E04.
- Count each finding once per group. Use causes, never propagation edges, to
  assign stages/breakpoints. A group is demonstrated for a finding if any cause
  in that group is demonstrated. Keep unassigned findings visible. Groups may
  overlap; do not add their counts as if they were disjoint.
- Use recorded origin classes for issue grouping. Keep the most frequent check
  (symptom) separate from the most frequent cause class. Do not infer a root
  cause from prose, a check name, or a candidate association.
- Show cohort totals and attribution coverage without implying that file presence
  means inspected evidence or that the imported cohort contains every claim.
- Normalize visible/raw check IDs, spaces, underscores, and case in search.
  Include cause breakpoint IDs/titles and pipeline part names.
- Add APID/count queue sorting, explicit active-group filters, clear filters,
  and filter-aware empty detail. Preserve document/stage deep links.
- Add focused aggregation/filter regression tests and browser checks for all five
  questions, empty results, and desktop/mobile layout. Run `npm run check`.

Delivered: a default portfolio overview with all five ranking dimensions,
per-group drill-down, cohort filters, count/APID sorting, explicit missing-cause
groups, and filter-aware detail disposal. Exact check/breakpoint searches use
identifiers, so mentions of another check in cause prose do not inflate results.
Free-text searches include recorded cause descriptions and stage/boundary names.

Verification: 27 focused tests pass (`miimansa-portfolio.test.ts` and
`miimansa-claims.test.ts`); full `npm run check` passes. Chrome validation against
the saved workspace confirms all five rankings, B22's 72-finding drill-down,
44 results for both B1 013 and b1_013, 15 results for B15, 26 findings with
demonstrated causes, empty-filter detail clearing, and no page overflow at
390px. Document/stage deep links survive reload and record refresh.

The overview shows 252 imported findings across 99 APIDs, against 163 APIDs in
the configured file inventory. Cause evidence: 26 findings with demonstrated
causes, 85 with candidate causes only, and 141 with no recorded cause. Inventory
presence does not establish review completeness for the other APIDs.

### 2. Attribution clarity

Started: the detailed map now uses the same investigation-state labels as the
queue, renders undemonstrated earliest-origin roles as candidates, and labels a
recorded earliest boundary separately from demonstrated cause evidence. The
remaining work below concerns the workbench header and evidence summary.

- Separate investigation status, cause class, demonstrated origin, and independent
  outcome using consistent labels in the overview and finding header.
- Render undemonstrated `earliest_demonstrated` roles as candidate origins without
  changing the underlying record. Clearly distinguish a recorded earliest
  boundary from a verified origin.
- Surface the full candidate-cause summary and evidence gaps before the dossier.
- Use historical tracing terminology and explicitly state corrected replay
  availability. Preserve existing evidence access.

### 3. Evidence-focused traceback

- Select the implicated field/value rather than the first metadata field.
- Link the finding to its exact extraction instance, source page, and comparison
  value where the saved record establishes those links; otherwise show the gap.
- Retain explicit inferred-versus-mentioned document and historical-input limits.
- Coordinate with existing workbench edits rather than replace them.

### 4. Operational follow-through

- Establish an explicit reviewed issue taxonomy before adding more specific
  cross-check root-cause clusters. Do not manufacture classifications from prose.
- Add evidence/review coverage denominators supported by saved data; distinguish
  imported findings from all evaluated checks and all claims.
- Design corrected-boundary replay only when its records and execution contract
  are available. Keep unsupported operations visibly unavailable.

## Verification and working constraints

- No commits unless requested. No dependency or lockfile changes planned.
- Preserve pre-existing changes in README.md, journey.ts, replay.ts, workbench
  source/styles/bundle, journey tests, and the untracked attribution skill.
- First-slice changes belong in the viewer controller, markup/styles, a pure
  portfolio projection, static-asset build/routing, and focused tests.
- Completion requires descending rankings with ties retained; exact drill-down
  counts; distinct-APID counting; duplicate/multi-cause deduplication; demonstrated
  and candidate separation; missing-cause groups; normalized search; no stale
  selected detail after filtering; and browser navigation to existing evidence.
- Existing long-running viewer processes must reload the extension before opening
  a new `/claims-view` session so their static-route map includes portfolio.js.
  Browser validation used a separate preview process without stopping port 39125.
