import { Buffer } from "node:buffer";
import { gzipSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import {
  assertConfiguredShares,
  assertConsumedShares,
  assertExactPin,
  assertNoHostHarness,
  assertNoReactRuntime,
  assertProductionJsxRuntime,
  assertSizeBaseline,
  assertVersionStamp,
  DEVELOPMENT_JSX_MARKERS,
  encodeRequiredVersion,
  findConsumedShares,
  findVersionStamps,
  gzipBytesOf,
  HOST_HARNESS_MARKER,
  loadWebpackParseRange,
  REACT_RUNTIME_MARKERS,
} from "../../bin/lib/consumer-checks.mjs";
import { HOST_HARNESS_MARKER as HARNESS_SOURCE_MARKER } from "../../src/host-harness/marker.js";

const shared = {
  react: { singleton: true, requiredVersion: "^19.2.0", import: false },
  "react-dom": { singleton: true, requiredVersion: "^19.2.0", import: false },
};

/** The shape Webpack 5 minifies a consume-shared registration into. */
const REMOTE_ENTRY =
  'l={90:()=>s("default","react",!1,[1,19,2,0]),91:()=>s("default","react-dom",!1,[1,19,2,0])}';

describe("exact pin", () => {
  const installed = { version: "0.9.0" };

  it("accepts an exact pin that matches the installed package", () => {
    expect(
      assertExactPin(
        { devDependencies: { "signalk-nearlcrews-ui": "0.9.0" } },
        installed,
      ),
    ).toBe("0.9.0");
  });

  it("refuses a runtime placement unless the caller accepts its cost", () => {
    for (const field of ["dependencies", "optionalDependencies"]) {
      const manifest = { [field]: { "signalk-nearlcrews-ui": "0.9.0" } };
      expect(() => assertExactPin(manifest, installed)).toThrow(
        `package.json declares signalk-nearlcrews-ui in ${field}.`,
      );
      expect(
        assertExactPin(manifest, installed, { allowRuntimeDependency: true }),
      ).toBe("0.9.0");
    }
    expect(
      () =>
        assertExactPin(
          {
            dependencies: { "signalk-nearlcrews-ui": "0.9.0" },
            devDependencies: { "signalk-nearlcrews-ui": "0.9.0" },
          },
          installed,
        ),
      "a development pin does not excuse a runtime one",
    ).toThrow("belongs in devDependencies");
  });

  it("treats a required peer dependency as a runtime placement", () => {
    // npm 7 and later install a plugin's peers when the App Store installs it.
    const manifest = {
      devDependencies: { "signalk-nearlcrews-ui": "0.9.0" },
      peerDependencies: { "signalk-nearlcrews-ui": "0.9.0" },
    };
    expect(() => assertExactPin(manifest, installed)).toThrow(
      "package.json declares signalk-nearlcrews-ui in peerDependencies.",
    );
    expect(
      assertExactPin(manifest, installed, { allowRuntimeDependency: true }),
    ).toBe("0.9.0");
    expect(
      assertExactPin(
        {
          ...manifest,
          peerDependenciesMeta: { "signalk-nearlcrews-ui": { optional: true } },
        },
        installed,
      ),
      "npm does not install an optional peer",
    ).toBe("0.9.0");
  });

  it("holds an accepted runtime pin to the same exact version", () => {
    const allow = { allowRuntimeDependency: true };
    expect(() =>
      assertExactPin(
        {
          dependencies: { "signalk-nearlcrews-ui": "^0.9.0" },
          devDependencies: { "signalk-nearlcrews-ui": "0.9.0" },
        },
        installed,
        allow,
      ),
    ).toThrow(
      "signalk-nearlcrews-ui in package.json dependencies must be pinned to an exact version such as x.y.z, got ^0.9.0.",
    );
    expect(() =>
      assertExactPin(
        {
          dependencies: { "signalk-nearlcrews-ui": "0.9.1" },
          devDependencies: { "signalk-nearlcrews-ui": "0.9.0" },
        },
        installed,
        allow,
      ),
    ).toThrow(
      "package.json declares signalk-nearlcrews-ui 0.9.0 in devDependencies and 0.9.1 in dependencies.",
    );
  });

  it("rejects ranges, missing declarations, and installed drift", () => {
    expect(() =>
      assertExactPin(
        { devDependencies: { "signalk-nearlcrews-ui": "^0.9.0" } },
        installed,
      ),
    ).toThrow("must be pinned to an exact version such as x.y.z, got ^0.9.0");
    expect(() => assertExactPin({ devDependencies: {} }, installed)).toThrow(
      "package.json does not declare signalk-nearlcrews-ui in devDependencies.",
    );
    expect(() =>
      assertExactPin(
        { devDependencies: { "signalk-nearlcrews-ui": "0.9.0" } },
        { version: "0.8.2" },
      ),
    ).toThrow(
      "package.json pins signalk-nearlcrews-ui 0.9.0, but node_modules/signalk-nearlcrews-ui is 0.8.2.",
    );
  });
});

describe("version stamp", () => {
  const chunk =
    'const f="0.9.0";jsx("div",{"data-snui-root":"","data-snui-version":"0.9.0"});"0.9.0"===o.getAttribute("data-snui-version")';

  it("finds every stamped version", () => {
    expect([...findVersionStamps(chunk)]).toEqual(["0.9.0"]);
    expect([
      ...findVersionStamps('[data-snui-version="0.8.2"] .snui-button'),
    ]).toEqual(["0.8.2"]);
    expect([
      ...findVersionStamps('[data-snui-version=\\"0.8.2\\"] .snui-button'),
    ]).toEqual(["0.8.2"]);
    expect([
      ...findVersionStamps(
        'jsx(`div`,{"data-snui-version":`0.9.0`});`0.9.0`===o.getAttribute(`data-snui-version`)',
      ),
    ]).toEqual(["0.9.0"]);
  });

  it("reads the stamps a minifier wrote with backticks", () => {
    const backticks =
      'n("div",{"data-snui-version":`0.9.0`}),`0.9.0`===e.getAttribute(`data-snui-version`)';
    expect([...findVersionStamps(backticks)]).toEqual(["0.9.0"]);
    expect([
      ...findVersionStamps("`0.8.2`===e.getAttribute(`data-snui-version`)"),
    ]).toEqual(["0.8.2"]);
    const hoisted = 'const f=`0.9.0`;jsx(`div`,{"data-snui-version":f})';
    expect(() => assertVersionStamp([hoisted], "0.9.0")).not.toThrow();
    expect(() => assertVersionStamp([hoisted], "0.8.2")).toThrow(
      'no "0.8.2" literal beside it',
    );
  });

  it("accepts a remote stamped with exactly the installed version", () => {
    expect(() =>
      assertVersionStamp(["/* remoteEntry */", chunk], "0.9.0"),
    ).not.toThrow();
  });

  it("rejects a remote without the library, with another version, or with two versions", () => {
    expect(() => assertVersionStamp(["nothing here"], "0.9.0")).toThrow(
      "does not contain data-snui-version",
    );
    expect(() => assertVersionStamp([chunk], "0.8.2")).toThrow(
      "stamps data-snui-version with 0.9.0; expected exactly 0.8.2.",
    );
    expect(() =>
      assertVersionStamp([chunk, '"data-snui-version":"0.8.2"'], "0.9.0"),
    ).toThrow(
      "stamps data-snui-version with 0.9.0, 0.8.2; expected exactly 0.9.0.",
    );
  });

  it("falls back to the bare literal when the minifier kept the version in a constant", () => {
    const hoisted = `const f="0.9.0",v="snui-root",b=\`.\${v}[data-snui-version="\${f}"]\`;jsx("div",{"data-snui-version":f})`;
    expect(() => assertVersionStamp([hoisted], "0.9.0")).not.toThrow();
    expect(() => assertVersionStamp([hoisted], "0.8.2")).toThrow(
      'carries data-snui-version but no "0.8.2" literal beside it',
    );
  });
});

describe("React runtime markers", () => {
  it("rejects each marker and passes clean output", () => {
    expect(() => assertNoReactRuntime("clean bundle")).not.toThrow();
    for (const marker of REACT_RUNTIME_MARKERS) {
      expect(() => assertNoReactRuntime(`x${marker}y`, "The chunk")).toThrow(
        `The chunk bundled a React runtime marker: ${marker}.`,
      );
    }
  });
});

describe("host harness marker", () => {
  it("is the marker the harness source carries", () => {
    expect(HOST_HARNESS_MARKER).toBe(HARNESS_SOURCE_MARKER);
  });

  it("names the file that bundled the harness and passes clean files", () => {
    expect(() =>
      assertNoHostHarness([{ name: "main.js", source: "clean" }]),
    ).not.toThrow();
    expect(() =>
      assertNoHostHarness([
        { name: "main.js", source: `x"${HOST_HARNESS_MARKER}"y` },
      ]),
    ).toThrow(
      "The built remote bundled signalk-nearlcrews-ui/host-harness: main.js contains data-snui-host-harness.",
    );
  });
});

describe("development JSX runtime markers", () => {
  it("names the file that carries a development runtime and passes clean files", () => {
    expect(() =>
      assertProductionJsxRuntime([
        { name: "remoteEntry.js", source: 'jsx("div")' },
      ]),
    ).not.toThrow();
    for (const marker of DEVELOPMENT_JSX_MARKERS) {
      expect(() =>
        assertProductionJsxRuntime(
          [
            { name: "remoteEntry.js", source: "clean" },
            { name: "main.chunk.js", source: `x${marker}y` },
          ],
          "The fixture",
        ),
      ).toThrow(
        `The fixture uses the React development JSX runtime: main.chunk.js contains ${marker}.`,
      );
    }
  });
});

describe("consumed shares", () => {
  it("reads the shares a remote entry consumes with their encoded ranges", () => {
    expect([...findConsumedShares(REMOTE_ENTRY)]).toEqual([
      ["react", "[1,19,2,0]"],
      ["react-dom", "[1,19,2,0]"],
    ]);
    expect([
      ...findConsumedShares(
        'loadSingletonVersionCheck("default", "react", false, [1, 19, 2, 0])',
      ),
    ]).toEqual([["react", "[1,19,2,0]"]]);
    expect([
      ...findConsumedShares(
        "y={90:()=>b(`default`,`react`,!1,[1,19,2,0]),91:()=>b(`default`,`react-dom`,!1,[1,19,2,0])}",
      ),
    ]).toEqual([
      ["react", "[1,19,2,0]"],
      ["react-dom", "[1,19,2,0]"],
    ]);
  });

  it("encodes caret ranges without Webpack and defers to Webpack when present", () => {
    expect(encodeRequiredVersion("^19.2.0")).toBe("[1,19,2,0]");
    expect(() => encodeRequiredVersion(">=19.2.0 <20.0.0")).toThrow(
      "only caret ranges such as ^19.2.0 are understood",
    );
    expect(encodeRequiredVersion("^19.2.0", () => [9, 9])).toBe("[9,9]");
  });

  it("accepts a remote that consumes exactly the published map", () => {
    expect(() => assertConsumedShares(REMOTE_ENTRY, shared)).not.toThrow();
  });

  it("rejects a missing, extra, or differently versioned share", () => {
    expect(() =>
      assertConsumedShares('s("default","react",!1,[1,19,2,0])', shared),
    ).toThrow(
      "consumes host shares react; the published share map is react, react-dom.",
    );
    expect(() =>
      assertConsumedShares(
        `${REMOTE_ENTRY},92:()=>s("default","react-aria",!1,[1,3,51,0])`,
        shared,
      ),
    ).toThrow("consumes host shares react, react-aria, react-dom");
    expect(() =>
      assertConsumedShares(
        's("default","react",!1,[1,19,0,0]),s("default","react-dom",!1,[1,19,2,0])',
        shared,
      ),
    ).toThrow(
      "requires react as [1,19,0,0]; the published share map requires ^19.2.0 ([1,19,2,0]).",
    );
  });
});

describe("configured shares", () => {
  it("accepts a configuration that spreads the published map", () => {
    expect(() => assertConfiguredShares({ ...shared }, shared)).not.toThrow();
  });

  it("rejects a strict, non-singleton, fallback, or extra share", () => {
    expect(() => assertConfiguredShares(undefined, shared)).toThrow(
      "has no ModuleFederationPlugin shared option",
    );
    expect(() =>
      assertConfiguredShares(
        { ...shared, react: { ...shared.react, strictVersion: true } },
        shared,
      ),
    ).toThrow("Spread `shared` from signalk-nearlcrews-ui/federation");
    expect(() =>
      assertConfiguredShares(
        { ...shared, react: { ...shared.react, import: undefined } },
        shared,
      ),
    ).toThrow("shares react as");
    expect(() =>
      assertConfiguredShares({ ...shared, "react-aria": shared.react }, shared),
    ).toThrow(
      "shares react, react-aria, react-dom; the published share map is react, react-dom.",
    );
  });
});

describe("size baseline", () => {
  const baseline = {
    gzipBytes: 1000,
    maximumIncreasePercent: 5,
    approvedCeilingGzipBytes: 1200,
  };

  it("sums gzip sizes", () => {
    const buffers = [Buffer.from("a".repeat(500)), Buffer.from("b".repeat(50))];
    expect(gzipBytesOf(buffers)).toBe(
      gzipSync(buffers[0], { level: 9 }).byteLength +
        gzipSync(buffers[1], { level: 9 }).byteLength,
    );
  });

  it("passes within the growth allowance and within the approved ceiling", () => {
    expect(assertSizeBaseline(1050, baseline)).toBe(
      "1050 gzip bytes, within 5% of the 1000-byte baseline",
    );
    expect(assertSizeBaseline(1150, baseline)).toBe(
      "1150 gzip bytes, 15.0% above the 1000-byte baseline and within the approved 1200-byte ceiling",
    );
  });

  it("fails above the ceiling, or above the allowance with no ceiling", () => {
    expect(() => assertSizeBaseline(1201, baseline)).toThrow(
      "1201 gzip bytes, 20.1% above the 1000-byte baseline and over the approved 1200-byte ceiling.",
    );
    expect(() =>
      assertSizeBaseline(1100, { gzipBytes: 1000, maximumIncreasePercent: 5 }),
    ).toThrow("over the 5% limit, with no approved ceiling.");
    expect(() => assertSizeBaseline(1, { gzipBytes: "1000" })).toThrow(
      "needs a positive integer gzipBytes",
    );
  });

  it.each([
    ["zero gzipBytes", { gzipBytes: 0, maximumIncreasePercent: 5 }],
    ["negative gzipBytes", { gzipBytes: -10, maximumIncreasePercent: 5 }],
    ["a negative allowance", { gzipBytes: 1000, maximumIncreasePercent: -1 }],
    ["a missing allowance", { gzipBytes: 1000 }],
  ])("rejects %s before it divides by the baseline", (_case, rejected) => {
    expect(() => assertSizeBaseline(100, rejected)).toThrow(
      "The size baseline needs",
    );
  });

  it("accepts a zero allowance, which pins the baseline exactly", () => {
    expect(
      assertSizeBaseline(1000, { gzipBytes: 1000, maximumIncreasePercent: 0 }),
    ).toBe("1000 gzip bytes, within 0% of the 1000-byte baseline");
  });
});

describe("loading Webpack's range encoder", () => {
  const SHARING = "webpack/lib/sharing/semver.js";
  const UTIL = "webpack/lib/util/semver.js";

  /** A require function that serves `modules` and throws for anything else. */
  function loaderFor(modules) {
    const requested = [];
    const load = (specifier) => {
      requested.push(specifier);
      if (specifier in modules) return modules[specifier];
      throw new Error("Cannot find module");
    };
    return { load, requested };
  }

  it("loads the encoder from lib/sharing, where Webpack 5.112 keeps it", () => {
    const parseRange = () => [];
    const { load, requested } = loaderFor({ [SHARING]: { parseRange } });

    expect(loadWebpackParseRange(load, "Needed to encode ranges.")).toBe(
      parseRange,
    );
    expect(requested).toEqual([SHARING]);
  });

  it("falls back to lib/util for Webpack 5.111 and earlier", () => {
    const parseRange = () => [];
    const { load, requested } = loaderFor({ [UTIL]: { parseRange } });

    expect(loadWebpackParseRange(load, "Needed to encode ranges.")).toBe(
      parseRange,
    );
    expect(requested).toEqual([SHARING, UTIL]);
  });

  it("passes over a module at a known path that has no encoder", () => {
    const parseRange = () => [];
    const { load } = loaderFor({
      [SHARING]: {},
      [UTIL]: { parseRange },
    });

    expect(loadWebpackParseRange(load, "Needed to encode ranges.")).toBe(
      parseRange,
    );
  });

  it("names every location, each cause, and the purpose when none loads", () => {
    const { load } = loaderFor({ [UTIL]: { parseRange: "not a function" } });

    expect(() =>
      loadWebpackParseRange(load, "Needed to encode ranges."),
    ).toThrow(
      `Webpack's range encoder was not found. ${SHARING} could not be loaded: Cannot find module; ${UTIL} has no parseRange function. Needed to encode ranges.`,
    );
  });
});
