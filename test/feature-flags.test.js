const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  DEFAULT_EXPERIMENTS,
  DEFAULT_FLAGS,
  assignVariant,
  createTelemetryEvent,
  evaluateFeatureFlags,
  hashUserId,
  isFeatureEnabled,
  loadExperiments,
  loadFeatureFlags,
  parseUserId,
} = require("../bin/feature-flags");

test("provides three configured flags and stable defaults", () => {
  const flags = loadFeatureFlags();
  assert.equal(Object.keys(flags).length, 3);
  assert.deepEqual(evaluateFeatureFlags(flags, "visitor-1"), {
    metric_explanations: true,
    compact_layout: false,
    weekly_insights: isFeatureEnabled(flags, "weekly_insights", "visitor-1"),
  });
  assert.deepEqual(loadExperiments(), DEFAULT_EXPERIMENTS);
  assert.equal(Object.keys(DEFAULT_FLAGS).length, 3);
});

test("validates environment JSON, flag names, fields, and rollout bounds", () => {
  assert.throws(() => loadFeatureFlags("{"), /must be valid JSON/);
  assert.throws(() => loadFeatureFlags("[]"), /must be a JSON object/);
  assert.throws(() => loadFeatureFlags('{"unknown_flag":{}}'), /Unknown feature flags/);
  assert.throws(
    () => loadFeatureFlags('{"compact_layout":{"enabled":"yes"}}'),
    /enabled must be a boolean/,
  );
  assert.throws(
    () => loadFeatureFlags('{"compact_layout":{"rolloutPercent":101}}'),
    /integer from 0 to 100/,
  );
  assert.throws(
    () => loadFeatureFlags('{"compact_layout":{"extra":true}}'),
    /unsupported fields/,
  );
  assert.throws(
    () => loadFeatureFlags('{"compact_layout":{"allowUsers":"visitor-1"}}'),
    /allowUsers must be an array/,
  );
});

test("user targeting denies first and lets an explicit allowlist bypass percentage", () => {
  const flags = loadFeatureFlags(JSON.stringify({
    compact_layout: {
      enabled: true,
      rolloutPercent: 0,
      allowUsers: ["allow-me"],
      denyUsers: ["allow-me"],
    },
    weekly_insights: {
      enabled: true,
      rolloutPercent: 0,
      allowUsers: ["vip-user"],
    },
  }));
  assert.equal(isFeatureEnabled(flags, "compact_layout", "allow-me"), false);
  assert.equal(isFeatureEnabled(flags, "weekly_insights", "vip-user"), true);
  assert.equal(isFeatureEnabled(flags, "weekly_insights", "ordinary-user"), false);
  assert.equal(
    isFeatureEnabled(
      loadFeatureFlags('{"weekly_insights":{"enabled":false,"allowUsers":["vip-user"]}}'),
      "weekly_insights",
      "vip-user",
    ),
    false,
  );
});

test("percentage rollout is deterministic and validates user identifiers", () => {
  const flags = loadFeatureFlags('{"weekly_insights":{"rolloutPercent":50}}');
  const first = isFeatureEnabled(flags, "weekly_insights", "visitor-42");
  assert.equal(isFeatureEnabled(flags, "weekly_insights", "visitor-42"), first);

  const cohort = Array.from({ length: 200 }, (_, index) =>
    isFeatureEnabled(flags, "weekly_insights", `visitor-${index}`),
  );
  assert.ok(cohort.some(Boolean));
  assert.ok(cohort.some((enabled) => !enabled));
  assert.throws(() => parseUserId("email@example.com"), /safe characters/);
  assert.throws(() => isFeatureEnabled(flags, "missing", "visitor-42"), /Unknown feature flag/);
  assert.equal(hashUserId("visitor-42").length, 16);
  assert.notEqual(hashUserId("visitor-42"), "visitor-42");
});

test("experiment allocations are stable and honor configured weights", () => {
  const experiments = loadExperiments('{"dashboard_intro":{"variants":[{"key":"control","weight":90},{"key":"action_oriented","weight":10}]}}');
  const assigned = assignVariant(experiments, "dashboard_intro", "visitor-1");
  assert.ok(["control", "action_oriented"].includes(assigned));
  assert.equal(assignVariant(experiments, "dashboard_intro", "visitor-1"), assigned);
  assert.equal(
    assignVariant(loadExperiments('{"dashboard_intro":{"enabled":false}}'), "dashboard_intro", "visitor-1"),
    null,
  );

  const balanced = Array.from({ length: 200 }, (_, index) =>
    assignVariant(DEFAULT_EXPERIMENTS, "dashboard_intro", `visitor-${index}`),
  );
  assert.ok(balanced.includes("control"));
  assert.ok(balanced.includes("action_oriented"));
});

test("rejects malformed experiment configuration and unknown variants", () => {
  assert.throws(() => loadExperiments("{"), /must be valid JSON/);
  assert.throws(() => loadExperiments("null"), /must be a JSON object/);
  assert.throws(() => loadExperiments('{"missing":{}}'), /Unknown experiments/);
  assert.throws(() => loadExperiments('{"dashboard_intro":{"enabled":1}}'), /enabled must be a boolean/);
  assert.throws(
    () => loadExperiments('{"dashboard_intro":{"variants":[{"key":"control","weight":40},{"key":"action_oriented","weight":40}]}}'),
    /weights must total 100/,
  );
  assert.throws(
    () => loadExperiments('{"dashboard_intro":{"variants":[{"key":"control","weight":50},{"key":"control","weight":50}]}}'),
    /must be unique/,
  );
  assert.throws(
    () => loadExperiments('{"dashboard_intro":{"variants":[{"key":"1control","weight":50},{"key":"action_oriented","weight":50}]}}'),
    /safe identifiers/,
  );
  assert.throws(
    () => loadExperiments('{"dashboard_intro":{"variants":[{"key":"control","weight":101},{"key":"action_oriented","weight":-1}]}}'),
    /integers from 0 to 100/,
  );
  assert.throws(
    () => loadExperiments('{"dashboard_intro":{"variants":[{"key":"control","weight":100},{"key":"action_oriented","weight":0}]}}'),
    /at least two variants/,
  );
  assert.throws(() => assignVariant(DEFAULT_EXPERIMENTS, "unknown", "visitor-1"), /Unknown experiment/);
});

test("telemetry schema only accepts known flags, variants, and anonymous identifiers", () => {
  const now = new Date("2026-12-11T00:00:00.000Z");
  const flagEvent = createTelemetryEvent(
    {
      eventName: "flag_exposure",
      flagKey: "metric_explanations",
      enabled: true,
      userId: "visitor-1",
    },
    DEFAULT_FLAGS,
    DEFAULT_EXPERIMENTS,
    now,
  );
  assert.equal(flagEvent.timestamp, now.toISOString());
  assert.equal(flagEvent.userHash, hashUserId("visitor-1"));
  assert.equal("userId" in flagEvent, false);

  const conversion = createTelemetryEvent(
    {
      eventName: "experiment_conversion",
      experimentKey: "dashboard_intro",
      variant: assignVariant(DEFAULT_EXPERIMENTS, "dashboard_intro", "visitor-1"),
      userId: "visitor-1",
    },
    DEFAULT_FLAGS,
    DEFAULT_EXPERIMENTS,
    now,
  );
  assert.equal(conversion.eventName, "experiment_conversion");
  assert.throws(() => createTelemetryEvent([], DEFAULT_FLAGS, DEFAULT_EXPERIMENTS), /JSON object/);
  assert.throws(
    () => createTelemetryEvent({ eventName: "unknown", userId: "visitor-1" }, DEFAULT_FLAGS, DEFAULT_EXPERIMENTS),
    /Unsupported telemetry/,
  );
  assert.throws(
    () => createTelemetryEvent(
      {
        eventName: "flag_exposure",
        flagKey: "missing",
        enabled: true,
        userId: "visitor-1",
      },
      DEFAULT_FLAGS,
      DEFAULT_EXPERIMENTS,
    ),
    /Unknown feature flag/,
  );
  assert.throws(
    () => createTelemetryEvent(
      {
        eventName: "flag_exposure",
        flagKey: "metric_explanations",
        enabled: false,
        userId: "visitor-1",
      },
      DEFAULT_FLAGS,
      DEFAULT_EXPERIMENTS,
    ),
    /does not match the evaluated feature flag/,
  );
  assert.throws(
    () => createTelemetryEvent(
      {
        eventName: "experiment_exposure",
        experimentKey: "dashboard_intro",
        variant: "missing",
        userId: "visitor-1",
      },
      DEFAULT_FLAGS,
      DEFAULT_EXPERIMENTS,
    ),
    /unknown experiment variant/,
  );
  assert.throws(
    () => createTelemetryEvent(
      {
        eventName: "flag_exposure",
        flagKey: "metric_explanations",
        enabled: true,
        userId: "visitor-1",
        email: "private",
      },
      DEFAULT_FLAGS,
      DEFAULT_EXPERIMENTS,
    ),
    /unsupported fields/,
  );
});
