import { afterAll, describe, expect, it } from "vitest";

import { assertSignalKPluginCompliance } from "../../bin/lib/signalk-compliance.mjs";
import { removeTemporaryTrees, temporaryTree } from "./lib/temporary-tree.mjs";

afterAll(removeTemporaryTrees);

describe("Signal K plugin compliance checks", () => {
  it("accepts a compliant Signal K plugin manifest with assets", () => {
    const root = temporaryTree("snui-sk-ok-", {
      "assets/icon.svg": "<svg/>",
      "public/screen.png": "png",
    });
    expect(() =>
      assertSignalKPluginCompliance(
        {
          devDependencies: { react: "^19.2.0" },
          engines: { node: ">=22" },
          keywords: [
            "signalk-node-server-plugin",
            "signalk-plugin-configurator",
          ],
          name: "signalk-demo",
          scripts: { build: "tsc", prepack: "npm run build" },
          signalk: {
            appIcon: "./assets/icon.svg",
            recommends: ["signalk-other"],
            screenshots: ["./screen.png"],
          },
          version: "1.2.3",
        },
        root,
      ),
    ).not.toThrow();
  });

  it("rejects invalid SemVer versions", () => {
    const root = temporaryTree("snui-sk-ver-", {});
    expect(() =>
      assertSignalKPluginCompliance({ version: "1.2" }, root),
    ).toThrow("not valid SemVer");
  });

  it("rejects prohibited lifecycle scripts", () => {
    const root = temporaryTree("snui-sk-scripts-", {});
    for (const script of ["preinstall", "install", "postinstall", "prepare"]) {
      expect(() =>
        assertSignalKPluginCompliance(
          { scripts: { [script]: "echo hi" } },
          root,
        ),
      ).toThrow(`defines a "${script}" lifecycle script`);
    }
  });

  it("rejects bundled App Store plugins in runtime dependencies", () => {
    const root = temporaryTree("snui-sk-bundled-", {
      "node_modules/signalk-peer/package.json": JSON.stringify({
        keywords: ["signalk-node-server-plugin"],
        name: "signalk-peer",
      }),
    });
    expect(() =>
      assertSignalKPluginCompliance(
        {
          dependencies: { "signalk-peer": "^1.0.0" },
          name: "signalk-demo",
        },
        root,
      ),
    ).toThrow("bundles Signal K App Store package signalk-peer");
  });

  it("rejects legacy baconjs (<3) and React (<19) ranges", () => {
    const root = temporaryTree("snui-sk-ranges-", {});
    expect(() =>
      assertSignalKPluginCompliance(
        { dependencies: { baconjs: "^1.0.0" } },
        root,
      ),
    ).toThrow("baconjs");
    expect(() =>
      assertSignalKPluginCompliance(
        { devDependencies: { react: "^18.3.1" } },
        root,
      ),
    ).toThrow("React >= 19");
  });

  it("requires engines.node and valid signalk metadata for App Store packages", () => {
    const root = temporaryTree("snui-sk-meta-", {});
    expect(() =>
      assertSignalKPluginCompliance(
        { keywords: ["signalk-node-server-plugin"], name: "signalk-demo" },
        root,
      ),
    ).toThrow('no "engines.node" field');

    expect(() =>
      assertSignalKPluginCompliance(
        {
          engines: { node: ">=22" },
          keywords: ["signalk-node-server-plugin"],
          name: "signalk-demo",
          signalk: { recommends: ["signalk-demo"] },
        },
        root,
      ),
    ).toThrow("must not reference the package itself");

    expect(() =>
      assertSignalKPluginCompliance(
        {
          engines: { node: ">=22" },
          keywords: ["signalk-node-server-plugin"],
          name: "signalk-demo",
          signalk: { appIcon: "./missing.svg" },
        },
        root,
      ),
    ).toThrow("does not resolve to a file");
  });
});
