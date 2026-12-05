# Daily carbohydrate guidance — original proposal

**Approval update:** The owner subsequently approved all four reference bands with an **explicit user-selected training-demand category**. That separate website-local calculator is now implemented. The automatic activity/duration/RPE mapping below remains an archived, unapproved proposal and is not used. The accompanying JSON is an archived review fixture, not a runtime dependency. See [the current implementation report](post-workout-daily-carbohydrate-verification.md).

The text below records the original proposal before that approval.

Status: **NOT ACTIVATED**. The JSON beside this document is a review fixture, not a runtime dependency. No daily carbohydrate or calorie targets are displayed in the calculator. Existing low/routine guidance and conditional rapid-recovery numbers remain unchanged.

## Evidence and proposed reference ranges

These daily ranges concern carbohydrate availability for training, not universal requirements or isolated post-workout portions. The joint Academy / Dietitians of Canada / ACSM position statement relates them to the overall training programme:

| Daily training context | Proposed reference (g/kg/day) | Calculated illustration at 82 kg |
| --- | --- | --- |
| Light: low-intensity or skill work | 3–5 | 246–410 g/day |
| Moderate: around one hour of exercise | 5–7 | 410–574 g/day |
| High: endurance, around 1–3 hours at moderate/high intensity | 6–10 | 492–820 g/day |
| Very high: exceptionally large load, more than about 4–5 hours at moderate/high intensity | 8–12 | 656–984 g/day |

Source for all four bands: Thomas, Erdman & Burke (2016), *Nutrition and Athletic Performance*, table “Daily needs for fuel and recovery”, p. 508. [Academy-hosted position paper](https://www.andeal.org/files/files/Collaborations/Position_Athletic-Performance_2016March.pdf); [DOI](https://doi.org/10.1016/j.jand.2015.12.006).

Matching intake and its timing to the training programme matters more than treating a daily range as a fixed prescription. The practical goal is adequate carbohydrate availability for the intended work. [Burke et al. (2011), Carbohydrates for training and competition](https://doi.org/10.1080/02640414.2011.585473).

## Proposed operational model — not a validated physiological classifier

**Recommendation for approval:** offer a conditional daily-context reference rather than label it a personalised daily requirement. The present nine inputs describe one session; they cannot establish total daily workload. No extra questionnaire is proposed. If the owner requires a reliable personal daily target, these inputs are insufficient and the model should remain inactive.

Candidate rules for a future implementation (all need owner approval):

1. Apply the existing validation first. Preserve all existing recovery classifications. A daily-context suggestion is a separate output and must never replace or add grams to the current hourly strategy.
2. Low-intensity/recovery activity, up to 45 minutes, RPE 1–3: optionally offer the **light** reference, explicitly conditional on this representing a light training day. Do not make it a minimum intake.
3. Endurance/HIIT/mixed activity, 45–90 minutes, RPE 4–8: optionally offer the **moderate** reference if the session is representative of the day's load. Strength training alone should retain qualitative advice: elapsed time includes rests and does not establish carbohydrate needs.
4. Endurance, over 90 through 180 minutes, RPE 5–9: optionally offer the **high-endurance** reference, with the same whole-day caveat. The 90-minute boundary only chooses between overlapping educational examples; it is not a biological breakpoint.
5. Do **not** auto-select the very-high band. A long session entry or high RPE alone cannot verify exceptional daily training volume. Make this band available only in the review specification until the owner approves how that context could be established.
6. Anything ambiguous—including brief maximal efforts, mixed sessions over 90 minutes, unusually long easy sessions, RPE 9–10 outside the endurance rule, or a resistance session—gets **no numerical daily suggestion**. Explain the missing context. Do not assume the lowest band is appropriate.

The cut-offs above are proposed interface/coaching heuristics, not claims from the cited table or measurements of glycogen depletion. They deliberately leave gaps and overlap in the scientific context bands; there is no interpolation, depletion percentage, RPE multiplier, age/height factor, or automatic reduction for fat loss. Duration and perceived effort inform the likely training context together with activity. They do not measure substrate use.

Illustrative rule evaluations at 82 kg: recovery 30 minutes/RPE 2 → conditional light reference; mixed conditioning 60 minutes/RPE 7 → conditional moderate reference; endurance 150 minutes/RPE 6 → conditional high reference; strength 60 minutes/RPE 7 or HIIT 20 minutes/RPE 10 → qualitative only. These are proposals, not current learner outputs.

## Daily versus immediate recovery

A daily number includes carbohydrate from all meals, snacks and training fuel that day. It is neither a single meal nor an amount to add on top of food already eaten. It must not be summed with an hourly recovery strategy. A short turnaround after meaningful glycogen depletion is a different decision: the active calculator already uses approximately 1.0–1.2 g/kg/hour conditionally during early recovery. Its thresholds and rounding are unchanged. At 82 kg its current display is 82–98 g/hour, **not** a daily target. [ISSN nutrient timing position stand (2017)](https://doi.org/10.1186/s12970-017-0189-4).

Prior intake, training history, actual session work, total energy availability, gastrointestinal tolerance, other sessions, health, and individual response are not captured fully here. These limitations prevent a clinical prescription or a guarantee of glycogen restoration. The model should display its conditional context and source adjacent to any future numbers.

## Activation decision and tests required

Owner approval is required for the four bands, the heuristic mapping, conditional learner wording and whole-day limitation. There is no activation flag, API or hidden numeric output in the live component. A future change must add separate pure logic and tests, leaving the approved current calculator algorithm intact. Tests should cover all boundary values, ambiguity defaults, no goal/age/height multipliers, the 82 kg examples, invalid inputs, no mixing daily/hourly units, and no persistence or analytics transmission.

## Amino-acid education implemented now

The requested approximately 2–3 g leucine reference is educational and is never calculated from the visitor's inputs. It is qualified by protein quality, digestion, age and context; no universal threshold or additional supplement requirement is asserted. [Wilkinson et al. (2023)](https://pmc.ncbi.nlm.nih.gov/articles/PMC10400406/) found age-related differences and did not establish a single leucine threshold. The module distinguishes all nine EAAs from the three BCAAs and the signalling role of leucine from a complete substrate supply. [ISSN protein position stand (2017)](https://pmc.ncbi.nlm.nih.gov/articles/PMC5477153/); [Wolfe (2017)](https://pmc.ncbi.nlm.nih.gov/articles/PMC5568273/). No new personalised amino-acid recommendation is active.
