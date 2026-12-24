import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, type ReactElement, useState } from "react";
import { describe, expect, it, vi } from "vitest";

import {
  applyCheckboxGroupValue,
  toCheckboxGroupValue,
} from "../../src/components/CheckboxGroup.js";
import { CheckboxGroup } from "../../src/composites.js";
import { formOf, loggedMessages, panel, renderInPanel } from "../helpers.js";

const LAYERS = [
  { label: "Depth areas", value: "depth" },
  { label: "Buoys", value: "buoys" },
  { label: "Lights", value: "lights" },
] as const;

describe("CheckboxGroup selection", () => {
  it("renders a named group of checkboxes and carries the selection into form data", async () => {
    const user = userEvent.setup();
    renderInPanel(
      <form>
        <CheckboxGroup
          legend="Import layers"
          name="layers"
          options={LAYERS}
          defaultValue={["buoys"]}
        />
      </form>,
    );

    const group = screen.getByRole("group", { name: "Import layers" });
    expect(group.tagName).toBe("FIELDSET");
    const buoys = screen.getByRole("checkbox", { name: "Buoys" });
    expect(buoys).toBeChecked();
    expect(new FormData(formOf(buoys)).getAll("layers")).toEqual(["buoys"]);

    await user.click(screen.getByRole("checkbox", { name: "Lights" }));
    expect(new FormData(formOf(buoys)).getAll("layers")).toEqual([
      "buoys",
      "lights",
    ]);
  });

  it("reports the selected values in option order", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderInPanel(
      <CheckboxGroup
        legend="Import layers"
        options={LAYERS}
        onValueChange={onValueChange}
      />,
    );

    await user.click(screen.getByRole("checkbox", { name: "Lights" }));
    await user.click(screen.getByRole("checkbox", { name: "Depth areas" }));
    expect(onValueChange).toHaveBeenLastCalledWith(["depth", "lights"]);

    await user.click(screen.getByRole("checkbox", { name: "Lights" }));
    expect(onValueChange).toHaveBeenLastCalledWith(["depth"]);
  });

  it("keeps a controlled selection until the parent updates it", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderInPanel(
      <CheckboxGroup
        legend="Import layers"
        options={LAYERS}
        value={["depth"]}
        onValueChange={onValueChange}
      />,
    );

    const buoys = screen.getByRole("checkbox", { name: "Buoys" });
    await user.click(buoys);
    expect(onValueChange).toHaveBeenCalledWith(["depth", "buoys"]);
    expect(buoys).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Depth areas" })).toBeChecked();
  });

  it("rejects an empty option list and duplicate values", () => {
    expect(() =>
      render(<CheckboxGroup legend="Import layers" options={[]} />),
    ).toThrow(
      "signalk-nearlcrews-ui: CheckboxGroup requires at least one option.",
    );
    expect(() =>
      render(
        <CheckboxGroup
          legend="Import layers"
          options={[
            { label: "Buoys", value: "buoys" },
            { label: "Beacons", value: "buoys" },
          ]}
        />,
      ),
    ).toThrow(
      'signalk-nearlcrews-ui: CheckboxGroup option values must be unique; received duplicate value "buoys".',
    );
  });

  it("forwards the ref, native attributes, and disabled state to the fieldset", () => {
    const ref = createRef<HTMLFieldSetElement>();
    renderInPanel(
      <CheckboxGroup
        ref={ref}
        legend="Import layers"
        options={LAYERS}
        data-testid="layers"
        disabled
      />,
    );

    const group = screen.getByTestId("layers");
    expect(ref.current).toBe(group);
    expect(group).toHaveClass("snui-field-group", "snui-checkbox-group");
    expect(screen.getByRole("checkbox", { name: "Buoys" })).toBeDisabled();
  });

  it("lays options out as a grid by default and stacks on request", () => {
    const { container, rerender } = renderInPanel(
      <CheckboxGroup legend="Import layers" options={LAYERS}>
        <p>Scale bands</p>
      </CheckboxGroup>,
    );

    expect(
      container.querySelector(".snui-checkbox-group__options--grid"),
    ).not.toBeNull();
    // Extra controls render above the options, inside the group.
    const content = container.querySelector(".snui-field-group__content");
    expect(content?.firstElementChild).toHaveTextContent("Scale bands");

    rerender(
      panel(
        <CheckboxGroup
          legend="Import layers"
          options={LAYERS}
          layout="stack"
        />,
      ),
    );
    expect(
      container.querySelector(".snui-checkbox-group__options--stack"),
    ).not.toBeNull();
  });
});

describe("CheckboxGroup naming", () => {
  it("names the group from label first, the way FieldGroup does", () => {
    renderInPanel(
      <>
        <CheckboxGroup label="Sources" legend="Ignored" options={LAYERS} />
        <CheckboxGroup legend="Providers" options={LAYERS} />
        <CheckboxGroup label="Layers" options={LAYERS} />
      </>,
    );

    // Both are fieldset groups, so the two spellings resolve by one rule.
    expect(screen.getByRole("group", { name: "Sources" })).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Ignored" })).toBeNull();
    expect(screen.getByRole("group", { name: "Providers" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Layers" })).toBeTruthy();
  });
});

describe("CheckboxGroup select all", () => {
  function Group(): ReactElement {
    const [value, setValue] = useState<readonly string[]>(["buoys"]);
    return (
      <CheckboxGroup
        legend="Import layers"
        selectAllLabel="All layers"
        options={[
          ...LAYERS,
          { label: "Restricted areas", value: "restricted", disabled: true },
        ]}
        value={value}
        onValueChange={setValue}
      />
    );
  }

  it("shows a tri-state control that completes, then clears, the enabled options", async () => {
    const user = userEvent.setup();
    renderInPanel(<Group />);

    const all = screen.getByRole("checkbox", { name: "All layers" });
    expect(all).toBePartiallyChecked();
    expect(all).not.toBeChecked();

    await user.click(all);
    expect(all).toBeChecked();
    expect(all).not.toBePartiallyChecked();
    for (const option of LAYERS) {
      expect(
        screen.getByRole("checkbox", { name: option.label }),
      ).toBeChecked();
    }
    // A disabled option is left alone.
    expect(
      screen.getByRole("checkbox", { name: "Restricted areas" }),
    ).not.toBeChecked();

    await user.click(all);
    expect(all).not.toBeChecked();
    expect(all).not.toBePartiallyChecked();
    for (const option of LAYERS) {
      expect(
        screen.getByRole("checkbox", { name: option.label }),
      ).not.toBeChecked();
    }
  });

  it("blocks the select-all box when every option is disabled", async () => {
    // A parent toggle that disables the whole group is an ordinary panel
    // state, and a select-all that looked live there would toggle nothing.
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderInPanel(
      <CheckboxGroup
        legend="Import layers"
        selectAllLabel="All layers"
        options={LAYERS.map((option) => ({ ...option, disabled: true }))}
        onValueChange={onValueChange}
      />,
    );

    const all = screen.getByRole("checkbox", { name: "All layers" });
    // The box keeps its tab stop, because disabling the box the user is
    // standing on destroys their focus.
    expect(all).toHaveAttribute("aria-disabled", "true");
    expect(all).toBeEnabled();
    expect(all).not.toBeChecked();
    expect(all).not.toBePartiallyChecked();

    await user.click(all);
    expect(onValueChange).not.toHaveBeenCalled();
    expect(all).not.toBeChecked();
  });

  it("renders the select-all control in the legend row beside consumer actions", () => {
    const { container } = renderInPanel(
      <CheckboxGroup
        legend="Import layers"
        selectAllLabel="All layers"
        actions={<button type="button">Reset</button>}
        options={LAYERS}
      />,
    );

    const actions = container.querySelector(".snui-field-group__actions");
    expect(actions).toContainElement(
      screen.getByRole("checkbox", { name: "All layers" }),
    );
    expect(actions).toContainElement(
      screen.getByRole("button", { name: "Reset" }),
    );
  });
});

describe("CheckboxGroup empty warning", () => {
  it("mounts a polite region first and fills it only while nothing is selected", async () => {
    const user = userEvent.setup();
    renderInPanel(
      <CheckboxGroup
        legend="Import layers"
        options={LAYERS}
        defaultValue={["buoys"]}
        emptyWarning="Nothing will be imported."
      />,
    );

    const region = screen.getByRole("status");
    expect(region).toHaveClass("snui-checkbox-group__warning");
    expect(region).not.toHaveAttribute("aria-live");
    expect(region).toBeEmptyDOMElement();
    const group = screen.getByRole("group", { name: "Import layers" });
    expect(group).not.toHaveAttribute("aria-describedby");

    await user.click(screen.getByRole("checkbox", { name: "Buoys" }));
    expect(region).toHaveTextContent("Nothing will be imported.");
    // The warning carries the tone shape and label, not color alone.
    expect(region.querySelector(".snui-status--warning")).not.toBeNull();
    expect(group).toHaveAccessibleDescription(
      /^Warning\.? ?Nothing will be imported\.$/,
    );

    await user.click(screen.getByRole("checkbox", { name: "Lights" }));
    expect(region).toBeEmptyDOMElement();
    expect(group).not.toHaveAttribute("aria-describedby");
  });

  it("keeps a consumer description beside the warning it adds", async () => {
    const user = userEvent.setup();
    renderInPanel(
      <>
        <p id="layers-hint">Layers are imported on save.</p>
        <CheckboxGroup
          legend="Import layers"
          aria-describedby="layers-hint"
          options={LAYERS}
          defaultValue={["buoys"]}
          emptyWarning="Nothing will be imported."
        />
      </>,
    );

    const group = screen.getByRole("group", { name: "Import layers" });
    expect(group).toHaveAttribute("aria-describedby", "layers-hint");

    await user.click(screen.getByRole("checkbox", { name: "Buoys" }));
    // The warning is the group's own text, so it reads first.
    expect(group).toHaveAttribute(
      "aria-describedby",
      `${screen.getByRole("status").id} layers-hint`,
    );
  });

  it("reads its own text before the ids the caller adds", async () => {
    const user = userEvent.setup();
    renderInPanel(
      <>
        <p id="layers-hint">Layers are imported on save.</p>
        <p id="layers-scope">Imports cover the active chart only.</p>
        <CheckboxGroup
          legend="Import layers"
          description="Choose the layers to bring in."
          error="Check the chart source."
          aria-describedby="layers-hint"
          groupDescribedBy="layers-scope"
          options={LAYERS}
          defaultValue={["buoys"]}
          emptyWarning="Nothing will be imported."
        />
      </>,
    );

    await user.click(screen.getByRole("checkbox", { name: "Buoys" }));
    expect(
      screen.getByRole("group", { name: "Import layers" }),
    ).toHaveAccessibleDescription(
      "Choose the layers to bring in. Error. Check the chart source. Warning. Nothing will be imported. Layers are imported on save. Imports cover the active chart only.",
    );
  });

  it("renders no warning region when none is configured", () => {
    renderInPanel(<CheckboxGroup legend="Import layers" options={LAYERS} />);

    expect(screen.queryByRole("status")).toBeNull();
  });

  it("announces the warning assertively on request", () => {
    renderInPanel(
      <CheckboxGroup
        legend="Import layers"
        options={LAYERS}
        emptyWarning="Nothing will be imported."
        emptyWarningLive="assertive"
      />,
    );

    // A blocking empty selection on a safety-relevant panel interrupts.
    const region = screen.getByRole("alert");
    expect(region).toHaveClass("snui-checkbox-group__warning");
    expect(region).toHaveTextContent("Nothing will be imported.");
  });
});

describe("CheckboxGroup form reset", () => {
  it("returns an uncontrolled selection to its default", async () => {
    const user = userEvent.setup();
    renderInPanel(
      <form>
        <CheckboxGroup
          legend="Import layers"
          name="layers"
          options={LAYERS}
          defaultValue={["buoys"]}
        />
        <button type="reset">Reset</button>
      </form>,
    );

    const buoys = screen.getByRole("checkbox", { name: "Buoys" });
    await user.click(screen.getByRole("checkbox", { name: "Lights" }));
    expect(new FormData(formOf(buoys)).getAll("layers")).toEqual([
      "buoys",
      "lights",
    ]);

    await user.click(screen.getByRole("button", { name: "Reset" }));
    // Every other choice control in the package restores its default here, so
    // a group that kept the edited selection would submit what the operator
    // just discarded.
    expect(buoys).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Lights" })).not.toBeChecked();
    expect(new FormData(formOf(buoys)).getAll("layers")).toEqual(["buoys"]);
  });

  it("leaves a controlled selection to its parent", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderInPanel(
      <form>
        <CheckboxGroup
          legend="Import layers"
          name="layers"
          options={LAYERS}
          value={["lights"]}
          onValueChange={onValueChange}
        />
        <button type="reset">Reset</button>
      </form>,
    );

    await user.click(screen.getByRole("button", { name: "Reset" }));
    expect(onValueChange).not.toHaveBeenCalled();
    expect(screen.getByRole("checkbox", { name: "Lights" })).toBeChecked();
  });
});

describe("CheckboxGroup value adapters", () => {
  const FLAGS = { buoys: true, depth: false, lights: true };

  it("reads a record of flags in option order", () => {
    expect(toCheckboxGroupValue(FLAGS, LAYERS)).toEqual(["buoys", "lights"]);
  });

  it("writes every option's key back, cleared ones included", () => {
    expect(applyCheckboxGroupValue(["lights"], LAYERS)).toEqual({
      buoys: false,
      depth: false,
      lights: true,
    });
  });
});

describe("CheckboxGroup option description", () => {
  it("describes an option with its description", () => {
    renderInPanel(
      <CheckboxGroup
        legend="Import layers"
        options={[
          {
            label: "Depth areas",
            value: "depth",
            description: "Contours and soundings.",
          },
          { label: "Buoys", value: "buoys" },
        ]}
      />,
    );

    expect(
      screen.getByRole("checkbox", { name: "Depth areas" }),
    ).toHaveAccessibleDescription("Contours and soundings.");
    expect(
      screen.getByRole("checkbox", { name: "Buoys" }),
    ).not.toHaveAccessibleDescription();
  });
});

describe("CheckboxGroup blocked options", () => {
  const OPTIONS = [
    { label: "Primary", value: "primary", ariaDisabled: true },
    { label: "Backup", value: "backup" },
  ] as const;

  it("keeps a blocked option focusable and out of select-all's reach", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderInPanel(
      <CheckboxGroup
        legend="Providers"
        options={OPTIONS}
        value={["primary"]}
        selectAllLabel="Select all"
        onValueChange={onValueChange}
      />,
    );

    const primary = screen.getByRole("checkbox", { name: "Primary" });
    // The last remaining provider: real, checked, reachable, and unchangeable.
    expect(primary).toHaveAttribute("aria-disabled", "true");
    expect(primary).toBeEnabled();
    expect(primary).toBeChecked();

    await user.click(primary);
    expect(onValueChange).not.toHaveBeenCalled();

    // Select-all completes the options the user could have checked by hand,
    // so it must not reach the one they cannot.
    await user.click(screen.getByRole("checkbox", { name: "Select all" }));
    expect(onValueChange).toHaveBeenCalledExactlyOnceWith([
      "primary",
      "backup",
    ]);
  });

  it("reads an option's reason while it is blocked, drawn when the group asks", () => {
    renderInPanel(
      <CheckboxGroup
        legend="Providers"
        disabledReasonVisibility="visible"
        options={[
          {
            label: "Primary",
            value: "primary",
            ariaDisabled: true,
            disabledReason: "At least one provider stays selected.",
          },
          { label: "Backup", value: "backup" },
        ]}
        value={["primary"]}
      />,
    );

    expect(
      screen.getByRole("checkbox", { name: "Primary" }),
    ).toHaveAccessibleDescription("At least one provider stays selected.");
    expect(
      screen.getByText("At least one provider stays selected."),
    ).toHaveClass("snui-checkbox__reason");
  });

  it("explains a select-all box that has nothing to reach", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const blocked = LAYERS.map((option) => ({ ...option, disabled: true }));
    renderInPanel(
      <>
        <CheckboxGroup
          legend="Import layers"
          selectAllLabel="All layers"
          selectAllDisabledReason="Turn on chart import first."
          options={blocked}
        />
        <CheckboxGroup
          legend="Export layers"
          selectAllLabel="Every export layer"
          options={blocked}
        />
      </>,
    );

    expect(
      screen.getByRole("checkbox", { name: "All layers" }),
    ).toHaveAccessibleDescription("Turn on chart import first.");
    // The group names its own prop rather than the box's.
    expect(loggedMessages(warn)).toEqual([
      'CheckboxGroup select-all box "Every export layer" is blocked because no option can change, but says nothing about why. Pass selectAllDisabledReason.',
    ]);
  });

  it("asks a blocked option with no reason for one, naming the option's own prop", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    renderInPanel(
      <CheckboxGroup
        legend="Standby providers"
        options={[
          { label: "Standby primary", value: "primary", ariaDisabled: true },
          {
            label: "Standby backup",
            value: "backup",
            ariaDisabled: true,
            disabledReason: "Needs a key.",
          },
        ]}
      />,
    );

    // One message, from the group the consumer rendered, rather than the
    // box's own, which names a prop an option cannot take.
    expect(loggedMessages(warn)).toEqual([
      'CheckboxGroup option "Standby primary" is blocked with ariaDisabled but says nothing about why. Pass disabledReason on the option.',
    ]);
  });

  it("counts only the options select-all can reach", () => {
    renderInPanel(
      <CheckboxGroup
        legend="Providers"
        options={OPTIONS}
        value={["backup"]}
        selectAllLabel="Select all"
      />,
    );

    // Every reachable option is selected, so the box reads checked even
    // though the blocked option is not.
    const selectAll = screen.getByRole("checkbox", { name: "Select all" });
    expect(selectAll).toBeChecked();
    expect(selectAll).not.toBePartiallyChecked();
  });
});
