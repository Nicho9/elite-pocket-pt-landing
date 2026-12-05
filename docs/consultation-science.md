# Consultation calculation specification — Phase 3A

Commercial scope correction: nutrition/TDEE functions and their fixtures below are retained for future separate paid services only. They are not exposed in the consultation editor or reports. Scientific assessment functions are unchanged.

Implemented in `src/lib/consultations/science.ts`; raw/type contracts in `contracts.ts`; independent numerical expectations in `tests/consultation-science.test.mjs`. This is a synthetic development implementation, not approval of an operational testing service. No medical diagnosis is generated.

## Units, precision and reproducibility

Inputs: completed years at the assessment date; equation sex classification explicitly selected; bodyweight W in kg; height H in cm; seven-site sum S in mm; waist and hip in cm; FFM in kg; energy in kcal/day unless explicitly kcal/min. Missing values are `null`, never zero. All arithmetic uses full JavaScript number precision. Rounding occurs only in display and currency rounding to integer fils. Invalid/non-finite results are rejected, never clamped. Raw skinfold readings and device observations remain unchanged. PDF raw tables retain entered numerical precision.

The report projection copies inputs and freezes the equation identifiers. Unknown versions cannot be silently rerun through the current engine. Future production must persist full outputs, provenance, input hash, server revision and immutable released snapshot; the current synthetic renderer is not that persistence service.

## Implemented equations

| Calculation | Specification |
|---|---|
| JP7 male body density | `1.112 − 0.00043499 S + 0.00000055 S² − 0.00028826 age` |
| JP7 female body density | `1.097 − 0.00046971 S + 0.00000056 S² − 0.00012828 age` |
| Siri body fat estimate | `495 / density − 450`, percentage |
| Fat mass / fat-free mass | `W × bodyFat% / 100`; `W − fatMass` |
| BMI / FMI / FFMI | `W / (H/100)²`; `fatMass / (H/100)²`; `fatFreeMass / (H/100)²` |
| Waist ratios | `waist/hip`; `waist/H`, all lengths in cm |
| Mifflin–St Jeor, simplified published form | `10 W + 6.25 H − 5 age + 5` male; replace `+5` with `−161` female |
| Revised Harris–Benedict | Male `88.362 + 13.397 W + 4.799 H − 5.677 age`; female `447.593 + 9.247 W + 3.098 H − 4.330 age` |
| Cunningham | `500 + 22 FFM`; BMR estimate using estimated FFM as lean-mass proxy |
| Device-derived RMR | Eligible selected resting-window mean kcal/min × 1440 |
| Difference | Signed `measured − predicted`; absolute magnitude; `% = signed/predicted ×100` |
| TDEE / target | Explicit valid selected resting basis × administrator-selected factor; signed adjustment; final prescription separately entered |
| Macronutrients | Grams directly or g/kg × W. Protein 4 kcal/g; carbohydrate 4; fat 9. Distribution uses total macro energy as denominator |

Body engine: `jp7-1978-1980-siri1961-v1`. Predictive engine: `msj1990-simplified-rhb1984-cunningham1980-v1`. Nutrition: `coach-4-4-9-v1`.

JP7 is blocked outside initial adult age ranges (male 18–61; female 18–55), with the original female over-40 caution. It rejects a sum on the reversing side of the quadratic, non-positive density or body fat outside 0–100%. These checks are not proof that an individual belongs to the validation population. Pregnancy, oedema, major disease, unusual body habitus and population applicability need professional assessment before use. No race/ethnicity corrections are invented. Predictive comparisons conservatively use the Mifflin study age range 19–78 for the combined comparison interface; that is not a claim that all three equations share the same derivation population. Under-19 comparisons remain unavailable. Cunningham's estimated lean mass adds uncertainty. Fat-free mass is never labelled skeletal muscle.

The initial activity-factor input range 1–3 and large-adjustment review at >25% of TDEE are **software review constraints**, not universal clinical thresholds. The engine does not select deficits, surplus or macros automatically. A macro discrepancy greater than 0.01 kcal is flagged; values are retained for review. Nutrition with an invalid measured basis cannot silently switch to a predictive basis.

## Skinfold protocol

Version `proposed-2mm-closest-pair-v1`: two initial readings required. A pair differing by ≤2 mm can be averaged. Among additional readings select the smallest acceptable difference; tied pairs with different means are ambiguous and require another reading. Identical tied means are not ambiguous. No original observation is removed. Extra blank fields are not observations. Positive finite readings are required; an optional explicit instrument maximum is supported by the representative function. **The actual caliper limit must be configured and enforced throughout the future production contract before real use.** No invented universal maximum is applied.

Site guidance follows ACSM 10th edition, Box 4.2: diagonal chest at half the anterior axillary-to-nipple distance for male protocol and one third for female; vertical midaxillary at xiphoid level; posterior vertical triceps midway between acromion and olecranon; diagonal subscapular 1–2 cm below inferior scapular angle; vertical abdominal 2 cm right of umbilicus; diagonal suprailiac immediately above iliac crest at anterior axillary line; anterior vertical thigh midway between inguinal crease and proximal patella. Measure right side, maintain pinch, caliper approximately 1 cm from fingers, read after 1–2 seconds and rotate sites. Technique training, final closest-pair SOP, precision and instrument limits remain owner/professional approval gates.

## RMR evidence and manufacturer distinction

Owner service: AED 499, 40-minute appointment, planned 30-minute recording. Administrator schedule overrides never change actual seconds, window boundaries or evidence.

Calibre's RMR protocol (copyright 2024; current linked PDF reviewed 27 November 2026) specifies water-only fasting for at least four hours, preferably twelve; no physical activity, caffeine or stimulants on test day; comfortable reclining/lying rest with reduced stimulation; calibration before use in the test environment, with no breath into the device for 30 minutes before calibration; and approximately 30 minutes recorded. It describes plateau selection, an extrema-average method and conditional use of a whole-session average. **The software does not adopt the extrema-average shortcut or assume that an entire session average is a validated resting window.** The manufacturer does not specify numeric VO₂/VCO₂ CV criteria in that PDF. [Manufacturer RMR protocol](https://cdn.shopify.com/s/files/1/0574/7009/1452/files/RMR_Protocol_-_Updated.pdf?v=1787865654).

Independent evidence distinguishes pre-test rest from recording: Fullmer et al. recommend aiming for 30 minutes reclined pre-test rest (20 may suffice), discarding the initial five recorded minutes, and a stable analysis interval. Their reviewed minimum is four minutes with ≤10% CV for VO₂ and VCO₂. Our proposed gate deliberately requires **five consecutive minutes**, consistent with the additional healthy-adult study below. A 40-minute advertised appointment does not waive pre-test preparation/rest; the owner must arrange it separately. [Fullmer review](https://www.andeal.org/vault/2440/web/EE_Non-CriticallyIll_JAND20151.pdf), [Popp et al., 2016](https://doi.org/10.3389/fnut.2016.00049).

Software protocol `proposed-resting-5min-cv10-v1` requires a resting session; actual recording ≥600 seconds; selected window beginning ≥300 seconds and lasting ≥300 seconds within actual recording; finite positive window average; preparation, conditions and calibration descriptions plus explicit review; referenced validated export/device-window evidence; both VO₂ and VCO₂ CV in 0–10%; and coach quality review. A 66-second practice recording fails. Peak calorie rate, peak VO₂, exhaled gas percentages and whole-session average are never substituted.

This gate is a **proposal requiring scientific approval**, not evidence that Calibre exports the necessary window statistics. No structured export has been integrated or verified against the owner's device output. Manual numeric evidence in the synthetic fixture is fictional. Before release, obtain manufacturer/export evidence, verify source data, define acceptable environmental/preparation/exercise conditions and approve the SOP. If adequate evidence is unavailable, measured RMR remains unverified and the coach may explicitly select a labelled prediction instead. Do not change prescribed medication without the appropriate clinician.

Device substrate percentages remain separate (sample 54% fat and 37% carbohydrate, deliberately not 100%). RER is an educational scale with no clamping. No substrate quantities or average VO₂/VCO₂ are reconstructed. A single resting observation does not diagnose metabolic inflexibility or predict long-term fat loss.

## Independent numerical expectations

Expected values are fixed independently of runtime formulas; tolerance 1e−8. Display precision is not the calculation precision.

| Fixture | Density | Estimated BF% | FM kg | FFM kg | BMI | MSJ | Revised HB | Cunningham |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Male, 30, 80 kg, 180 cm, S=100 | 1.0653532 | 14.634639479188686 | 11.70771158335095 | 68.29228841664905 | 24.691358024691358 | 1780 | 1853.632 | 2002.430345166279 |
| Female, 35, 65 kg, 165 cm, S=140 | 1.0377268 | 27.00415947627063 | 17.55270365957591 | 47.44729634042409 | 23.87511478420569 | 1345.25 | 1408.268 | 1543.84051948933 |

Additional published revised-HB example: male 50, 70 kg, 170 cm →1558.132 kcal/day. Eligible 1.25 kcal/min →1800 kcal/day. 160 g protein, 260 g carbohydrate, 80 g fat →2400 kcal/day. RMR 1800 ×PAL 1.5 −300 →2400 kcal/day.

## References

1. Jackson AS, Pollock ML. Generalized equations for predicting body density of men. **Br J Nutr. 1978;40:497–504.** [DOI](https://doi.org/10.1079/BJN19780152).
2. Jackson AS, Pollock ML, Ward A. Generalized equations for predicting body density of women. **Med Sci Sports Exerc. 1980;12:175–181.** [PubMed](https://pubmed.ncbi.nlm.nih.gov/7402053/).
3. Siri WE. Body composition from fluid spaces and density: analysis of methods. In *Techniques for Measuring Body Composition*, 1961. Reprint **Nutrition. 1993;9:480–491.** [PubMed](https://pubmed.ncbi.nlm.nih.gov/8286893/).
4. Mifflin MD et al. A new predictive equation for resting energy expenditure in healthy individuals. **Am J Clin Nutr. 1990;51:241–247.** [DOI](https://doi.org/10.1093/ajcn/51.2.241).
5. Roza AM, Shizgal HM. The Harris Benedict equation reevaluated: resting energy requirements and the body cell mass. **Am J Clin Nutr. 1984;40:168–182.** [DOI](https://doi.org/10.1093/ajcn/40.1.168).
6. Cunningham JJ. A reanalysis of the factors influencing basal metabolic rate in normal adults. **Am J Clin Nutr. 1980;33:2372–2374.** [DOI](https://doi.org/10.1093/ajcn/33.11.2372).
7. Fullmer S et al. Evidence analysis library review of best practices for performing indirect calorimetry in healthy and non-critically ill individuals. **J Acad Nutr Diet. 2015;115:1417–1446.e2.** [DOI](https://doi.org/10.1016/j.jand.2015.04.003).
8. Popp CJ et al. Approximate time to steady-state resting energy expenditure using indirect calorimetry in young, healthy adults. **Front Nutr. 2016;3:49.** [DOI](https://doi.org/10.3389/fnut.2016.00049).
9. ACSM, Riebe D et al., eds. *ACSM's Guidelines for Exercise Testing and Prescription*, 10th edition. Wolters Kluwer, 2018. ISBN 9781496339065; Boxes 4.2–4.3. [NLM catalogue](https://www.ncbi.nlm.nih.gov/nlmcatalog/101692713). The formerly proposed LSU extract URL returned 404 and is not used.
10. WHO. *Waist circumference and waist–hip ratio: report of a WHO expert consultation, Geneva, 8–11 December 2008.* 2011. [Publication](https://www.who.int/publications-detail-redirect/9789241501491).
11. FAO/WHO/UNU. *Human energy requirements.* Food and Nutrition Technical Report Series 1, 2004. [Report](https://www.fao.org/4/y5686e/y5686e04.htm).
12. Frayn KN. Calculation of substrate oxidation rates in vivo from gaseous exchange. **J Appl Physiol. 1983;55:628–634.** [DOI](https://doi.org/10.1152/jappl.1983.55.2.628).
