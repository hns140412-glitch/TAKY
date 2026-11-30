#!/usr/bin/env python3
"""Quota+governance integration fixtures: no AI calls or network."""
import unittest
from TAKY_USAGE_BOARD import governed_route_dry_run, route_dry_run


def usage():
    return {"checkedAt": "2026-10-15T14:00+09:00", "providers": [
        {"name": name, "fresh": True, "observedAt": "2026-10-15T13:59+09:00",
         "fiveHour": {"usedPercent": 10}, "week": {"usedPercent": 20}}
        for name in ("Codex CLI", "Claude Code")
    ]}


class CombinedRoutingTest(unittest.TestCase):
    def test_auto_recommends_fallback_only_if_governance_allows(self):
        def rule(provider, repo):
            if provider == "Codex":
                return {"status": "HOLD", "reason": "ROUTE_GATE_BLOCKED"}
            return {"status": "READY_FOR_EXISTING_COST_AND_APPROVAL_GATES"}
        result = governed_route_dry_run(usage(), "review", "small", 1,
                                        health_reader=rule)
        self.assertEqual(result["recommended"], "Claude Code")
        self.assertEqual(result["status"], "READY_FOR_SEPARATE_AUTHORIZATION")
        self.assertEqual(result["modelCalls"], 0) if "modelCalls" in result else self.assertEqual(result["inferenceCalls"], 0)

    def test_both_quota_safe_but_governed_hold_is_not_ready(self):
        def hold(provider, repo):
            return {"status": "HOLD", "reason": "UNRESOLVED_GOVERNED_EXECUTION"}
        result = governed_route_dry_run(usage(), "review", "small", 1,
                                        health_reader=hold)
        self.assertIsNone(result["recommended"])
        self.assertEqual(result["status"], "HOLD_NO_QUOTA_AND_GOVERNANCE_SAFE_ROUTE")
        self.assertTrue(all(x["risk"] == "SAFE" for x in result["candidates"]))
        self.assertTrue(all(x["governance"]["status"] == "HOLD" for x in result["candidates"]))

    def test_weekly_claude_70_switch_boundaries_and_reset(self):
        for week, expected, state in (
            (69.9, "Claude Code", "INACTIVE_CLAUDE_DEFAULT"),
            (70, "Codex CLI", "ACTIVE_CODEX_PRIMARY"),
            (77, "Codex CLI", "ACTIVE_CODEX_PRIMARY"),
            (0, "Claude Code", "INACTIVE_CLAUDE_DEFAULT"),
        ):
            obs = usage()
            next(p for p in obs["providers"] if p["name"] == "Claude Code")["week"]["usedPercent"] = week
            got = route_dry_run(obs, "code", "small")
            self.assertEqual(got["recommended"], expected)
            self.assertEqual(got["claudeWeeklySwitch"]["status"], state)
            self.assertEqual(got["paidApiCalls"], 0)

    def test_70_threshold_codex_exhausted_holds_not_silent_claude_fallback(self):
        obs = usage()
        claude = next(p for p in obs["providers"] if p["name"] == "Claude Code")
        codex = next(p for p in obs["providers"] if p["name"] == "Codex CLI")
        claude["week"]["usedPercent"] = 77
        codex["fiveHour"]["usedPercent"] = 100
        got = route_dry_run(obs, "implementation", "small")
        self.assertIsNone(got["recommended"])
        self.assertEqual(got["status"], "HOLD_CODEX_UNAVAILABLE_CLAUDE_RESERVED")
        self.assertEqual(got["candidates"][0]["provider"], "Codex CLI")
        self.assertEqual(got["candidates"][0]["risk"], "BUDGET_RISK")
        self.assertEqual(got["candidates"][1]["risk"], "SAFE")

    def test_stale_expired_or_missing_claude_week_never_triggers_threshold(self):
        for patch in ({"fresh": False}, {"week": {"usedPercent": None}},
                      {"week": {"usedPercent": 77, "expired": True}}):
            obs = usage()
            claude = next(p for p in obs["providers"] if p["name"] == "Claude Code")
            claude["week"]["usedPercent"] = 77
            claude.update(patch)
            got = route_dry_run(obs, "code", "small")
            self.assertEqual(got["claudeWeeklySwitch"]["status"], "UNKNOWN")
            self.assertIsNone(got["claudeWeeklySwitch"]["observedConsumedPercent"])

    def test_governed_switch_never_uses_claude_when_codex_governance_blocked(self):
        obs = usage()
        next(p for p in obs["providers"] if p["name"] == "Claude Code")["week"]["usedPercent"] = 77
        def gate(provider, repo):
            return {"status": ("HOLD" if provider == "Codex" else
                               "READY_FOR_EXISTING_COST_AND_APPROVAL_GATES")}
        got = governed_route_dry_run(obs, "code", "small", 1,
                                     repo="fixture", health_reader=gate)
        self.assertIsNone(got["recommended"])
        self.assertEqual(got["status"], "HOLD_CODEX_UNAVAILABLE_CLAUDE_RESERVED")
        self.assertEqual(got["claudeWeeklySwitch"]["status"], "ACTIVE_CODEX_PRIMARY")

    def test_non_code_review_preserves_independent_review_preference(self):
        obs = usage()
        next(p for p in obs["providers"] if p["name"] == "Claude Code")["week"]["usedPercent"] = 77
        got = route_dry_run(obs, "review", "small")
        self.assertEqual(got["recommended"], "Codex CLI")
        self.assertEqual(got["claudeWeeklySwitch"]["status"], "NOT_APPLICABLE_NON_CODE_TASK")

    def test_local_validation_never_reads_governance_or_models(self):
        def must_not_be_called(provider, repo):
            raise AssertionError("Local route should never read external governance")
        result = governed_route_dry_run(usage(), "validation", "small", 1,
                                        health_reader=must_not_be_called)
        self.assertEqual(result["recommended"], "LOCAL_DETERMINISTIC")
        self.assertEqual(result["inferenceCalls"], 0)
        self.assertEqual(result["paidApiCalls"], 0)


if __name__ == "__main__":
    unittest.main()
