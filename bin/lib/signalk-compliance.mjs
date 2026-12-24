/**
 * Signal K plugin and App Store package compliance checks enforced by
 * `snui-check-consumer`, aligned with `signalk-server` `plugin-ci.yml` and the
 * Signal K plugin registry rubric.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

/** Strict SemVer matching Signal K's `plugin-ci.yml` validation. */
const SEMVER_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

/** Keywords that identify an App Store installable Signal K package. */
const APP_STORE_KEYWORDS = Object.freeze([
  "signalk-node-server-plugin",
  "signalk-webapp",
  "signalk-embeddable-webapp",
]);

/** Lifecycle scripts that do not run (or corrupt packing) in the App Store. */
const PROHIBITED_LIFECYCLE_SCRIPTS = Object.freeze([
  "preinstall",
  "install",
  "postinstall",
  "prepare",
]);

function isRegularFile(path) {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

function leadingMajor(range) {
  if (typeof range !== "string" || range.includes("||")) return undefined;
  const match = /^\s*[~^]?(\d+)(?:[.\s]|$)/.exec(range);
  return match === null ? undefined : Number(match[1]);
}

/**
 * Validates that a consumer plugin manifest obeys Signal K plugin, App Store,
 * and plugin-CI requirements. Throws on the first violation with an actionable
 * message.
 */
export function assertSignalKPluginCompliance(consumerManifest, root) {
  if (
    consumerManifest.version !== undefined &&
    (typeof consumerManifest.version !== "string" ||
      !SEMVER_PATTERN.test(consumerManifest.version))
  ) {
    throw new Error(
      `package.json version "${String(consumerManifest.version)}" is not valid SemVer. Signal K App Store requires strict x.y.z SemVer.`,
    );
  }

  const scripts = consumerManifest.scripts ?? {};
  for (const scriptName of PROHIBITED_LIFECYCLE_SCRIPTS) {
    if (typeof scripts[scriptName] === "string") {
      const reason =
        scriptName === "prepare"
          ? "npm 10 runs prepare under `npm pack --ignore-scripts`; build in `prepack` and set up Git hooks through a non-lifecycle `hooks` script instead"
          : "Signal K App Store installs with `--ignore-scripts`, so install-time scripts never run on users' servers";
      throw new Error(
        `package.json defines a "${scriptName}" lifecycle script (${reason}).`,
      );
    }
  }

  // Check for bundled App Store plugins/webapps in runtime dependency fields.
  const runtimeDeps = new Set();
  for (const field of ["dependencies", "optionalDependencies"]) {
    for (const name of Object.keys(consumerManifest[field] ?? {})) {
      runtimeDeps.add(name);
    }
  }
  for (const name of Object.keys(consumerManifest.peerDependencies ?? {})) {
    if (consumerManifest.peerDependenciesMeta?.[name]?.optional !== true) {
      runtimeDeps.add(name);
    }
  }
  for (const depName of runtimeDeps) {
    const depManifestPath = join(root, "node_modules", depName, "package.json");
    if (!existsSync(depManifestPath)) continue;
    let depManifest;
    try {
      depManifest = JSON.parse(readFileSync(depManifestPath, "utf8"));
    } catch {
      continue;
    }
    if (depManifest.name === consumerManifest.name) continue;
    const depKeywords = Array.isArray(depManifest.keywords)
      ? depManifest.keywords
      : [];
    if (depKeywords.some((keyword) => APP_STORE_KEYWORDS.includes(keyword))) {
      throw new Error(
        `package.json bundles Signal K App Store package ${depManifest.name} as a runtime dependency. Move it to "signalk": { "requires": [...] } or "recommends" instead.`,
      );
    }
  }

  // Legacy baconjs (< 3) or React (< 19) ranges fail Signal K plugin CI / registry checks.
  const baconRange =
    consumerManifest.dependencies?.baconjs ??
    consumerManifest.peerDependencies?.baconjs;
  const baconMajor = leadingMajor(baconRange);
  if (baconMajor !== undefined && baconMajor < 3) {
    throw new Error(
      `package.json declares baconjs "${baconRange}". Signal K server supplies baconjs 3.x; remove it or widen to ^3.0.0.`,
    );
  }

  const allDeps = {
    ...consumerManifest.dependencies,
    ...consumerManifest.devDependencies,
    ...consumerManifest.peerDependencies,
  };
  const reactMajor = leadingMajor(allDeps.react);
  if (reactMajor !== undefined && reactMajor < 19) {
    throw new Error(
      `package.json declares react "${allDeps.react}". Signal K Admin requires React >= 19 for Module Federation compatibility.`,
    );
  }

  const keywords = Array.isArray(consumerManifest.keywords)
    ? consumerManifest.keywords
    : [];
  const isAppStorePackage = keywords.some((keyword) =>
    APP_STORE_KEYWORDS.includes(keyword),
  );
  if (!isAppStorePackage) return;

  if (
    typeof consumerManifest.engines?.node !== "string" ||
    consumerManifest.engines.node.trim().length === 0
  ) {
    throw new Error(
      'package.json has no "engines.node" field. Signal K plugins must declare their supported Node.js range (for example, ">=22").',
    );
  }

  const { signalk } = consumerManifest;
  if (signalk === undefined) return;
  if (
    signalk === null ||
    typeof signalk !== "object" ||
    Array.isArray(signalk)
  ) {
    throw new Error('package.json "signalk" field must be an object.');
  }

  for (const relation of ["requires", "recommends"]) {
    const entries = signalk[relation];
    if (entries === undefined) continue;
    if (
      !Array.isArray(entries) ||
      entries.some((entry) => typeof entry !== "string" || entry.trim() === "")
    ) {
      throw new Error(
        `package.json "signalk.${relation}" must be an array of non-empty package names.`,
      );
    }
    if (
      typeof consumerManifest.name === "string" &&
      entries.includes(consumerManifest.name)
    ) {
      throw new Error(
        `package.json "signalk.${relation}" must not reference the package itself (${consumerManifest.name}).`,
      );
    }
  }

  const checkAsset = (field, rawPath) => {
    if (typeof rawPath !== "string" || rawPath.trim() === "") {
      throw new Error(
        `package.json "${field}" must be a non-empty package-relative file path.`,
      );
    }
    const rel = rawPath.trim().replace(/^\.?\//, "");
    const direct = resolve(root, rel);
    const inPublic = resolve(root, "public", rel);
    if (!isRegularFile(direct) && !isRegularFile(inPublic)) {
      throw new Error(
        `package.json "${field}" ("${rawPath}") does not resolve to a file under ${root} or ${join(root, "public")}.`,
      );
    }
  };

  if (signalk.appIcon !== undefined) {
    checkAsset("signalk.appIcon", signalk.appIcon);
  }
  if (signalk.screenshots !== undefined) {
    if (!Array.isArray(signalk.screenshots)) {
      throw new Error(
        'package.json "signalk.screenshots" must be an array of package-relative image paths.',
      );
    }
    signalk.screenshots.forEach((entry, index) => {
      checkAsset(`signalk.screenshots[${String(index)}]`, entry);
    });
  }
}
