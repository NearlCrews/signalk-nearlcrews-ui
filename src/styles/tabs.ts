import {
  BLOCKED_SELECTOR,
  DISABLED_DECLARATIONS,
  FOCUS_RING_WIDTH,
  FORCED_COLORS_HIGHLIGHT_DECLARATIONS,
  INSET_FOCUS_RING_OFFSET,
  NARROW_PANEL_QUERY,
} from "./fragments.js";
import type { StyleModule } from "./install.js";
import { scopeStyles } from "./scope.js";

/**
 * A live, unselected tab under the pointer, which the hover and forced-colors
 * rules both paint. A tab held through aria-disabled stays focusable but
 * answers no press, so it is left out with a disabled one; the one `:not()`
 * weighs what `:not(:disabled)` did.
 */
const UNSELECTED_TAB_HOVER = `.snui-tab:not(${BLOCKED_SELECTOR}):not([aria-selected="true"]):hover`;

/*
 * The values the two orientations share, named once because a narrow panel
 * sends a vertical set back to the horizontal arrangement: the rule line under
 * or beside the tablist, the selection bar with the overlap that seats it on
 * that line, the radius of a tab that stands on the line, and the gap above
 * the panel.
 */
const TABLIST_RULE_LINE = "1px solid var(--snui-color-border-subtle)";
const TAB_BAR = "2px solid transparent";
const TAB_BAR_OVERLAP = "-1px";
const HORIZONTAL_TAB_RADIUS = "var(--snui-radius-sm) var(--snui-radius-sm) 0 0";
const TABPANEL_LEAD = "var(--snui-space-3)";

/**
 * Tab styles. Installed by `Tabs` through `useOptionalModuleStyles`, so a panel
 * without tabs never injects them.
 */
export const TABS_STYLES: StyleModule = {
  id: "tabs",
  styles: scopeStyles(`
.snui-tabs {
  min-width: 0;
}

.snui-tablist {
  display: flex;
  min-width: 0;
  flex-wrap: wrap;
  gap: var(--snui-space-1);
  border-block-end: ${TABLIST_RULE_LINE};
}

.snui-tabs--vertical .snui-tablist {
  flex-direction: column;
  border-block-end: 0;
  border-inline-end: ${TABLIST_RULE_LINE};
}

/*
 * The target floor belongs to the control in both axes, as it does on a
 * compact button and a segmented option, so a one-character tab stays
 * pressable. The label span keeps its own min-width for truncation.
 */
.snui-tab {
  display: inline-flex;
  min-height: var(--snui-control-min-height);
  min-inline-size: var(--snui-control-min-height);
  align-items: center;
  gap: var(--snui-space-2);
  padding: var(--snui-space-2) var(--snui-space-3);
  border: 0;
  border-block-end: ${TAB_BAR};
  margin-block-end: ${TAB_BAR_OVERLAP};
  border-radius: ${HORIZONTAL_TAB_RADIUS};
  background: transparent;
  color: var(--snui-color-text-muted);
  font: inherit;
  font-weight: var(--snui-font-weight-semibold);
  cursor: pointer;
  overflow-wrap: anywhere;
  transition:
    background-color var(--snui-transition-fast),
    color var(--snui-transition-fast);
}

.snui-tabs--vertical .snui-tab {
  border-block-end: 0;
  border-inline-end: ${TAB_BAR};
  margin-block-end: 0;
  margin-inline-end: ${TAB_BAR_OVERLAP};
  border-start-start-radius: var(--snui-radius-sm);
  border-end-start-radius: var(--snui-radius-sm);
  border-start-end-radius: 0;
  border-end-end-radius: 0;
  text-align: start;
}

/* The selected tab is marked by color and by the bar, never by color alone. */
.snui-tab[aria-selected="true"] {
  border-color: var(--snui-color-accent-fill);
  color: var(--snui-color-text);
}

@media (hover: hover) {
  ${UNSELECTED_TAB_HOVER} {
    background: var(--snui-color-interactive-hover);
    color: var(--snui-color-text);
  }
}

.snui-tab${BLOCKED_SELECTOR} {
${DISABLED_DECLARATIONS}
}

.snui-tab__label {
  min-width: 0;
}

.snui-tab__badge {
  display: inline-flex;
  flex: none;
  align-items: center;
}

.snui-tabpanel {
  min-width: 0;
  padding-block-start: ${TABPANEL_LEAD};
}

.snui-tabs--vertical {
  display: flex;
  gap: var(--snui-space-3);
}

.snui-tabs--vertical .snui-tabpanel {
  flex: 1 1 auto;
  padding-block-start: 0;
}

/*
 * A narrow panel has no room for a tablist beside its panel, so a vertical
 * set falls back to the horizontal arrangement rather than squeezing both
 * columns. Only the presentation changes: the pattern still reports the
 * orientation the consumer asked for, so the arrow keys stay the ones the
 * reader was told about.
 */
${NARROW_PANEL_QUERY} {
  .snui-tabs--vertical {
    display: block;
  }

  .snui-tabs--vertical .snui-tablist {
    flex-direction: row;
    border-block-end: ${TABLIST_RULE_LINE};
    border-inline-end: 0;
  }

  .snui-tabs--vertical .snui-tab {
    border-block-end: ${TAB_BAR};
    border-inline-end: 0;
    margin-block-end: ${TAB_BAR_OVERLAP};
    margin-inline-end: 0;
    border-start-start-radius: var(--snui-radius-sm);
    border-start-end-radius: var(--snui-radius-sm);
    border-end-start-radius: 0;
    border-end-end-radius: 0;
  }

  .snui-tabs--vertical .snui-tabpanel {
    padding-block-start: ${TABPANEL_LEAD};
  }
}

@media (forced-colors: active) {
  .snui-tab[aria-selected="true"] {
    forced-color-adjust: none;
    border-color: Highlight;
    background: Canvas;
    color: CanvasText;
  }

  /*
   * The system ring forced colors rebuilds a tab's focus with is still a
   * focus ring, so it takes the shared width a contrast request raises,
   * inset like the package's other inset rings.
   */
  .snui-tab:focus-visible {
    outline: ${FOCUS_RING_WIDTH} solid CanvasText;
    outline-offset: ${INSET_FOCUS_RING_OFFSET};
  }
}

/*
 * Forced colors flattens the hover fill, which leaves the hovered tab painted
 * exactly like its neighbors. Reconstruct it with a system highlight, as the
 * menu item does, for a pointer that can hover, as the themed fill does, so a
 * tap does not leave the highlight latched.
 */
@media (forced-colors: active) and (hover: hover) {
  ${UNSELECTED_TAB_HOVER} {
${FORCED_COLORS_HIGHLIGHT_DECLARATIONS}
  }
}
`),
};
