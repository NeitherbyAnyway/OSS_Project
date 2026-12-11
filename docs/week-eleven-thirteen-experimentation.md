# Weeks 11–13: Feature Flags and Lean Startup Experiments

This guide describes the repository's experiment tooling and the evidence it does not yet contain. A working interface or a generated report is not evidence that an experiment has been conducted.

## Week 11 — Feature flags

Open `/experiments.html` on the deployed Cloud Run service. The page evaluates three flags for a stable anonymous ID:

| Flag | Default rollout | Purpose |
| --- | ---: | --- |
| `metric_explanations` | 100% | Show brief DORA metric definitions |
| `compact_layout` | 0% | Test a denser page layout |
| `weekly_insights` | 50% | Show a weekly improvement suggestion |

`FEATURE_FLAGS_JSON` may override `enabled`, `rolloutPercent`, `allowUsers`, and `denyUsers` per flag. Deny rules take precedence; allowlisted IDs bypass percentage rollout only when the flag is enabled. Configure values in Cloud Run's service environment; do not put real user identifiers in configuration. Invalid configuration prevents the server from starting rather than silently reverting to defaults.

The server hashes anonymous IDs before logging telemetry. `/api/flags` evaluates flags, `/api/experiment` returns the stable variant, `/api/events` accepts validated exposure/conversion events, and `/health` is the Cloud Run probe. Keep event payloads free of personal data.

## Week 12 — A/B experiment protocol

The `dashboard_intro` experiment compares `control` with `action_oriented`, using a stable 50/50 hash allocation by default. `EXPERIMENTS_JSON` can disable the experiment or change its weights; weights must remain valid and total 100.

Use the ten prompts in [`experiments/lean_startup/personas.json`](../experiments/lean_startup/personas.json) as synthetic evaluation scenarios. These prompts are not real participants. For a real or otherwise approved user study, obtain any required consent before collecting responses, use anonymous participant IDs, and record only the coded fields in [`feedback-template.csv`](../experiments/lean_startup/feedback-template.csv). Do not commit names, contact details, raw transcripts, or free-text feedback.

For each participant, append one coded CSV row to `feedback-template.csv` with their stable variant, task completion and success, elapsed seconds, 1–5 satisfaction score, and one feedback code. The file is public repository content: only commit anonymous IDs and coded values, never names, contact details, or raw feedback. The evaluator requires at least 10 unique IDs, at least 5 in each variant, and a response window spanning at least 14 days. The report is **INCOMPLETE** until all three conditions are met.

The app's `control` variant maps to report variant A, and `action_oriented` maps to B. The automated report accepts either the app's variant names or A/B labels.

The repository also includes an explicitly synthetic LLM persona exercise in [`llm-persona-simulation.csv`](../experiments/lean_startup/llm-persona-simulation.csv) and its [separate report](../reports/week-13-llm-persona-simulation.md). These generated scenarios help compare copy and surface usability hypotheses, but they are not user sessions, do not satisfy the 14-day observation window, and must not be mixed into the real-feedback CSV.

## Week 13 — Report and issue workflow

Create experiment issues from the **Experiment log** template. Reports include issues updated in the last seven days whose title begins `[EXPERIMENT]` or that carry the `experiment` label. The workflow runs weekly, on manual dispatch, when experiment-related issue activity occurs, and when the feedback CSV changes. It runs its Python unit tests, writes the summary to Actions, and uploads `reports/week-13-lean-startup.md` as a 30-day artifact.

The recommendation is deliberately conservative and directional: it suggests Persevere only when B improves task success by at least 10 percentage points without a meaningful satisfaction regression; a substantial negative result suggests Pivot; otherwise it suggests Retest. A maintainer must record the decision and limitations in the issue. This small-sample rule does not establish statistical significance.

To include the GitHub Project board link, create the board and set the repository Actions variable `EXPERIMENT_PROJECT_URL` to its HTTPS URL. If no board exists or no feedback is recorded, the workflow reports that gap rather than presenting it as completed work.

Run the local report and checks with Python 3:

```powershell
python .github\scripts\lean_startup_report.py --skip-issues
python -m unittest discover -s .github\scripts -p "test_*.py"
```

The offline report reads the empty template and therefore correctly reports **INCOMPLETE** until valid feedback is supplied. The separate Node tests cover the dashboard APIs and flag evaluation.
