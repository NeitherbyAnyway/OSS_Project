const { createHash } = require("node:crypto");

const DEFAULT_FLAGS = {
  metric_explanations: {
    enabled: true,
    rolloutPercent: 100,
    allowUsers: [],
    denyUsers: [],
  },
  compact_layout: {
    enabled: true,
    rolloutPercent: 0,
    allowUsers: [],
    denyUsers: [],
  },
  weekly_insights: {
    enabled: true,
    rolloutPercent: 50,
    allowUsers: [],
    denyUsers: [],
  },
};

const DEFAULT_EXPERIMENTS = {
  dashboard_intro: {
    enabled: true,
    variants: [
      { key: "control", weight: 50 },
      { key: "action_oriented", weight: 50 },
    ],
  },
};

const USER_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const FLAG_FIELDS = new Set(["enabled", "rolloutPercent", "allowUsers", "denyUsers"]);
const EXPERIMENT_FIELDS = new Set(["enabled", "variants"]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseOverrides(raw, name) {
  if (raw === undefined || raw === "") {
    return {};
  }

  let value;
  try {
    value = JSON.parse(raw);
  } catch (error) {
    throw new Error(`${name} must be valid JSON.`, { cause: error });
  }
  if (!isRecord(value)) {
    throw new TypeError(`${name} must be a JSON object.`);
  }
  return value;
}

function parseUserId(value) {
  if (typeof value !== "string" || !USER_ID_PATTERN.test(value)) {
    throw new TypeError("userId must be 1-128 safe characters.");
  }
  return value;
}

function rejectUnknownFields(value, allowedFields, name) {
  const unknown = Object.keys(value).filter((field) => !allowedFields.has(field));
  if (unknown.length > 0) {
    throw new TypeError(`${name} contains unsupported fields: ${unknown.join(", ")}.`);
  }
}

function parseUserList(value, name) {
  if (!Array.isArray(value)) {
    throw new TypeError(`${name} must be an array.`);
  }
  return value.map((userId) => parseUserId(userId));
}

function loadFeatureFlags(raw) {
  const overrides = parseOverrides(raw, "FEATURE_FLAGS_JSON");
  const unknownFlags = Object.keys(overrides).filter((key) => !Object.hasOwn(DEFAULT_FLAGS, key));
  if (unknownFlags.length > 0) {
    throw new TypeError(`Unknown feature flags: ${unknownFlags.join(", ")}.`);
  }

  return Object.fromEntries(
    Object.entries(DEFAULT_FLAGS).map(([key, defaults]) => {
      const override = overrides[key] === undefined ? {} : overrides[key];
      if (!isRecord(override)) {
        throw new TypeError(`Feature flag "${key}" must be an object.`);
      }
      rejectUnknownFields(override, FLAG_FIELDS, `Feature flag "${key}"`);

      const config = {
        enabled: Object.hasOwn(override, "enabled") ? override.enabled : defaults.enabled,
        rolloutPercent: Object.hasOwn(override, "rolloutPercent")
          ? override.rolloutPercent
          : defaults.rolloutPercent,
        allowUsers: Object.hasOwn(override, "allowUsers")
          ? override.allowUsers
          : defaults.allowUsers,
        denyUsers: Object.hasOwn(override, "denyUsers")
          ? override.denyUsers
          : defaults.denyUsers,
      };

      if (typeof config.enabled !== "boolean") {
        throw new TypeError(`Feature flag "${key}".enabled must be a boolean.`);
      }
      if (!Number.isInteger(config.rolloutPercent) || config.rolloutPercent < 0 || config.rolloutPercent > 100) {
        throw new RangeError(`Feature flag "${key}".rolloutPercent must be an integer from 0 to 100.`);
      }

      return [
        key,
        {
          ...config,
          allowUsers: parseUserList(config.allowUsers, `Feature flag "${key}".allowUsers`),
          denyUsers: parseUserList(config.denyUsers, `Feature flag "${key}".denyUsers`),
        },
      ];
    }),
  );
}

function loadExperiments(raw) {
  const overrides = parseOverrides(raw, "EXPERIMENTS_JSON");
  const unknownExperiments = Object.keys(overrides).filter(
    (key) => !Object.hasOwn(DEFAULT_EXPERIMENTS, key),
  );
  if (unknownExperiments.length > 0) {
    throw new TypeError(`Unknown experiments: ${unknownExperiments.join(", ")}.`);
  }

  return Object.fromEntries(
    Object.entries(DEFAULT_EXPERIMENTS).map(([key, defaults]) => {
      const override = overrides[key] === undefined ? {} : overrides[key];
      if (!isRecord(override)) {
        throw new TypeError(`Experiment "${key}" must be an object.`);
      }
      rejectUnknownFields(override, EXPERIMENT_FIELDS, `Experiment "${key}"`);

      const enabled = Object.hasOwn(override, "enabled") ? override.enabled : defaults.enabled;
      const variants = Object.hasOwn(override, "variants") ? override.variants : defaults.variants;
      if (typeof enabled !== "boolean") {
        throw new TypeError(`Experiment "${key}".enabled must be a boolean.`);
      }
      if (!Array.isArray(variants) || variants.length < 2) {
        throw new TypeError(`Experiment "${key}" must define at least two variants.`);
      }

      const seen = new Set();
      const normalizedVariants = variants.map((variant) => {
        if (!isRecord(variant) || Object.keys(variant).some((field) => !["key", "weight"].includes(field))) {
          throw new TypeError(`Experiment "${key}" variants must contain only key and weight.`);
        }
        if (typeof variant.key !== "string" || !/^[a-z][a-z0-9_-]{0,31}$/.test(variant.key)) {
          throw new TypeError(`Experiment "${key}" variant keys must be safe identifiers.`);
        }
        if (seen.has(variant.key)) {
          throw new TypeError(`Experiment "${key}" variant keys must be unique.`);
        }
        if (!Number.isInteger(variant.weight) || variant.weight < 0 || variant.weight > 100) {
          throw new RangeError(`Experiment "${key}" variant weights must be integers from 0 to 100.`);
        }
        seen.add(variant.key);
        return { key: variant.key, weight: variant.weight };
      });

      if (normalizedVariants.reduce((sum, variant) => sum + variant.weight, 0) !== 100) {
        throw new RangeError(`Experiment "${key}" variant weights must total 100.`);
      }
      if (normalizedVariants.filter((variant) => variant.weight > 0).length < 2) {
        throw new RangeError(`Experiment "${key}" must allocate traffic to at least two variants.`);
      }

      return [key, { enabled, variants: normalizedVariants }];
    }),
  );
}

function bucketFor(key, userId) {
  const digest = createHash("sha256").update(`${key}:${userId}`).digest();
  return digest.readUInt32BE(0) % 100;
}

function isFeatureEnabled(flags, flagKey, userId) {
  const normalizedUserId = parseUserId(userId);
  const config = flags[flagKey];
  if (!config) {
    throw new RangeError(`Unknown feature flag: ${flagKey}.`);
  }
  if (!config.enabled || config.denyUsers.includes(normalizedUserId)) {
    return false;
  }
  if (config.allowUsers.includes(normalizedUserId)) {
    return true;
  }
  return bucketFor(`flag:${flagKey}`, normalizedUserId) < config.rolloutPercent;
}

function evaluateFeatureFlags(flags, userId) {
  parseUserId(userId);
  return Object.fromEntries(
    Object.keys(flags).map((flagKey) => [flagKey, isFeatureEnabled(flags, flagKey, userId)]),
  );
}

function assignVariant(experiments, experimentKey, userId) {
  const normalizedUserId = parseUserId(userId);
  const experiment = experiments[experimentKey];
  if (!experiment) {
    throw new RangeError(`Unknown experiment: ${experimentKey}.`);
  }
  if (!experiment.enabled) {
    return null;
  }

  const bucket = bucketFor(`experiment:${experimentKey}`, normalizedUserId);
  let boundary = 0;
  for (const variant of experiment.variants) {
    boundary += variant.weight;
    if (bucket < boundary) {
      return variant.key;
    }
  }
  throw new Error(`Experiment "${experimentKey}" has an invalid allocation.`);
}

function createTelemetryEvent(input, flags, experiments, now = new Date()) {
  if (!isRecord(input)) {
    throw new TypeError("Telemetry event must be a JSON object.");
  }
  const allowedFields = new Set(["eventName", "userId", "flagKey", "enabled", "experimentKey", "variant"]);
  rejectUnknownFields(input, allowedFields, "Telemetry event");

  const userId = parseUserId(input.userId);
  if (input.eventName === "flag_exposure") {
    if (
      !Object.hasOwn(input, "flagKey") ||
      typeof input.enabled !== "boolean" ||
      Object.hasOwn(input, "experimentKey") ||
      Object.hasOwn(input, "variant")
    ) {
      throw new TypeError("flag_exposure requires flagKey and enabled.");
    }
    if (!Object.hasOwn(flags, input.flagKey)) {
      throw new TypeError(`Unknown feature flag: ${input.flagKey}.`);
    }
    if (input.enabled !== isFeatureEnabled(flags, input.flagKey, userId)) {
      throw new TypeError("Telemetry event does not match the evaluated feature flag.");
    }
    return {
      eventName: input.eventName,
      flagKey: input.flagKey,
      enabled: input.enabled,
      userHash: hashUserId(userId),
      timestamp: now.toISOString(),
    };
  }

  if (input.eventName !== "experiment_exposure" && input.eventName !== "experiment_conversion") {
    throw new TypeError("Unsupported telemetry eventName.");
  }
  if (!Object.hasOwn(input, "experimentKey") || !Object.hasOwn(input, "variant") || Object.hasOwn(input, "flagKey")) {
    throw new TypeError(`${input.eventName} requires only experimentKey and variant.`);
  }
  const experiment = experiments[input.experimentKey];
  if (
    !experiment ||
    !experiment.enabled ||
    !experiment.variants.some((variant) => variant.key === input.variant && variant.weight > 0) ||
    assignVariant(experiments, input.experimentKey, userId) !== input.variant
  ) {
    throw new TypeError("Telemetry event references an unknown experiment variant.");
  }

  return {
    eventName: input.eventName,
    experimentKey: input.experimentKey,
    variant: input.variant,
    userHash: hashUserId(userId),
    timestamp: now.toISOString(),
  };
}

function hashUserId(userId) {
  return createHash("sha256").update(parseUserId(userId)).digest("hex").slice(0, 16);
}

module.exports = {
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
};
