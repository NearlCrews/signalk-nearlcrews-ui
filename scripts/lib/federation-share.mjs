/**
 * The one Module Federation share definition for this package.
 *
 * Consumers read it as `signalk-nearlcrews-ui/federation`, a CommonJS entry
 * that scripts/build-federation-entry.mjs renders into dist from this module
 * at build time. The fixture remotes and the repository checks read the same
 * definition, so the share map a consumer copies into its Webpack config, the
 * map the fixtures build with, and the map the host contract is checked
 * against cannot drift apart.
 *
 * The current Signal K Admin loader guarantees only React and React DOM in its
 * Webpack-compatible fallback share scope. The broader
 * `@signalk/server-admin-ui-dependencies` peer list is compatibility inventory,
 * not a promise that every entry is available as a federation share.
 * `import: false` keeps a fallback implementation out of the remote, so React
 * and React DOM resolve from the host singleton or not at all.
 */

export const SIGNALK_HOST_SHARED_MODULES = Object.freeze([
  "react",
  "react-dom",
]);

/**
 * Window global names the Signal K Admin bootstrap publishes for ESM remotes
 * (Vite, Rolldown, esbuild, and other bundlers that alias React entry points
 * instead of declaring a Webpack Module Federation share scope).
 */
export const SIGNALK_HOST_GLOBALS = Object.freeze({
  react: "__SK_REACT__",
  "react-dom": "__SK_REACT_DOM__",
  "react-dom/client": "__SK_REACT_DOM_CLIENT__",
  "react/jsx-runtime": "__SK_REACT_JSX_RUNTIME__",
});

export const HOST_NOTES =
  "Signal K Admin 2.24.0 and 2.25.0 register their React share as 19.0.0 while shipping a newer React; every release from 2.26.0 registers React.version. A strictVersion check would therefore refuse to mount on those two supported hosts, so every share here is a non-strict singleton and requiredVersion documents the floor this package needs rather than enforcing it against the host's registration. That non-strict singleton covers a host that under-reports its React version, not a host that supplies an older React than requiredVersion names: this package calls React 19.2 APIs, so on a host whose React really is older the share resolves, and PanelShell renders its compatibility notice naming both versions; a panel composed without the shell fails inside its error boundary. import: false keeps a fallback React out of the remote, so a host that provides no share fails loudly instead of running two React copies.";

export function createFederationShared(peerDependencies) {
  return Object.freeze(
    Object.fromEntries(
      SIGNALK_HOST_SHARED_MODULES.map((name) => {
        const requiredVersion = peerDependencies?.[name];
        if (
          typeof requiredVersion !== "string" ||
          requiredVersion.length === 0
        ) {
          throw new Error(
            `package.json peerDependencies must declare ${name} to build the federation share map.`,
          );
        }
        return [
          name,
          Object.freeze({ singleton: true, requiredVersion, import: false }),
        ];
      }),
    ),
  );
}

/** Renders the CommonJS and ESM federation entries and their declaration files. */
export function renderFederationEntry(peerDependencies, packageVersion) {
  const shared = createFederationShared(peerDependencies);
  const serialized = JSON.stringify(shared, null, 2)
    .split("\n")
    .map((line, index) => (index === 0 ? line : `  ${line}`))
    .join("\n");
  const serializedGlobals = JSON.stringify(SIGNALK_HOST_GLOBALS, null, 2);

  const body = `const SIGNALK_HOST_SHARED_MODULES = Object.freeze(${JSON.stringify([...SIGNALK_HOST_SHARED_MODULES])});
const SIGNALK_HOST_GLOBALS = Object.freeze(${serializedGlobals});
const shareEntries = Object.entries(
  ${serialized},
);
// Each entry is frozen as well as the map: a consumer that spreads this into
// its own share block must not be able to rewrite what every other reader in
// the process sees.
const shared = Object.freeze(
  Object.fromEntries(
    shareEntries.map(([name, share]) => [name, Object.freeze(share)]),
  ),
);
const hostNotes = ${JSON.stringify(HOST_NOTES)};`;

  const cjs = `"use strict";
/**
 * Module Federation share map for signalk-nearlcrews-ui ${packageVersion}.
 * Generated from package.json at build time. Do not edit.
 *
 * Usage in a consumer's webpack.config.cjs:
 *   const { shared } = require("signalk-nearlcrews-ui/federation");
 *   new ModuleFederationPlugin({ shared, ... });
 */
${body}

module.exports = {
  SIGNALK_HOST_GLOBALS,
  SIGNALK_HOST_SHARED_MODULES,
  hostNotes,
  shared,
};
`;

  const esm = `/**
 * Module Federation share map for signalk-nearlcrews-ui ${packageVersion}.
 * Generated from package.json at build time. Do not edit.
 *
 * Usage in a consumer's ESM build configuration:
 *   import { shared, SIGNALK_HOST_GLOBALS } from "signalk-nearlcrews-ui/federation";
 */
${body}

const federation = Object.freeze({
  SIGNALK_HOST_GLOBALS,
  SIGNALK_HOST_SHARED_MODULES,
  hostNotes,
  shared,
});

export default federation;
export {
  SIGNALK_HOST_GLOBALS,
  SIGNALK_HOST_SHARED_MODULES,
  hostNotes,
  shared,
};
`;

  const sharedDeclarations = `/**
 * Module Federation share map for signalk-nearlcrews-ui ${packageVersion}.
 * Generated from package.json at build time. Do not edit.
 */
export type SignalKHostSharedModule = ${SIGNALK_HOST_SHARED_MODULES.map(
    (name) => JSON.stringify(name),
  ).join(" | ")};

export type SignalKHostGlobalMap = Readonly<{
${Object.entries(SIGNALK_HOST_GLOBALS)
  .map(
    ([moduleName, globalName]) =>
      `  readonly ${JSON.stringify(moduleName)}: ${JSON.stringify(globalName)};`,
  )
  .join("\n")}
}>;

export interface FederationShare {
  readonly singleton: true;
  /** This package's React peer range; the floor the host must satisfy. */
  readonly requiredVersion: string;
  /** No fallback copy is bundled; the host singleton is the only source. */
  readonly import: false;
}

/** The window global names Signal K Admin exposes for ESM remotes. */
export declare const SIGNALK_HOST_GLOBALS: SignalKHostGlobalMap;

/** The modules the Signal K Admin loader guarantees in its share scope. */
export declare const SIGNALK_HOST_SHARED_MODULES: readonly SignalKHostSharedModule[];

/** Spread into a ModuleFederationPlugin \`shared\` option. */
export declare const shared: Readonly<Record<SignalKHostSharedModule, FederationShare>>;

/** Why the shares are non-strict singletons. */
export declare const hostNotes: string;

export interface FederationEntry {
  readonly SIGNALK_HOST_GLOBALS: SignalKHostGlobalMap;
  readonly SIGNALK_HOST_SHARED_MODULES: readonly SignalKHostSharedModule[];
  readonly hostNotes: string;
  readonly shared: Readonly<Record<SignalKHostSharedModule, FederationShare>>;
}
`;

  const dts = `${sharedDeclarations}
declare const federation: FederationEntry;
export default federation;
`;

  // CommonJS declaration models `module.exports = { ... }` directly without a
  // synthetic `export default` (which triggers attw's FalseExportDefault rule).
  const dcts = sharedDeclarations;

  return { cjs, dcts, dts, esm, shared };
}
