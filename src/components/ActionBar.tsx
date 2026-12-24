import {
  type HTMLAttributes,
  type ReactNode,
  type Ref,
  type RefAttributes,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";

import { useComposedRef } from "../hooks/use-node-ref.js";
import { ACTION_BAR_FIXED_PROPERTIES } from "../styles/action-bar-properties.js";
import { classNames } from "../utils/class-names.js";
import { focusedElement } from "../utils/focus.js";
import { hasReactContent, requireContent } from "../utils/react-node.js";
import {
  layoutMatches,
  observePanelViewport,
  readViewportEdges,
  roundedLayoutValue,
} from "../utils/viewport.js";
import { warnOnce } from "../utils/warn-once.js";

export type ActionBarSticky = "bottom" | "top" | "viewport-bottom";

/**
 * `"card"` is the raised bar a panel footer uses. `"toolbar"` is the
 * full-width band a panel header uses: no radius and no shadow, a single
 * bottom border, and the same control sizing, so a panel-wide toolbar does not
 * have to be rebuilt outside the package.
 */
export type ActionBarVariant = "card" | "toolbar";

export interface ActionBarProps
  extends Omit<HTMLAttributes<HTMLDivElement>, "children">,
    RefAttributes<HTMLDivElement> {
  readonly actions: ReactNode;
  /**
   * Free content between the status and the actions, such as a search field or
   * a view switch. It takes whatever width the two fixed slots leave. A
   * toolbar that should be reachable as a landmark carries `role="region"` and
   * an `aria-label` of its own, which pass through to the bar element.
   */
  readonly children?: ReactNode | undefined;
  readonly status?: ReactNode | undefined;
  readonly statusRef?: Ref<HTMLDivElement> | undefined;
  /**
   * Where the bar holds while the panel scrolls. Choose it once per bar:
   * `"viewport-bottom"` measures the viewport through a placement of its
   * own, so a change to or from it mounts a new bar, which loses the focus
   * and state of anything inside the old one.
   */
  readonly sticky?: ActionBarSticky | undefined;
  readonly variant?: ActionBarVariant | undefined;
}

interface ViewportPlacement {
  readonly bottomInset: number;
  readonly docked: boolean;
  readonly height: number;
  readonly left: number;
  readonly viewportBottom: number;
  readonly width: number;
}

/** The focused control, and the scroll offset at which it was last on screen. */
interface VisibleFocus {
  readonly element: HTMLElement;
  readonly scrollOffset: number;
}

const NATURAL_VIEWPORT_PLACEMENT: ViewportPlacement = {
  bottomInset: 0,
  docked: false,
  height: 0,
  left: 0,
  viewportBottom: 0,
  width: 0,
};

/** Writes the four fixed-docking custom properties directly onto the anchor. */
function writeAnchorPlacement(
  anchor: HTMLElement,
  placement: ViewportPlacement,
): void {
  anchor.style.setProperty(
    ACTION_BAR_FIXED_PROPERTIES.bottom,
    `${String(placement.bottomInset)}px`,
  );
  anchor.style.setProperty(
    ACTION_BAR_FIXED_PROPERTIES.height,
    `${String(placement.height)}px`,
  );
  anchor.style.setProperty(
    ACTION_BAR_FIXED_PROPERTIES.left,
    `${String(placement.left)}px`,
  );
  anchor.style.setProperty(
    ACTION_BAR_FIXED_PROPERTIES.width,
    `${String(placement.width)}px`,
  );
}

/**
 * Upper bound on the measurements one settling pass may take. A settling
 * docking change costs one recheck for the class React commits and one for the
 * anchor geometry that class changes, so four leaves headroom above a
 * legitimate settle. The bound is also even, which matters for a geometry that
 * never settles because docking undoes its own condition: an alternating pair
 * of placements then ends every pass on the same one of the two, so the bar's
 * box is identical from frame to frame instead of moving on each.
 */
const MAXIMUM_SETTLING_MEASUREMENTS = 4;

/**
 * Half-width, in CSS pixels, of the band around every docking edge. Geometry
 * inside the band keeps the docking state it already has, so a value that lands
 * on an edge cannot alternate the bar between docked and natural flow.
 */
const DOCKING_HYSTERESIS = 1;

const SCROLLABLE_OVERFLOW: ReadonlySet<string> = new Set([
  "auto",
  "overlay",
  "scroll",
]);

function isScrollable(element: HTMLElement, ownerWindow: Window): boolean {
  const overflow = ownerWindow.getComputedStyle(element).overflowY;
  return (
    SCROLLABLE_OVERFLOW.has(overflow) &&
    element.scrollHeight > element.clientHeight
  );
}

/**
 * How far the page and every ancestor of the panel have scrolled, summed. An
 * ancestor that does not scroll adds nothing, so no style is read, which keeps
 * the sum cheap enough to take on every measuring pass. Any change in it means
 * the reader scrolled, whatever the viewport did meanwhile.
 */
function panelScrollOffset(
  panelRoot: HTMLElement,
  ownerWindow: Window,
): number {
  let offset = ownerWindow.scrollY;
  for (
    let ancestor = panelRoot.parentElement;
    ancestor !== null && ancestor !== ownerWindow.document.body;
    ancestor = ancestor.parentElement
  ) {
    offset += ancestor.scrollTop;
  }
  return offset;
}

function scrollFocusedTarget(
  target: HTMLElement,
  ownerWindow: Window,
  delta: number,
  clearance: number,
): void {
  let remaining = delta;
  const targetRect = target.getBoundingClientRect();
  let targetTop = targetRect.top;
  let targetBottom = targetRect.bottom;
  let ancestor = target.parentElement;
  // The walk climbs past the panel root: clearance the panel cannot absorb is
  // the page's to scroll, and the body is where that hand-off happens.
  while (
    remaining !== 0 &&
    ancestor !== null &&
    ancestor !== ownerWindow.document.body
  ) {
    if (isScrollable(ancestor, ownerWindow)) {
      const maximumScrollTop = Math.max(
        0,
        ancestor.scrollHeight - ancestor.clientHeight,
      );
      const scrollRange =
        remaining > 0
          ? maximumScrollTop - ancestor.scrollTop
          : ancestor.scrollTop;
      const ancestorRect = ancestor.getBoundingClientRect();
      const visibleTop = ancestorRect.top + ancestor.clientTop;
      const visibleBottom = visibleTop + ancestor.clientHeight;
      const visibilityRange =
        remaining > 0
          ? targetTop - (visibleTop + clearance)
          : visibleBottom - clearance - targetBottom;
      const applied =
        Math.sign(remaining) *
        Math.min(
          Math.abs(remaining),
          Math.max(0, scrollRange),
          Math.max(0, visibilityRange),
        );
      if (applied !== 0) {
        ancestor.scrollTop += applied;
        remaining -= applied;
        targetTop -= applied;
        targetBottom -= applied;
      }
    }
    ancestor = ancestor.parentElement;
  }
  if (remaining !== 0) {
    ownerWindow.scrollBy({ behavior: "auto", top: remaining });
  }
}

/**
 * Scrolls a focused panel control clear of the docked bar.
 *
 * A pointer press focuses its target before the release lands, so a clearance
 * scroll during the press would move the control out from under the pointer and
 * the resulting click would dispatch on an ancestor instead of the control. The
 * clearance is skipped rather than deferred: a pointer user can already see the
 * control they pressed, and a scroll that arrives after the click would move
 * content under a pointer that is still there for a second press.
 */
function requestFocusClearance(
  target: HTMLElement,
  bar: HTMLElement,
  panelRoot: HTMLElement,
  ownerWindow: Window,
  pointerPressed: boolean,
): void {
  if (pointerPressed || bar.contains(target)) return;
  const panelContent = target.closest(".snui-root__content");
  if (panelContent?.parentElement !== panelRoot) return;

  const targetRect = target.getBoundingClientRect();
  const barRect = bar.getBoundingClientRect();
  // The bar's token-driven padding resolves to pixels in the computed style
  // and leaves enough room for the target's outset focus ring.
  const parsedClearance = Number.parseFloat(
    ownerWindow.getComputedStyle(bar).paddingBlockStart,
  );
  const clearance = Number.isFinite(parsedClearance) ? parsedClearance : 0;
  const visibleBottom = barRect.top - clearance;
  if (targetRect.bottom <= visibleBottom) return;

  scrollFocusedTarget(
    target,
    ownerWindow,
    targetRect.bottom - visibleBottom,
    clearance,
  );
}

/**
 * The bar's props once `ActionBar` has resolved them. The variant arrives
 * resolved rather than defaulted a second time, so the class name the bar
 * builds always names one.
 */
type ResolvedActionBarProps = ActionBarProps & {
  readonly variant: ActionBarVariant;
};

/** The bar element and its three slots, shared by every placement. */
function ActionBarSurface({
  actions,
  children,
  className,
  docked = false,
  status,
  statusRef,
  sticky,
  variant,
  ...props
}: ResolvedActionBarProps & {
  readonly docked?: boolean | undefined;
}): React.JSX.Element {
  return (
    <div
      {...props}
      // Supported test hooks, listed in the API reference: the bar, its
      // sticky mode, and whether a viewport bar is docked right now. Class
      // names stay private.
      data-snui-action-bar=""
      data-snui-sticky={sticky}
      data-snui-docked={docked ? "" : undefined}
      className={classNames(
        "snui-action-bar",
        `snui-action-bar--${variant}`,
        sticky !== undefined && `snui-action-bar--sticky-${sticky}`,
        docked && "snui-action-bar--viewport-docked",
        className,
      )}
    >
      {hasReactContent(status) ? (
        <div
          ref={statusRef}
          className="snui-action-bar__status"
          data-snui-action-bar-status=""
          tabIndex={-1}
        >
          {status}
        </div>
      ) : null}
      {hasReactContent(children) ? (
        <div className="snui-action-bar__content">{children}</div>
      ) : null}
      <div className="snui-action-bar__actions">{actions}</div>
    </div>
  );
}

function ViewportBottomActionBar({
  ref,
  ...props
}: ResolvedActionBarProps): React.JSX.Element {
  const anchorRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const safeAreaProbeRef = useRef<HTMLSpanElement>(null);
  const placementRef = useRef<ViewportPlacement>(NATURAL_VIEWPORT_PLACEMENT);
  const pointerPressRef = useRef(false);
  // Resolved once by the measuring effect below and read by the placement
  // effect, so locating the panel root is written and walked in one place.
  const ownerWindowRef = useRef<Window | null>(null);
  const panelRootRef = useRef<HTMLElement | null>(null);
  // The viewport bottom the last placement was taken at, and where the focused
  // control was last seen on screen, so the focus clearance step can tell a
  // viewport that closed over the control from a reader who scrolled away from
  // it. React state tracks only `docked`; the four CSS custom properties are
  // written directly to the anchor element so scroll and resize frames do not
  // trigger React re-renders while the docked state stays the same.
  const lastViewportBottomRef = useRef<number | null>(null);
  const visibleFocusRef = useRef<VisibleFocus | null>(null);
  const [docked, setDocked] = useState(false);

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const bar = barRef.current;
    const safeAreaProbe = safeAreaProbeRef.current;
    if (anchor === null || bar === null || safeAreaProbe === null) {
      return undefined;
    }

    writeAnchorPlacement(anchor, NATURAL_VIEWPORT_PLACEMENT);

    const ownerDocument = anchor.ownerDocument;
    const ownerWindow = ownerDocument.defaultView;
    const panelRoot = anchor.closest<HTMLElement>("[data-snui-root]");
    if (ownerWindow === null || panelRoot === null) {
      warnOnce(
        "action-bar-docking:root",
        'ActionBar sticky="viewport-bottom" found no PanelRoot ancestor, so it renders as ordinary flow content and never docks. Render it inside a PanelRoot.',
      );
      return undefined;
    }
    ownerWindowRef.current = ownerWindow;
    panelRootRef.current = panelRoot;

    /**
     * Keeps any focused panel control clear of the docked bar when docking
     * activates or the viewport shrinks over it.
     */
    const checkViewportFocusClearance = (
      currentPlacement: ViewportPlacement,
    ): void => {
      const previousViewportBottom = lastViewportBottomRef.current;
      lastViewportBottomRef.current = currentPlacement.viewportBottom;
      if (!currentPlacement.docked) return;
      const target = focusedElement(ownerDocument);
      if (target === null) return;
      // Focus left wholly below the docked bar is content the reader scrolled
      // away from rather than content the bar covers, unless the viewport moved
      // while the page stayed where it was when the control was last on screen:
      // that is a viewport closing over the control, such as a smaller window
      // or an on-screen keyboard. Pulling a control the reader scrolled away
      // from back into view would undo their scroll, so a keyboard user
      // scrolling up from a control near the end of the panel could never leave
      // it. The scroll offset decides, not the viewport edge alone, because a
      // touch browser's toolbar changes the viewport during the very same
      // scroll.
      if (
        target.getBoundingClientRect().top >= bar.getBoundingClientRect().bottom
      ) {
        const seen = visibleFocusRef.current;
        const viewportClosedOver =
          previousViewportBottom !== null &&
          previousViewportBottom !== currentPlacement.viewportBottom &&
          seen?.element === target &&
          seen.scrollOffset === panelScrollOffset(panelRoot, ownerWindow);
        if (!viewportClosedOver) return;
      }
      requestFocusClearance(
        target,
        bar,
        panelRoot,
        ownerWindow,
        pointerPressRef.current,
      );
    };

    /**
     * Reads the current geometry, writes the anchor custom properties directly,
     * and returns whether the geometry changed (plus whether `docked` flipped).
     */
    const takePlacement = (): {
      readonly dockedChanged: boolean;
      readonly placement: ViewportPlacement;
    } | null => {
      const {
        top: viewportTop,
        right: viewportRight,
        bottom: viewportBottom,
        left: viewportLeft,
      } = readViewportEdges(ownerWindow);
      const bottomInset = Math.max(0, ownerWindow.innerHeight - viewportBottom);

      const anchorRect = anchor.getBoundingClientRect();
      const barRect = bar.getBoundingClientRect();
      const panelRect = panelRoot.getBoundingClientRect();
      const safeAreaProbeRect = safeAreaProbe.getBoundingClientRect();
      const safeAreaInset = Math.max(
        0,
        ownerWindow.innerHeight - safeAreaProbeRect.bottom,
      );
      const dockingBottom =
        ownerWindow.innerHeight - Math.max(bottomInset, safeAreaInset);
      const dockingTop = dockingBottom - barRect.height;

      // Dock only while the target viewport edge lies between the panel's
      // leading edge and the bar's natural-flow anchor. This makes the bar
      // enter with the panel, return to flow at the anchor, and leave with the
      // panel instead of lingering over unrelated Admin pages. Every edge
      // carries the hysteresis band, because docking moves the anchor and the
      // bar and so feeds back into the geometry the next measurement reads.
      const band = placementRef.current.docked
        ? -DOCKING_HYSTERESIS
        : DOCKING_HYSTERESIS;
      const nextDocked =
        barRect.height > 0 &&
        anchorRect.width > 0 &&
        panelRect.top < dockingTop - band &&
        anchorRect.top > dockingTop + band &&
        panelRect.bottom > viewportTop + band &&
        panelRect.left < viewportRight - band &&
        panelRect.right > viewportLeft + band;

      const nextPlacement: ViewportPlacement = {
        bottomInset: roundedLayoutValue(bottomInset),
        docked: nextDocked,
        height: roundedLayoutValue(barRect.height),
        left: roundedLayoutValue(anchorRect.left),
        viewportBottom: roundedLayoutValue(viewportBottom),
        width: roundedLayoutValue(anchorRect.width),
      };
      if (layoutMatches(placementRef.current, nextPlacement)) return null;
      const dockedChanged = placementRef.current.docked !== nextDocked;
      placementRef.current = nextPlacement;
      writeAnchorPlacement(anchor, nextPlacement);
      return { dockedChanged, placement: nextPlacement };
    };

    // Records the scroll offset while the focused control is on screen, on
    // every pass whether or not the placement changes, because a scroll made
    // with the bar already docked changes no placement. Only a visible control
    // refreshes it: once the control has left the screen, the offset it was
    // last seen at is what a later shrinking viewport is compared against.
    // While docked, what the reader can see ends at the bar's top edge,
    // because a control wholly behind the opaque bar is as hidden as one below
    // the screen. It ends at the viewport's bottom edge instead when the
    // viewport has just shrunk past a bar that has not moved yet in this pass.
    const noteVisibleFocus = (): void => {
      const target = focusedElement(ownerDocument);
      if (target === null || !panelRoot.contains(target)) return;
      const edges = readViewportEdges(ownerWindow);
      const visibleBottom = placementRef.current.docked
        ? Math.min(bar.getBoundingClientRect().top, edges.bottom)
        : edges.bottom;
      const box = target.getBoundingClientRect();
      if (box.top >= visibleBottom || box.bottom <= edges.top) return;
      visibleFocusRef.current = {
        element: target,
        scrollOffset: panelScrollOffset(panelRoot, ownerWindow),
      };
    };

    const measure = (): void => {
      noteVisibleFocus();
      let changed = false;
      // Settle inside this frame. Only a `docked` flip needs a synchronous
      // React commit via `flushSync` (to toggle the docked class and data
      // attribute); coordinate-only changes write directly to the anchor's
      // CSS custom properties without re-rendering React.
      for (let pass = 0; pass < MAXIMUM_SETTLING_MEASUREMENTS; pass += 1) {
        const result = takePlacement();
        if (result === null) {
          if (changed) checkViewportFocusClearance(placementRef.current);
          return;
        }
        changed = true;
        if (result.dockedChanged) {
          flushSync(() => {
            setDocked(result.placement.docked);
          });
        }
      }
      if (changed) checkViewportFocusClearance(placementRef.current);
      // Reaching the bound is not the same as settling, and the difference is
      // invisible on screen: the bar simply stays one measurement short of
      // correct on every frame.
      warnOnce(
        "action-bar-docking:settle",
        "ActionBar could not settle its docked geometry within its measurement bound, so the bar may sit one measurement behind the layout. A layout whose height depends on the docked bar is the usual cause.",
      );
    };

    const keepFocusedContentVisible = (event: FocusEvent): void => {
      noteVisibleFocus();
      if (!placementRef.current.docked) return;
      const target = event.target;
      if (!(target instanceof ownerWindow.HTMLElement)) return;
      requestFocusClearance(
        target,
        bar,
        panelRoot,
        ownerWindow,
        pointerPressRef.current,
      );
    };

    const beginPointerPress = (): void => {
      pointerPressRef.current = true;
    };

    // Runs on release and on key input, because a key press means the pointer
    // is no longer the thing driving focus. Key input also recovers the state
    // when a release never arrives, which keeps keyboard clearance immediate in
    // every case.
    const endPointerPress = (): void => {
      pointerPressRef.current = false;
    };

    ownerDocument.addEventListener("focusin", keepFocusedContentVisible);
    ownerDocument.addEventListener("pointerdown", beginPointerPress, true);
    ownerDocument.addEventListener("pointerup", endPointerPress, true);
    ownerDocument.addEventListener("pointercancel", endPointerPress, true);
    ownerDocument.addEventListener("keydown", endPointerPress, true);
    // A press whose release lands somewhere this document never hears about,
    // an inner frame or another window, would otherwise leave the latch set
    // and suppress clearance for an unrelated later focus.
    ownerWindow.addEventListener("blur", endPointerPress);
    ownerDocument.addEventListener("visibilitychange", endPointerPress);
    // React is already committing here, so an initial docked state lands
    // through an ordinary state update and the frame the observer schedules
    // settles the rest.
    const mountResult = takePlacement();
    if (mountResult?.dockedChanged) {
      setDocked(mountResult.placement.docked);
    }
    checkViewportFocusClearance(placementRef.current);
    const stopObserving = observePanelViewport(panelRoot, measure, {
      resizeTargets: [anchor, bar],
    });

    return () => {
      pointerPressRef.current = false;
      ownerWindowRef.current = null;
      panelRootRef.current = null;
      stopObserving();
      ownerDocument.removeEventListener("focusin", keepFocusedContentVisible);
      ownerDocument.removeEventListener("pointerdown", beginPointerPress, true);
      ownerDocument.removeEventListener("pointerup", endPointerPress, true);
      ownerDocument.removeEventListener("pointercancel", endPointerPress, true);
      ownerDocument.removeEventListener("keydown", endPointerPress, true);
      ownerWindow.removeEventListener("blur", endPointerPress);
      ownerDocument.removeEventListener("visibilitychange", endPointerPress);
    };
  }, []);

  // The caller ref composes in a layout effect, as PanelRoot does, so
  // swapping the ref never disturbs the measuring effect that owns barRef.
  useComposedRef(barRef, ref);

  return (
    <div
      ref={anchorRef}
      className={classNames(
        "snui-action-bar__viewport-anchor",
        docked && "snui-action-bar__viewport-anchor--docked",
      )}
    >
      <span
        ref={safeAreaProbeRef}
        aria-hidden="true"
        className="snui-action-bar__safe-area-probe"
      />
      <ActionBarSurface {...props} ref={barRef} docked={docked} />
    </div>
  );
}

export function ActionBar({
  variant = "card",
  ...props
}: ActionBarProps): React.JSX.Element {
  requireContent(props.actions, "ActionBar requires at least one action.");

  // Two component types, so a change across this line remounts the bar; the
  // `sticky` documentation tells a panel to choose once.
  const Bar =
    props.sticky === "viewport-bottom"
      ? ViewportBottomActionBar
      : ActionBarSurface;
  return <Bar {...props} variant={variant} />;
}
