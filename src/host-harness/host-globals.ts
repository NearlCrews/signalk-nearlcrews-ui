import * as React from "react";
import * as ReactJSXRuntime from "react/jsx-runtime";
import * as ReactDOM from "react-dom";
import * as ReactDOMClient from "react-dom/client";

import { HOST_HARNESS_MARKER } from "./marker.js";

/**
 * Window global names Signal K Admin `bootstrap.tsx` publishes for ESM remotes
 * built with Vite, Rolldown, or esbuild.
 */
const HOST_GLOBAL_ENTRIES: readonly (readonly [string, unknown])[] = [
  ["__SK_REACT__", React],
  ["__SK_REACT_DOM__", ReactDOM],
  ["__SK_REACT_DOM_CLIENT__", ReactDOMClient],
  ["__SK_REACT_JSX_RUNTIME__", ReactJSXRuntime],
];

/**
 * Installs Signal K Admin's `window.__SK_REACT*__` globals on `target` (default
 * `window`) from the host React packages this test page runs, returning a
 * cleanup function that restores the prior descriptors.
 *
 * Mirrors `packages/server-admin-ui/src/bootstrap.tsx` in signalk-server so an
 * ESM remote that aliases React to the host globals runs in browser tests the
 * same way it runs inside Signal K Admin.
 */
export function installHostReactGlobals(
  target: Record<string, unknown> = window as unknown as Record<
    string,
    unknown
  >,
): () => void {
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [name, value] of HOST_GLOBAL_ENTRIES) {
    previous.set(name, Object.getOwnPropertyDescriptor(target, name));
    Object.defineProperty(target, name, {
      configurable: true,
      value,
      writable: true,
    });
  }
  const previousMarker = Object.getOwnPropertyDescriptor(
    target,
    HOST_HARNESS_MARKER,
  );
  // Non-enumerable marker so the consumer check rejects a production remote
  // that bundled only this helper.
  Object.defineProperty(target, HOST_HARNESS_MARKER, {
    configurable: true,
    value: true,
    writable: true,
  });

  return () => {
    for (const [name, descriptor] of previous) {
      if (descriptor === undefined) {
        Reflect.deleteProperty(target, name);
      } else {
        Object.defineProperty(target, name, descriptor);
      }
    }
    if (previousMarker === undefined) {
      Reflect.deleteProperty(target, HOST_HARNESS_MARKER);
    } else {
      Object.defineProperty(target, HOST_HARNESS_MARKER, previousMarker);
    }
  };
}
