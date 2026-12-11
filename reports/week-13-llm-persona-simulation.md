# Week 13: LLM Persona Simulation

> **Evidence type: synthetic simulation.** The ten entries below are illustrative LLM-generated persona scenarios, not real people, interviews, observed page usage, or a two-week experiment. Their scores and timings are simulated values and must not be presented as empirical user results.

## Setup

- Task scenario: read the dashboard introduction, identify a useful next action, and inspect the project documentation.
- Variant A: `control` — “프로젝트의 협업 흐름과 DORA 지표를 살펴보세요.”
- Variant B: `action_oriented` — “최신 워크플로와 DORA 지표에서 팀의 다음 개선점을 찾아보세요.”
- Personas: P01–P10 from [`personas.json`](../experiments/lean_startup/personas.json).
- Structured simulated responses: [`llm-persona-simulation.csv`](../experiments/lean_startup/llm-persona-simulation.csv).
- IDs were selected to match the server's deterministic 50/50 assignment. A maps to `control`; B maps to `action_oriented`.

## Simulated response patterns

| Persona | Variant | Simulated outcome | Simulated feedback pattern |
| --- | --- | --- | --- |
| P01 — First-time contributor | A / control | Completed; unsuccessful | Found the DORA wording confusing; needed a clearer starting point. |
| P02 — Repository maintainer | B / action-oriented | Completed; successful | Preferred an explicit next-step cue for triage. |
| P03 — Release coordinator | A / control | Completed; successful | Wanted a direct link between the overview and release context. |
| P04 — Data analyst | B / action-oriented | Completed; successful | Found the action framing useful, but would still verify metric definitions. |
| P05 — Project lead | A / control | Completed; unsuccessful | Did not see a concrete next action in the general introduction. |
| P06 — Accessibility reviewer | B / action-oriented | Completed; unsuccessful | Copy was clearer, but keyboard and screen-reader behavior needs a real accessibility test. |
| P07 — New team member | A / control | Completed; unsuccessful | Needed DORA terminology explained before choosing what to inspect. |
| P08 — Incident responder | B / action-oriented | Completed; successful | The next-action framing made the workflow page feel more relevant. |
| P09 — Mobile user | A / control | Completed; successful | Understood the overview but noted that mobile layout needs hands-on validation. |
| P10 — Skeptical reviewer | B / action-oriented | Completed; unsuccessful | The wording was clearer, but the claims still need sample-size and data caveats. |

## Synthetic summary

| Variant | Simulated personas | Simulated task success | Simulated average time | Simulated satisfaction |
| --- | ---: | ---: | ---: | ---: |
| A / control | 5 | 2/5 (40%) | 73.0 s | 2.4/5 |
| B / action-oriented | 5 | 3/5 (60%) | 48.8 s | 3.6/5 |

The synthetic scenarios suggest testing more explicit action-oriented copy, while retaining metric definitions, accessibility checks, mobile validation, and evidence caveats. These differences are **not** a product decision or statistically valid result: the values were generated for the assignment exercise rather than measured from users.

## Limitations and next step

This simulation does not establish a 14-day observation period or real-user behavior. The automated weekly report therefore continues to read the separate real-feedback template and must remain **INCOMPLETE** until genuine, consented, anonymous observations meet its sample and time-window rules. Do not copy these simulated rows into `feedback-template.csv`.
