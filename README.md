# Signal K NearlCrews UI

[![npm version](https://img.shields.io/npm/v/signalk-nearlcrews-ui.svg)](https://www.npmjs.com/package/signalk-nearlcrews-ui)
[![npm downloads](https://img.shields.io/npm/dm/signalk-nearlcrews-ui.svg)](https://www.npmjs.com/package/signalk-nearlcrews-ui)
[![CI](https://github.com/NearlCrews/signalk-nearlcrews-ui/actions/workflows/ci.yml/badge.svg)](https://github.com/NearlCrews/signalk-nearlcrews-ui/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](https://github.com/NearlCrews/signalk-nearlcrews-ui/blob/main/LICENSE)
[![node (dev)](https://img.shields.io/badge/node%20%28dev%29-22.22.2%20%7C%2024.15.0%20%7C%2026.0.0-brightgreen.svg)](https://nodejs.org)
[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-FFDD00?logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/nearlcrews)

Build a [Signal K](https://signalk.org/) admin panel with React components
that share a layout, controls, and themes. Your plugin owns its settings,
validation, and save behavior.

## What's new in 0.15.0

- **Show units accessibly.** `UnitText` pairs a reading with a unit and
  gives screen readers the spoken name.
- **Check more panel builds.** `snui-check-consumer` verifies Vite remotes,
  nested assets, and Signal K App Store metadata.
- **Update browser support.** The build now targets ES2023. Check the
  [migration guide](https://github.com/NearlCrews/signalk-nearlcrews-ui/blob/main/docs/migration.md#changes-in-0150)
  before upgrading from `0.14.x`.

[Release notes for 0.15.0](https://github.com/NearlCrews/signalk-nearlcrews-ui/blob/main/CHANGELOG.md#v0150) · [Full changelog](https://github.com/NearlCrews/signalk-nearlcrews-ui/blob/main/CHANGELOG.md)

## Features

- Compose a panel with labeled fields, validation messages, and save controls.
- Add tables, dialogs, and menus that follow the panel theme.
- Test your built panel against the React environment provided by Signal K Admin.

## Screenshots

|                                                          Light                                                           |                                                          Dark                                                          |                                                          Night                                                           |
| :----------------------------------------------------------------------------------------------------------------------: | :--------------------------------------------------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------------------: |
| ![Panel controls in the light theme](https://unpkg.com/signalk-nearlcrews-ui@0.15.0/docs/screenshots/showcase-light.png) | ![Panel controls in the dark theme](https://unpkg.com/signalk-nearlcrews-ui@0.15.0/docs/screenshots/showcase-dark.png) | ![Panel controls in the night theme](https://unpkg.com/signalk-nearlcrews-ui@0.15.0/docs/screenshots/showcase-night.png) |

## Requirements

- For `0.15.x`, use React and React DOM `^19.2.0` from the host. Do not bundle either into your panel.
- Use Chromium or Edge 124+, Firefox 146+, or Safari 17.5+.
- Signal K Admin requires 2.24+ for classic Webpack remotes, 2.25+ for Webpack ESM, or 2.27+ for Vite and other ESM remotes using host globals.

## Installation

Pin the exact version as a development dependency. Your build bundles the library into the panel.

```sh
npm install --save-dev --save-exact signalk-nearlcrews-ui@0.15.0
```

For a local build, use the path to `signalk-nearlcrews-ui-0.15.0.tgz` in place of the package name and version.

## Quick start

Wrap the panel in `PanelShell`. Give each control a `LabeledField`, and
connect `SaveActionBar` to the host's `save` callback.

<details>
<summary>Example panel with a server URL, Save, and Discard</summary>

```tsx
import { useState } from "react";
import {
  LabeledField,
  PanelShell,
  Section,
  TextInput,
  useUnsavedChangesGuard,
} from "signalk-nearlcrews-ui";
import { SaveActionBar } from "signalk-nearlcrews-ui/composites";

interface Configuration {
  serverUrl: string;
}

// The plugin owns its defaults. Signal K Admin passes no configuration for a
// plugin nobody has saved, and {} for a package enabled by default.
const DEFAULT_CONFIGURATION: Configuration = { serverUrl: "" };

interface PluginConfigurationPanelProps {
  configuration?: Partial<Configuration> | undefined;
  save: (configuration: Configuration) => void;
}

export default function PluginConfigurationPanel({
  configuration,
  save,
}: PluginConfigurationPanelProps) {
  const saved = { ...DEFAULT_CONFIGURATION, ...configuration };
  const [serverUrl, setServerUrl] = useState(saved.serverUrl);
  const [saveRequestedAt, setSaveRequestedAt] = useState<number | null>(null);
  const dirty = serverUrl !== saved.serverUrl;
  useUnsavedChangesGuard(dirty);

  return (
    <PanelShell themeToggle="end">
      <Section title="Server">
        <LabeledField label="Server URL" required>
          <TextInput
            type="url"
            value={serverUrl}
            onChange={(event) => setServerUrl(event.currentTarget.value)}
          />
        </LabeledField>
      </Section>
      <SaveActionBar
        dirty={dirty}
        unconfigured={configuration === undefined}
        saveRequestedAt={saveRequestedAt}
        onDiscard={() => setServerUrl(saved.serverUrl)}
        onSave={() => {
          setSaveRequestedAt(Date.now());
          save({ ...saved, serverUrl });
        }}
      />
    </PanelShell>
  );
}
```

</details>

Check your built panel against the host.

```sh
npx snui-check-consumer --root . --remote public/remoteEntry.js --baseline scripts/panel-size-baseline.json --runtime
```

## Documentation

- [Components and entry points](https://github.com/NearlCrews/signalk-nearlcrews-ui/blob/main/docs/api-reference.md)
- [Consumer verification CLI](https://github.com/NearlCrews/signalk-nearlcrews-ui/blob/main/docs/api-reference.md#consumer-verification-cli)
- [Design contract](https://github.com/NearlCrews/signalk-nearlcrews-ui/blob/main/docs/design-contract.md)
- [Migration guide](https://github.com/NearlCrews/signalk-nearlcrews-ui/blob/main/docs/migration.md)
- [Support](https://github.com/NearlCrews/signalk-nearlcrews-ui/blob/main/SUPPORT.md)

## License

[Apache-2.0](https://github.com/NearlCrews/signalk-nearlcrews-ui/blob/main/LICENSE)

## Support

[Report a bug](https://github.com/NearlCrews/signalk-nearlcrews-ui/issues/new?template=bug_report.yml) · [Request a feature](https://github.com/NearlCrews/signalk-nearlcrews-ui/issues/new?template=feature_request.yml) · [Security policy](https://github.com/NearlCrews/signalk-nearlcrews-ui/blob/main/.github/SECURITY.md)
