import {
  type AriaAttributes,
  type ComponentProps,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
  type RefAttributes,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import { DialogTrigger, Pressable } from "react-aria-components/Popover";
import { POPOVER_STYLES, POPOVER_WIDTH_PROPERTY } from "../styles/popover.js";
import { useModuleStyles } from "../styles/use-module-styles.js";
import { resolveAriaDisabled } from "../utils/activation.js";
import { classNames } from "../utils/class-names.js";
import { packageError } from "../utils/errors.js";
import { SectionOutlineReset } from "../utils/heading-level.js";
import { hasText } from "../utils/labels.js";
import { definedProps } from "../utils/props.js";
import {
  type OverlayOpenState,
  type OverlayPlacement,
  overlayOpenProps,
} from "./overlay-placement.js";
import { OverlayPopover } from "./overlay-popover.js";

export interface PopoverProps
  extends RefAttributes<HTMLDivElement>,
    OverlayOpenState {
  /**
   * Names the popover surface, which carries `role="dialog"`. Without this or
   * `aria-labelledby` the surface takes its trigger's name. react-aria
   * forwards the two to the surface and drops every other ARIA attribute, so
   * a description is referenced from content inside the popover rather than
   * passed here.
   */
  readonly "aria-label"?: AriaAttributes["aria-label"] | undefined;
  /**
   * Names the popover surface from a heading elsewhere in the panel. It wins
   * over `aria-label` when both are given.
   */
  readonly "aria-labelledby"?: AriaAttributes["aria-labelledby"] | undefined;
  readonly children: ReactNode;
  readonly className?: string | undefined;
  /** DOM id of the popover surface, for `aria-controls` from the panel. */
  readonly id?: string | undefined;
  readonly placement?: OverlayPlacement | undefined;
  /** Merged with the layer and width the component sets for itself. */
  readonly style?: CSSProperties | undefined;
  /**
   * Rendered as the popover trigger. Prefer a library Button. A custom
   * trigger must render a semantic interactive element, forward its ref to
   * that element, and spread every injected event and ARIA prop onto it.
   */
  readonly trigger: ReactElement;
  /**
   * Width as a CSS length string, such as `"18rem"`, `"240px"`, or
   * `"var(--snui-content-width-standard)"`; `"auto"` (the default) sizes to
   * the content.
   */
  readonly width?: PopoverWidth | undefined;
}

/**
 * A CSS length string, or `"auto"` to size to the content. A pixel width is
 * written with its unit, `"240px"`.
 *
 * `"auto"` is spelled out so an editor suggests it; `string & {}` keeps every
 * other length accepted, which a bare `"auto" | string` would collapse away.
 */
export type PopoverWidth = "auto" | (string & {});

const INTERACTIVE_ROLES = new Set([
  "application",
  "button",
  "checkbox",
  "combobox",
  "gridcell",
  "link",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "radio",
  "searchbox",
  "slider",
  "spinbutton",
  "switch",
  "tab",
  "textbox",
  "treeitem",
]);

/**
 * Elements interactive by their tag alone. An input, a link, and a summary
 * count only in some states, so they are judged one by one below.
 */
const INTERACTIVE_ELEMENTS = new Set(["button", "select", "textarea"]);

function isSemanticInteractiveElement(element: HTMLElement): boolean {
  const role = element.getAttribute("role")?.trim();
  if (role !== undefined && INTERACTIVE_ROLES.has(role)) return true;
  if (INTERACTIVE_ELEMENTS.has(element.localName)) return true;
  if (element.localName === "input") {
    return (element as HTMLInputElement).type !== "hidden";
  }
  if (element.localName === "a" || element.localName === "area") {
    return element.hasAttribute("href");
  }
  if (element.localName === "summary") {
    const parent = element.parentElement;
    return (
      parent?.localName === "details" && parent.firstElementChild === element
    );
  }
  return false;
}

function isTriggerBlocked(trigger: ReactElement): boolean {
  const triggerProps = trigger.props as Record<string, unknown> | null;
  if (triggerProps === null || typeof triggerProps !== "object") return false;
  return (
    triggerProps.disabled === true ||
    triggerProps.loading === true ||
    resolveAriaDisabled(
      triggerProps.ariaDisabled as boolean | undefined,
      triggerProps["aria-disabled"] as AriaAttributes["aria-disabled"],
    )
  );
}

export function Popover({
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  children,
  className,
  defaultOpen,
  id,
  onOpenChange,
  open,
  placement = "bottom",
  ref,
  style,
  trigger,
  width = "auto",
}: PopoverProps): React.JSX.Element {
  const triggerRef = useRef<HTMLElement | null>(null);
  const validatedTrigger = useRef<HTMLElement | null>(null);
  const portalReady = useModuleStyles(POPOVER_STYLES, "Popover") !== null;

  // Revalidated after every commit rather than once, because `trigger` can
  // render a different element without this component's props changing, and
  // skipped while that element is the one already checked.
  useLayoutEffect(() => {
    const triggerElement = triggerRef.current;
    if (triggerElement === null) {
      throw packageError(
        "Popover trigger must forward its ref to a semantic interactive element.",
      );
    }
    if (triggerElement === validatedTrigger.current) return;
    if (!isSemanticInteractiveElement(triggerElement)) {
      throw packageError(
        "Popover trigger must render a semantic interactive element or an element with an interactive ARIA role.",
      );
    }
    // A trigger the keyboard cannot reach opens a popover nobody can open.
    // react-aria gives its child a tabindex of 0, so a negative one is the
    // child overriding it rather than an element that was never focusable.
    if (triggerElement.tabIndex < 0) {
      throw packageError(
        "Popover trigger must be focusable: remove the negative tabIndex, or spread the injected props onto the element.",
      );
    }
    validatedTrigger.current = triggerElement;
  });

  const surfaceStyle = useMemo<CSSProperties>(
    () => ({
      ...style,
      ...definedProps({
        [POPOVER_WIDTH_PROPERTY]: width === "auto" ? undefined : width,
      }),
    }),
    [style, width],
  );

  const triggerBlocked = isTriggerBlocked(trigger);

  return (
    <DialogTrigger {...overlayOpenProps({ open, defaultOpen, onOpenChange })}>
      {/*
       * Pressable's types only admit host elements, but its runtime contract
       * is a child that forwards injected props and ref, which the library
       * Button satisfies.
       */}
      <Pressable isDisabled={triggerBlocked} ref={triggerRef}>
        {trigger as unknown as ComponentProps<typeof Pressable>["children"]}
      </Pressable>
      <OverlayPopover
        ref={ref}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        clearContextLabelledBy={
          ariaLabelledBy === undefined && hasText(ariaLabel)
        }
        className={classNames("snui-popover", className)}
        id={id}
        placement={placement}
        ready={portalReady}
        style={surfaceStyle}
      >
        {/*
          Portaled to the panel root, but React context still hands the
          popover the outline of the section it was opened from, so its
          content starts from a clean slate.
        */}
        <SectionOutlineReset>{children}</SectionOutlineReset>
      </OverlayPopover>
    </DialogTrigger>
  );
}
