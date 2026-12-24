import {
  type AnchorHTMLAttributes,
  type AriaAttributes,
  type ButtonHTMLAttributes,
  type ReactNode,
  type RefAttributes,
  useId,
  useMemo,
} from "react";

import {
  blockedActivationProps,
  reportBlockedReason,
  resolveAriaDisabled,
} from "../utils/activation.js";
import { joinIdReferences, requireAccessibleName } from "../utils/aria.js";
import { classNames } from "../utils/class-names.js";
import { isDevelopment } from "../utils/environment.js";
import { resolveBundledLabel, trimmedText } from "../utils/labels.js";
import { DEFAULT_LOADING_LABEL } from "../utils/panel-label-defaults.js";
import { usePanelLabels } from "../utils/panel-labels.js";
import {
  hasReactContent,
  plainReactNodeText,
  reactNodeText,
} from "../utils/react-node.js";
import type { Density, Visibility } from "../utils/variants.js";
import { warnOnce } from "../utils/warn-once.js";
import { HiddenDescription } from "./HiddenDescription.js";

/**
 * `"text"` is the list-line form: it keeps the control height, the focus
 * ring, and the blocked and busy behavior, and drops the centering and the
 * horizontal padding, so a dense row reads left to right beside its own
 * columns instead of hand-styling a bare native button.
 */
export type ButtonVariant =
  "primary" | "secondary" | "ghost" | "danger" | "text";
/** Alias of the shared {@link Density} vocabulary. */
export type ButtonSize = Density;
export type ButtonShape = "default" | "pill";
/** Alias of the shared {@link Visibility} vocabulary. */
export type ButtonReasonVisibility = Visibility;

interface ButtonCommonProps {
  /**
   * Blocks activation while the control stays focusable. When set, it takes
   * precedence over a native `aria-disabled` attribute; when omitted, the
   * native attribute is read instead.
   */
  readonly ariaDisabled?: boolean | undefined;
  /**
   * Why the button refuses, exposed as its description while `ariaDisabled`
   * holds and dropped once the button is live. A blocked button with no
   * reason is unfinished: the whole point of `ariaDisabled` over native
   * `disabled` is that the control stays reachable, so the explanation has to
   * be reachable too, and development says so once for a blocked button with
   * neither this nor an `aria-describedby`. It pairs with `ariaDisabled`
   * rather than with native `disabled`, which takes the button out of the tab
   * order where a keyboard user never reaches the reason.
   *
   * A reason text wired by hand through `aria-describedby` is read already, so
   * pass it one way or the other, never both, or it is read twice.
   */
  readonly disabledReason?: ReactNode | undefined;
  /**
   * Whether the reason is drawn as well as read. `"hidden"`, the default,
   * serves assistive technology only, so a sighted keyboard or touch user sees
   * nothing. `"visible"` draws it as a muted line under the blocked button:
   * the button then renders inside a wrapper that holds the line, present
   * whenever this is set so the button stays the same element as it blocks
   * and unblocks.
   */
  readonly disabledReasonVisibility?: ButtonReasonVisibility | undefined;
  readonly fullWidth?: boolean | undefined;
  readonly iconOnly?: boolean | undefined;
  readonly loading?: boolean | undefined;
  /**
   * Busy description read while `loading` holds, beside the name the button
   * keeps. Keep the action label stable and pass a short state word here,
   * such as "Saving". Falls back to the panel bundle, then "Working".
   */
  readonly loadingLabel?: string | undefined;
  readonly shape?: ButtonShape | undefined;
  readonly size?: ButtonSize | undefined;
  readonly variant?: ButtonVariant | undefined;
}

export interface ButtonAsButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    RefAttributes<HTMLButtonElement>,
    ButtonCommonProps {
  readonly as?: "button" | undefined;
  // href belongs to the anchor form only; declaring it here keeps JSX from
  // silently accepting it on a native button.
  readonly href?: undefined;
}

export interface ButtonAsAnchorProps
  extends AnchorHTMLAttributes<HTMLAnchorElement>,
    RefAttributes<HTMLAnchorElement>,
    ButtonCommonProps {
  readonly as: "a";
  readonly href: string;
}

export type ButtonProps = ButtonAsButtonProps | ButtonAsAnchorProps;

/**
 * Props for the icon-only case, with the accessible name required at compile
 * time rather than left to the render-time throw.
 *
 * The general props bag cannot require it, because `aria-label` and
 * `aria-labelledby` are inherited HTML attributes and nothing ties them to
 * `iconOnly`. Annotate an icon button's props with this where they are
 * assembled, and the throw stays the fallback for props built by a spread.
 */
export type IconOnlyButtonProps =
  | (ButtonProps & {
      readonly "aria-label": string;
      readonly iconOnly: true;
    })
  | (ButtonProps & {
      readonly "aria-labelledby": string;
      readonly iconOnly: true;
    });

/**
 * Props both element forms consume before anything reaches the DOM. Listing
 * them once lets one destructure serve the button and the anchor.
 */
type SharedButtonPropKey =
  | keyof ButtonCommonProps
  | "aria-busy"
  | "aria-describedby"
  | "aria-disabled"
  | "aria-label"
  | "aria-labelledby"
  | "children"
  | "className";

/** A reason drawn beside the button rather than only described. */
interface DrawnReason {
  readonly fullWidth: boolean;
  readonly id: string;
  readonly reason: ReactNode;
  /** Whether the reason shows now, which it does only while the block holds. */
  readonly shows: boolean;
}

interface ButtonState<Props extends ButtonProps> {
  readonly blocksActivation: boolean;
  readonly dom: {
    readonly "aria-busy": AriaAttributes["aria-busy"];
    readonly "aria-describedby": string | undefined;
    readonly "aria-label": string | undefined;
    readonly "aria-labelledby": string | undefined;
    readonly children: ReactNode;
    readonly className: string;
  };
  /** The reason the button draws, or null when it draws none. */
  readonly drawnReason: DrawnReason | null;
  /** Everything the element form still has to place itself. */
  readonly rest: Omit<Props, SharedButtonPropKey>;
}

/** Wraps a button with the reason it draws, when it draws one. */
function withDrawnReason(
  element: React.JSX.Element,
  drawn: DrawnReason | null,
): React.JSX.Element {
  if (drawn === null) return element;
  return (
    // The wrapper stays for as long as the reason is drawn, so the button is
    // not remounted, and focus not lost, as it blocks.
    <span
      className={classNames(
        "snui-button-reason",
        drawn.fullWidth && "snui-button-reason--full-width",
      )}
    >
      {element}
      {drawn.shows ? (
        <span id={drawn.id} className="snui-button-reason__text">
          {drawn.reason}
        </span>
      ) : null}
    </span>
  );
}

/** Text compared for label in name: case, punctuation, and spacing aside. */
function comparableText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

interface ButtonMistakeCheck {
  readonly ariaDescribedBy: string | undefined;
  readonly ariaLabel: string | undefined;
  readonly children: ReactNode;
  readonly disabledReason: ReactNode;
  readonly isAriaDisabled: boolean;
  readonly loading: boolean;
  readonly nativeDisabled: boolean;
}

/**
 * Reports the three ways a button compiles and still fails a reader, once
 * each: a block that explains nothing, a reason native `disabled` drops, and
 * an `aria-label` that no longer contains the words on screen.
 */
function reportButtonMistakes({
  ariaDescribedBy,
  ariaLabel,
  children,
  disabledReason,
  isAriaDisabled,
  loading,
  nativeDisabled,
}: ButtonMistakeCheck): void {
  const label = trimmedText(ariaLabel);
  reportBlockedReason({
    // A running button's own busy description is its explanation.
    advice:
      'A block that lasts only while another action runs needs one too, such as "Available when the scan finishes".',
    blocked: isAriaDisabled && !loading && !nativeDisabled,
    component: "Button",
    describedBy: ariaDescribedBy,
    hasReason: hasReactContent(disabledReason),
    name: label || reactNodeText(children),
    nativeDisabled,
    noun: "button",
  });
  const visible = plainReactNodeText(children)?.trim();
  if (
    label !== "" &&
    visible !== undefined &&
    !comparableText(label).includes(comparableText(visible))
  ) {
    warnOnce(
      `button-label-in-name:${label}:${visible}`,
      `Button ${JSON.stringify(visible)} has the aria-label ${JSON.stringify(label)}, which does not contain its visible text. Speech input users say the words they see, so keep them in the name: add context as visually hidden text inside the button, such as Remove<VisuallyHidden> depth alarm</VisuallyHidden>, instead of an aria-label.`,
    );
  }
}

/**
 * The state both element forms share. `nativeDisabled` is passed by the one
 * form that has a native disabled state.
 */
function useButtonState<Props extends ButtonProps>(
  props: Props,
  nativeDisabled = false,
): ButtonState<Props> {
  const {
    "aria-busy": ariaBusy,
    "aria-describedby": ariaDescribedBy,
    "aria-disabled": nativeAriaDisabled,
    "aria-label": ariaLabel,
    "aria-labelledby": ariaLabelledBy,
    ariaDisabled,
    children,
    className,
    disabledReason,
    disabledReasonVisibility = "hidden",
    fullWidth = false,
    iconOnly = false,
    loading = false,
    loadingLabel,
    shape = "default",
    size = "default",
    variant = "secondary",
    ...rest
  } = props;

  if (iconOnly) {
    requireAccessibleName("Button with iconOnly", ariaLabel, ariaLabelledBy);
  }

  const isAriaDisabled = resolveAriaDisabled(ariaDisabled, nativeAriaDisabled);
  const blocksActivation = isAriaDisabled || loading;
  // Read unconditionally, because the bundle is a hook, and resolved only in
  // the branch that renders it: Button is the most instantiated component in
  // the package and the busy label shows on none of the ordinary renders.
  const bundledLoadingLabel = usePanelLabels()?.button?.loading;
  const baseId = useId();
  const loadingId = `${baseId}-loading`;
  const reasonId = `${baseId}-reason`;
  // Native disabled takes the button out of the tab order, where the reason
  // would reach no one, so it is dropped.
  const showsReason =
    isAriaDisabled && !nativeDisabled && hasReactContent(disabledReason);
  const drawsReason = disabledReasonVisibility === "visible";

  if (isDevelopment()) {
    reportButtonMistakes({
      ariaDescribedBy,
      ariaLabel,
      children,
      disabledReason,
      isAriaDisabled,
      loading,
      nativeDisabled,
    });
  }

  return {
    blocksActivation,
    // Presentation and naming are identical for both elements, so the two
    // forms spread one object rather than restating every attribute.
    dom: {
      "aria-busy": loading ? true : ariaBusy,
      "aria-describedby": joinIdReferences(
        ariaDescribedBy,
        loading ? loadingId : undefined,
        showsReason ? reasonId : undefined,
      ),
      "aria-label": ariaLabel,
      "aria-labelledby": ariaLabelledBy,
      children: (
        <>
          {loading ? (
            <>
              <span className="snui-button__spinner" aria-hidden="true" />
              {/*
               * Busy state is a description, not part of the name: rewriting
               * the name mid-interaction would make the button read as a
               * different control.
               */}
              <HiddenDescription id={loadingId}>
                {resolveBundledLabel(
                  loadingLabel,
                  bundledLoadingLabel,
                  DEFAULT_LOADING_LABEL,
                )}
              </HiddenDescription>
            </>
          ) : null}
          {showsReason && !drawsReason ? (
            // The refusal is a description for the same reason the busy label
            // is: the button keeps the name it had before it was blocked.
            <HiddenDescription id={reasonId}>
              {disabledReason}
            </HiddenDescription>
          ) : null}
          <span className="snui-button__content">{children}</span>
        </>
      ),
      className: classNames(
        "snui-button",
        `snui-button--${variant}`,
        `snui-button--size-${size}`,
        `snui-button--shape-${shape}`,
        fullWidth && "snui-button--full-width",
        iconOnly && "snui-button--icon-only",
        className,
      ),
    },
    drawnReason: drawsReason
      ? { fullWidth, id: reasonId, reason: disabledReason, shows: showsReason }
      : null,
    rest,
  };
}

const SAFE_ANCHOR_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);

function warnUnsafeHref(href: string): void {
  warnOnce(
    `button-href:${href}`,
    `Button rejected the href ${JSON.stringify(href)}: only http, https, mailto, tel, fragment, query, and relative destinations are allowed. The anchor renders inert.`,
  );
}

function safeAnchorHref(href: string): string | undefined {
  const trimmedHref = href.trim();
  if (trimmedHref.length === 0) {
    warnUnsafeHref(href);
    return undefined;
  }

  try {
    const parsed = new URL(
      trimmedHref,
      "https://signalk-nearlcrews-ui.invalid/",
    );
    if (SAFE_ANCHOR_PROTOCOLS.has(parsed.protocol)) return trimmedHref;
  } catch {
    // Unparseable hrefs fall through to the rejection below.
  }
  warnUnsafeHref(href);
  return undefined;
}

function NativeButton(props: ButtonAsButtonProps): React.JSX.Element {
  const { blocksActivation, dom, drawnReason, rest } = useButtonState(
    props,
    props.disabled === true,
  );
  const {
    as,
    disabled,
    onClick,
    onKeyDown,
    onMouseDown,
    onPointerDown,
    onTouchStart,
    ref,
    type = "button",
    ...buttonProps
  } = rest;

  return withDrawnReason(
    <button
      {...buttonProps}
      {...dom}
      // The blocked state and both activation guards travel together, and a
      // natively disabled button is left to expose its own state.
      {...blockedActivationProps<HTMLButtonElement>({
        blocked: blocksActivation,
        disabled,
        onClick,
        onKeyDown,
        onMouseDown,
        onPointerDown,
        onTouchStart,
      })}
      ref={ref}
      type={type}
      disabled={disabled}
    />,
    drawnReason,
  );
}

function AnchorButton(props: ButtonAsAnchorProps): React.JSX.Element {
  const state = useButtonState(props);
  const {
    as,
    href,
    onClick,
    onKeyDown,
    onMouseDown,
    onPointerDown,
    onTouchStart,
    ref,
    rel,
    role,
    tabIndex,
    target,
    ...anchorProps
  } = state.rest;
  // Parsing a URL and catching its failure is not free, and an href rarely
  // changes while a panel is open.
  const safeHref = useMemo(() => safeAnchorHref(href), [href]);
  const blocksActivation = state.blocksActivation || safeHref === undefined;

  return withDrawnReason(
    // eslint-disable-next-line jsx-a11y-x/anchor-has-content -- the content arrives as children in the shared dom props.
    <a
      {...anchorProps}
      {...state.dom}
      ref={ref}
      href={blocksActivation ? undefined : safeHref}
      target={target}
      // A new browsing context otherwise carries the panel's own origin, the
      // vessel's local server address and port, to the destination as a
      // Referer. The caller's own rel decides where one is given.
      rel={target === "_blank" ? (rel ?? "noopener noreferrer") : rel}
      // An anchor without href maps to the generic role, so the link role is
      // restated while the destination is withheld; aria-disabled is valid
      // on a link.
      role={blocksActivation ? (role ?? "link") : role}
      tabIndex={blocksActivation ? (tabIndex ?? 0) : tabIndex}
      // An anchor has no native disabled state, so the blocked state and both
      // activation guards are the whole of the refusal here.
      {...blockedActivationProps<HTMLAnchorElement>({
        blocked: blocksActivation,
        onClick,
        onKeyDown,
        onMouseDown,
        onPointerDown,
        onTouchStart,
      })}
    />,
    state.drawnReason,
  );
}

/**
 * An action button, or a link styled as one with `as="a"`.
 *
 * The visible words are the name. To add context a screen reader needs, such
 * as which row a Remove acts on, append visually hidden text inside the
 * button, `Remove<VisuallyHidden> depth alarm</VisuallyHidden>`, rather than
 * an `aria-label`: speech input users say the words they see, and a label
 * that stops containing them cannot be activated by voice. Development says
 * so once for an `aria-label` that does not contain the visible text.
 */
export function Button(props: ButtonProps): React.JSX.Element {
  return props.as === "a" ? (
    <AnchorButton {...props} />
  ) : (
    <NativeButton {...props} />
  );
}
