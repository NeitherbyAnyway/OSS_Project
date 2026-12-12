import csv
import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

import lean_startup_report as report


class LeanStartupReportTests(unittest.TestCase):
    def write_feedback(self, rows):
        temporary = tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", newline="", delete=False)
        self.addCleanup(Path(temporary.name).unlink, missing_ok=True)
        writer = csv.DictWriter(temporary, fieldnames=sorted(report.FEEDBACK_FIELDS))
        writer.writeheader()
        writer.writerows(rows)
        temporary.close()
        return temporary.name

    def make_rows(self, count=10):
        start = datetime(2026, 1, 1, tzinfo=timezone.utc)
        rows = []
        for index in range(count):
            variant = "A" if index < count // 2 else "B"
            timestamp = start + (timedelta(days=14) if index == count - 1 else timedelta())
            rows.append(
                {
                    "timestamp": timestamp.isoformat(),
                    "participant_id": f"anon-{index + 1}",
                    "persona_id": f"P{index + 1:02}",
                    "variant": variant,
                    "task_completed": "true",
                    "task_success": "true" if variant == "B" or index < 3 else "false",
                    "duration_seconds": "30",
                    "satisfaction": "4",
                    "feedback_code": "useful",
                }
            )
        return rows

    def test_empty_template_is_incomplete(self):
        path = Path(__file__).parents[2] / "experiments" / "lean_startup" / "feedback-template.csv"
        summary = report.summarize_feedback(report.load_feedback(path))
        self.assertFalse(summary["ready"])
        self.assertEqual(summary["participant_count"], 0)
        self.assertEqual(summary["metrics"]["A"], None)
        self.assertIn("need at least 10 unique participants", summary["reasons"])

    def test_sufficient_window_and_sample_produces_directional_recommendation(self):
        source_rows = self.make_rows()
        source_rows[0]["variant"] = "control"
        source_rows[5]["variant"] = "action_oriented"
        rows = report.load_feedback(self.write_feedback(source_rows))
        summary = report.summarize_feedback(rows)
        self.assertTrue(summary["ready"])
        self.assertEqual(rows[0]["variant"], "A")
        self.assertEqual(rows[5]["variant"], "B")
        self.assertEqual(summary["metrics"]["A"]["participants"], 5)
        self.assertEqual(summary["metrics"]["B"]["participants"], 5)
        self.assertIn("PERSEVERE", summary["recommendation"])

    def test_requires_minimum_sample_and_full_fourteen_day_window(self):
        fewer_participants = report.summarize_feedback(
            report.load_feedback(self.write_feedback(self.make_rows(9)))
        )
        self.assertFalse(fewer_participants["ready"])
        self.assertIn("need at least 10 unique participants", fewer_participants["reasons"])

        shorter_window_rows = self.make_rows()
        shorter_window_rows[-1]["timestamp"] = "2026-01-14T00:00:00+00:00"
        shorter_window = report.summarize_feedback(
            report.load_feedback(self.write_feedback(shorter_window_rows))
        )
        self.assertFalse(shorter_window["ready"])
        self.assertIn(
            "need at least 14 days between the first and last response",
            shorter_window["reasons"],
        )

    def test_rejects_personal_identifiers_duplicate_ids_and_invalid_success(self):
        rows = self.make_rows()
        rows[0]["participant_id"] = "user@example.com"
        with self.assertRaisesRegex(ValueError, "anonymous safe ID"):
            report.load_feedback(self.write_feedback(rows))

        rows = self.make_rows()
        rows[1]["participant_id"] = rows[0]["participant_id"]
        with self.assertRaisesRegex(ValueError, "must be unique"):
            report.load_feedback(self.write_feedback(rows))

        rows = self.make_rows()
        rows[0]["task_completed"] = "false"
        with self.assertRaisesRegex(ValueError, "must also be completed"):
            report.load_feedback(self.write_feedback(rows))

    def test_experiment_issue_filter_excludes_pull_requests(self):
        self.assertTrue(report.is_experiment_issue({"title": "[EXPERIMENT] Intro copy", "labels": []}))
        self.assertTrue(report.is_experiment_issue({"title": "Notes", "labels": [{"name": "experiment"}]}))
        self.assertFalse(
            report.is_experiment_issue(
                {"title": "[EXPERIMENT] Intro copy", "labels": [], "pull_request": {"url": "ignored"}}
            )
        )

    @patch("lean_startup_report.urlopen")
    def test_fetches_only_experiment_issues_without_logging_token(self, urlopen_mock):
        class FakeResponse:
            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return None

            def read(self):
                return json.dumps(
                    [
                        {"title": "[EXPERIMENT] Intro", "labels": [], "number": 7},
                        {"title": "Regular issue", "labels": [], "number": 8},
                    ]
                ).encode("utf-8")

        urlopen_mock.return_value = FakeResponse()
        found = report.fetch_experiment_issues(
            "https://api.github.com",
            "owner/repo",
            "test-token",
            datetime(2026, 1, 1, tzinfo=timezone.utc),
        )
        self.assertEqual([issue["number"] for issue in found], [7])
        request = urlopen_mock.call_args.args[0]
        self.assertNotIn("test-token", request.full_url)
        self.assertEqual(request.get_header("Authorization"), "Bearer test-token")


if __name__ == "__main__":
    unittest.main()
