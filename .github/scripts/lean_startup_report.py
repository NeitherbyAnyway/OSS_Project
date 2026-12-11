import argparse
import csv
import json
import os
import re
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


FEEDBACK_FIELDS = {
    "timestamp",
    "participant_id",
    "persona_id",
    "variant",
    "task_completed",
    "task_success",
    "duration_seconds",
    "satisfaction",
    "feedback_code",
}
PERSONA_IDS = {f"P{number:02d}" for number in range(1, 11)}
FEEDBACK_CODES = {"clear", "confusing", "useful", "missing", "other"}
VARIANT_GROUPS = {
    "A": "A",
    "B": "B",
    "control": "A",
    "action_oriented": "B",
}
PARTICIPANT_ID_PATTERN = re.compile(r"^[A-Za-z0-9._:-]{1,64}$")
MIN_PARTICIPANTS = 10
MIN_PER_VARIANT = 5
MIN_DURATION_DAYS = 14


def parse_timestamp(value):
    try:
        timestamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except (AttributeError, ValueError) as error:
        raise ValueError("timestamp must be an ISO-8601 datetime.") from error
    if timestamp.tzinfo is None:
        raise ValueError("timestamp must include a timezone.")
    return timestamp.astimezone(timezone.utc)


def parse_boolean(value, field_name):
    if value == "true":
        return True
    if value == "false":
        return False
    raise ValueError(f"{field_name} must be true or false.")


def load_feedback(path):
    with Path(path).open(encoding="utf-8", newline="") as feedback_file:
        reader = csv.DictReader(feedback_file)
        if (
            not reader.fieldnames
            or len(reader.fieldnames) != len(FEEDBACK_FIELDS)
            or set(reader.fieldnames) != FEEDBACK_FIELDS
        ):
            expected = ", ".join(sorted(FEEDBACK_FIELDS))
            raise ValueError(f"feedback CSV must have exactly these columns: {expected}.")

        rows = []
        seen_participants = set()
        for line_number, row in enumerate(reader, start=2):
            if None in row or any(value is None for value in row.values()):
                raise ValueError(f"line {line_number}: row must have exactly {len(FEEDBACK_FIELDS)} values.")
            participant_id = row["participant_id"]
            if not PARTICIPANT_ID_PATTERN.fullmatch(participant_id):
                raise ValueError(f"line {line_number}: participant_id must be an anonymous safe ID.")
            if participant_id in seen_participants:
                raise ValueError(f"line {line_number}: participant_id must be unique.")
            if row["persona_id"] not in PERSONA_IDS:
                raise ValueError(f"line {line_number}: persona_id must be P01 through P10.")
            if row["variant"] not in VARIANT_GROUPS:
                raise ValueError(
                    f"line {line_number}: variant must be A/B or control/action_oriented."
                )
            if row["feedback_code"] not in FEEDBACK_CODES:
                raise ValueError(f"line {line_number}: feedback_code is not supported.")

            completed = parse_boolean(row["task_completed"], "task_completed")
            success = parse_boolean(row["task_success"], "task_success")
            if success and not completed:
                raise ValueError(f"line {line_number}: a successful task must also be completed.")
            try:
                duration = int(row["duration_seconds"])
                satisfaction = int(row["satisfaction"])
            except ValueError as error:
                raise ValueError(f"line {line_number}: duration and satisfaction must be integers.") from error
            if duration < 0:
                raise ValueError(f"line {line_number}: duration_seconds cannot be negative.")
            if not 1 <= satisfaction <= 5:
                raise ValueError(f"line {line_number}: satisfaction must be from 1 to 5.")

            rows.append(
                {
                    "timestamp": parse_timestamp(row["timestamp"]),
                    "participant_id": participant_id,
                    "persona_id": row["persona_id"],
                    "variant": VARIANT_GROUPS[row["variant"]],
                    "task_completed": completed,
                    "task_success": success,
                    "duration_seconds": duration,
                    "satisfaction": satisfaction,
                    "feedback_code": row["feedback_code"],
                }
            )
            seen_participants.add(participant_id)
        return rows


def summarize_feedback(rows):
    by_variant = defaultdict(list)
    reasons = []
    for row in rows:
        by_variant[row["variant"]].append(row)

    participant_count = len({row["participant_id"] for row in rows})
    if participant_count < MIN_PARTICIPANTS:
        reasons.append(f"need at least {MIN_PARTICIPANTS} unique participants")
    for variant in ("A", "B"):
        if len(by_variant[variant]) < MIN_PER_VARIANT:
            reasons.append(f"need at least {MIN_PER_VARIANT} participants in variant {variant}")

    duration_days = 0.0
    start = end = None
    if rows:
        start = min(row["timestamp"] for row in rows)
        end = max(row["timestamp"] for row in rows)
        duration_days = (end - start).total_seconds() / 86400
    if duration_days < MIN_DURATION_DAYS:
        reasons.append(f"need at least {MIN_DURATION_DAYS} days between the first and last response")

    metrics = {}
    for variant in ("A", "B"):
        variant_rows = by_variant[variant]
        count = len(variant_rows)
        if count == 0:
            metrics[variant] = None
            continue
        metrics[variant] = {
            "participants": count,
            "completion_rate": sum(row["task_completed"] for row in variant_rows) / count,
            "success_rate": sum(row["task_success"] for row in variant_rows) / count,
            "average_duration_seconds": round(
                sum(row["duration_seconds"] for row in variant_rows) / count,
                1,
            ),
            "average_satisfaction": round(
                sum(row["satisfaction"] for row in variant_rows) / count,
                2,
            ),
            "feedback_codes": dict(
                sorted(
                    {
                        code: sum(row["feedback_code"] == code for row in variant_rows)
                        for code in FEEDBACK_CODES
                        if any(row["feedback_code"] == code for row in variant_rows)
                    }.items()
                )
            ),
        }

    ready = not reasons
    if not ready:
        recommendation = "INCONCLUSIVE — continue collection; do not claim a Pivot or Persevere result."
    else:
        delta = metrics["B"]["success_rate"] - metrics["A"]["success_rate"]
        satisfaction_delta = metrics["B"]["average_satisfaction"] - metrics["A"]["average_satisfaction"]
        if delta >= 0.10 and satisfaction_delta >= -0.5:
            recommendation = "PERSEVERE with variant B for a human-reviewed follow-up."
        elif delta <= -0.10 or satisfaction_delta <= -1:
            recommendation = "PIVOT toward variant A or redesign variant B, then retest."
        else:
            recommendation = "RETEST or iterate; the observed difference is not decisive."

    return {
        "ready": ready,
        "reasons": reasons,
        "participant_count": participant_count,
        "duration_days": round(duration_days, 1),
        "start": start,
        "end": end,
        "metrics": metrics,
        "recommendation": recommendation,
    }


def fetch_experiment_issues(api_url, repository, token, since):
    issues = []
    page = 1
    since_value = since.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    while page <= 10:
        query = urlencode(
            {
                "state": "all",
                "per_page": 100,
                "page": page,
                "since": since_value,
            }
        )
        request = Request(
            f"{api_url.rstrip('/')}/repos/{repository}/issues?{query}",
            headers={
                "Accept": "application/vnd.github+json",
                "Authorization": f"Bearer {token}",
                "X-GitHub-Api-Version": "2022-11-28",
            },
        )
        try:
            with urlopen(request, timeout=30) as response:
                payload = json.loads(response.read().decode("utf-8"))
        except HTTPError as error:
            raise RuntimeError(f"GitHub Issues API returned HTTP {error.code}.") from error
        except URLError as error:
            raise RuntimeError("Unable to reach the GitHub Issues API.") from error
        if not isinstance(payload, list):
            raise RuntimeError("GitHub Issues API returned an unexpected response.")

        issues.extend(issue for issue in payload if is_experiment_issue(issue))
        if len(payload) < 100:
            return issues
        page += 1
    raise RuntimeError("GitHub returned more than 1,000 updated issues; narrow the report window.")


def is_experiment_issue(issue):
    if "pull_request" in issue:
        return False
    title = issue.get("title", "")
    labels = issue.get("labels", [])
    has_label = any(
        isinstance(label, dict) and label.get("name", "").casefold() == "experiment"
        for label in labels
    )
    return title.casefold().startswith("[experiment]") or has_label


def safe_markdown_text(value):
    text = str(value).replace("\\", "\\\\").replace("|", "\\|").replace("`", "\\`")
    text = text.replace("[", "\\[").replace("]", "\\]").replace("\r", " ").replace("\n", " ")
    return text


def make_report(repository, summary, issues, project_url, generated_at):
    lines = [
        "# Weekly Lean Startup Report",
        "",
        f"- Repository: `{repository}`",
        f"- Generated: {generated_at.astimezone(timezone.utc).isoformat()}",
        "- Feedback rows contain anonymous IDs and coded responses only; no free-text or contact details are collected.",
        "",
        "## A/B experiment",
        "",
        f"- Evidence status: **{'READY FOR HUMAN REVIEW' if summary['ready'] else 'INCOMPLETE'}**",
        f"- Participants: {summary['participant_count']} unique IDs",
        f"- Observed span: {summary['duration_days']} days",
    ]
    if summary["start"] and summary["end"]:
        lines.append(
            f"- Response window: {summary['start'].isoformat()} to {summary['end'].isoformat()} (UTC)"
        )
    for reason in summary["reasons"]:
        lines.append(f"- Missing requirement: {reason}")

    lines.extend(
        [
            "",
            "| Variant | Participants | Task completion | Task success | Avg. time (s) | Avg. satisfaction | Feedback codes |",
            "| --- | ---: | ---: | ---: | ---: | ---: | --- |",
        ]
    )
    for variant in ("A", "B"):
        metrics = summary["metrics"][variant]
        if metrics is None:
            lines.append(f"| {variant} | 0 | N/A | N/A | N/A | N/A | — |")
            continue
        codes = ", ".join(f"{key}: {value}" for key, value in metrics["feedback_codes"].items()) or "—"
        lines.append(
            f"| {variant} | {metrics['participants']} | {metrics['completion_rate']:.0%} "
            f"| {metrics['success_rate']:.0%} | {metrics['average_duration_seconds']:.1f} "
            f"| {metrics['average_satisfaction']:.2f}/5 | {safe_markdown_text(codes)} |"
        )

    lines.extend(
        [
            "",
            f"- Suggested decision: **{summary['recommendation']}**",
            "- This is directional evidence from a small sample, not a statistically significant result. A maintainer records the final decision.",
            "",
            "## GitHub Issues and Projects",
            "",
        ]
    )
    if project_url:
        lines.append(f"- Project board: {project_url}")
    else:
        lines.append("- Project board: not configured; set the `EXPERIMENT_PROJECT_URL` Actions variable after creating a repository Project.")
    if issues:
        lines.extend(
            [
                "",
                "| Issue | State | Last updated |",
                "| --- | --- | --- |",
            ]
        )
        for issue in issues:
            title = safe_markdown_text(issue.get("title", "Untitled experiment"))
            number = issue.get("number")
            url = issue.get("html_url", "")
            lines.append(
                f"| [#{number} {title}]({url}) | {issue.get('state', 'unknown')} "
                f"| {issue.get('updated_at', 'unknown')} |"
            )
    else:
        lines.append("- No experiment issues were updated during the reporting window.")

    lines.extend(
        [
            "",
            "Experiment issues are identified by the `[EXPERIMENT]` title prefix or the `experiment` label.",
            "A two-week window and minimum sample size are required before the report suggests a decision.",
            "",
        ]
    )
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description="Summarize anonymous Lean Startup experiment feedback.")
    parser.add_argument("--input", default="experiments/lean_startup/feedback-template.csv")
    parser.add_argument("--output", default="reports/week-13-lean-startup.md")
    parser.add_argument("--skip-issues", action="store_true", help="Generate an offline report without GitHub issue data.")
    args = parser.parse_args()

    try:
        rows = load_feedback(args.input)
        now = datetime.now(timezone.utc)
        if args.skip_issues:
            issues = []
            repository = os.environ.get("GITHUB_REPOSITORY", "local")
        else:
            token = os.environ.get("GH_TOKEN")
            repository = os.environ.get("GITHUB_REPOSITORY")
            if not token or not repository:
                raise RuntimeError("GH_TOKEN and GITHUB_REPOSITORY must be set, or pass --skip-issues.")
            api_url = os.environ.get("GITHUB_API_URL", "https://api.github.com")
            issues = fetch_experiment_issues(api_url, repository, token, now - timedelta(days=7))

        project_url = os.environ.get("EXPERIMENT_PROJECT_URL", "")
        if project_url and not project_url.startswith("https://github.com/"):
            raise ValueError("EXPERIMENT_PROJECT_URL must be an HTTPS GitHub URL.")
        report = make_report(repository, summarize_feedback(rows), issues, project_url, now)
        output = Path(args.output)
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(report + "\n", encoding="utf-8")
        summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
        if summary_path:
            with open(summary_path, "a", encoding="utf-8") as summary_file:
                summary_file.write(report + "\n")
        else:
            print(f"Wrote report to {output}")
    except (OSError, ValueError, RuntimeError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
