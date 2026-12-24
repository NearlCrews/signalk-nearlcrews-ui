import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { UnitText } from "../../src/index.js";
import {
  hasUnitContent,
  isNamedUnit,
  renderUnit,
  unitSpokenText,
} from "../../src/utils/unit.js";
import { VISUALLY_HIDDEN_CLASS } from "../../src/version.js";

describe("named unit helpers", () => {
  it("tells a named unit from a node and reads it by name, or by its symbol", () => {
    expect(isNamedUnit({ name: "knots", symbol: "kn" })).toBe(true);
    expect(isNamedUnit("kn")).toBe(false);
    expect(isNamedUnit(<span>kn</span>)).toBe(false);
    expect(isNamedUnit(null)).toBe(false);

    expect(unitSpokenText({ name: " knots ", symbol: "kn" })).toBe("knots");
    // A blank name falls back to the symbol, which is then read as drawn.
    expect(unitSpokenText({ name: " ", symbol: "kn" })).toBe("kn");
    expect(unitSpokenText(12)).toBe("12");
    // A unit drawn through markup of its own is read as the text it renders.
    expect(unitSpokenText(<abbr title="knots">kn</abbr>)).toBe("kn");
    expect(unitSpokenText(<span aria-hidden="true">kn</span>)).toBeUndefined();

    expect(hasUnitContent({ name: "", symbol: "" })).toBe(false);
    expect(hasUnitContent({ name: "knots", symbol: "" })).toBe(true);
    expect(hasUnitContent(" ")).toBe(false);
  });

  it("draws a named unit with no name as its plain symbol", () => {
    expect(renderUnit({ name: " ", symbol: "kn" })).toBe("kn");
  });
});

describe("UnitText", () => {
  it("renders a value paired with a named unit, hiding the symbol and exposing the spoken name", () => {
    render(
      <UnitText
        as="p"
        data-testid="speed"
        size="sm"
        tone="muted"
        unit={{ name: "knots", symbol: "kn" }}
        value={12.4}
      />,
    );

    const node = screen.getByTestId("speed");
    expect(node.tagName).toBe("P");
    expect(node).toHaveClass(
      "snui-text",
      "snui-text--muted",
      "snui-text--size-sm",
    );
    expect(node.querySelector('[aria-hidden="true"]')).toHaveTextContent("kn");
    expect(node.querySelector(`.${VISUALLY_HIDDEN_CLASS}`)).toHaveTextContent(
      "knots",
    );
    expect(node.textContent).toBe("12.4 kn knots");
  });

  it("renders a standalone unit or a plain unit string without a stray leading space", () => {
    const { rerender } = render(
      <UnitText
        data-testid="unit"
        unit={{ name: "nautical miles", symbol: "NM" }}
      />,
    );
    expect(screen.getByTestId("unit").textContent).toBe("NM nautical miles");

    rerender(<UnitText data-testid="unit" unit="Hz" value={0} />);
    expect(screen.getByTestId("unit").textContent).toBe("0 Hz");
  });
});
