import {
  act,
  fireEvent,
  type RenderResult,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, useState } from "react";
import { UNSAFE_PortalProvider } from "react-aria/PortalProvider";
import { describe, expect, it, vi } from "vitest";

import { Button, InlineConfirm, PanelRoot } from "../../src/index.js";
import {
  AlertDialog,
  type AlertDialogProps,
  Dialog,
  type DialogProps,
  Popover,
} from "../../src/overlays.js";
import { DIALOG_STYLES } from "../../src/styles/dialog.js";
import {
  PanelPortalProvider,
  usePanelPortalContainer,
} from "../../src/utils/portal.js";
import { ruleBody, stylesFrom } from "../css-helpers.js";
import {
  flushAnimationFrames,
  panelRootOf,
  renderInPanel,
} from "../helpers.js";

/** The dialog most specs here mount, with the caller's props. */
function dialogElement(
  props: Omit<DialogProps, "children" | "title"> = {},
): React.JSX.Element {
  return (
    <Dialog title="Connection settings" {...props}>
      <p>Dialog body</p>
    </Dialog>
  );
}

function renderDialog(
  props: Omit<DialogProps, "children" | "title"> = {},
): RenderResult {
  return renderInPanel(dialogElement(props));
}

/** The open dialog the placement rejections mount. */
const OPEN_DIALOG = dialogElement({ defaultOpen: true });

interface ControlledDialogProps
  extends Omit<DialogProps, "children" | "open" | "title"> {
  readonly initiallyOpen?: boolean;
}

/** A dialog whose owner holds the open state, beside the button that opens it. */
function ControlledDialog({
  initiallyOpen = false,
  onOpenChange,
  ...props
}: ControlledDialogProps): React.JSX.Element {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <PanelRoot>
      <Button onClick={() => setOpen(true)}>Open dialog</Button>
      {dialogElement({
        ...props,
        open,
        onOpenChange: (next) => {
          onOpenChange?.(next);
          setOpen(next);
        },
      })}
    </PanelRoot>
  );
}

/** Renders an open alert dialog; every alert dialog case starts open. */
function renderAlertDialog(
  props: Omit<AlertDialogProps, "cancelLabel" | "children" | "title"> = {},
): RenderResult {
  return renderInPanel(
    <AlertDialog
      title="Discard route?"
      cancelLabel="Keep route"
      defaultOpen
      {...props}
    >
      <p>This cannot be undone.</p>
    </AlertDialog>,
  );
}

/** The destructive action most alert dialog cases offer beside cancel. */
const DISCARD_ACTION = <Button variant="danger">Discard</Button>;

function getScrim(container: HTMLElement): Element {
  const scrim = container.querySelector(".snui-scrim");
  if (scrim === null) {
    throw new Error("Expected the dialog scrim to be rendered.");
  }
  return scrim;
}

describe("Dialog", () => {
  it("rejects rendering outside PanelRoot", () => {
    expect(() => render(OPEN_DIALOG)).toThrow(
      "signalk-nearlcrews-ui: Dialog must be rendered inside PanelRoot.",
    );
  });

  it.each([
    [
      "rejects a nested provider that redirects its portal outside PanelRoot",
      () => document.body,
      "The resolved container is another element.",
    ],
    [
      "names a cleared portal container apart from a redirected one",
      null,
      "No portal container is installed.",
    ],
  ])("%s", (_title, getContainer, reason) => {
    expect(() =>
      renderInPanel(
        <UNSAFE_PortalProvider getContainer={getContainer}>
          {OPEN_DIALOG}
        </UNSAFE_PortalProvider>,
      ),
    ).toThrow(
      `signalk-nearlcrews-ui: Dialog portal container must be its owning PanelRoot. ${reason}`,
    );
  });

  it("renders nothing while closed by default", () => {
    renderDialog();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens from defaultOpen and is labeled by the title", () => {
    renderDialog({ defaultOpen: true });

    const dialog = screen.getByRole("dialog", {
      name: "Connection settings",
    });
    expect(dialog).toBeVisible();
    expect(dialog).toHaveClass("snui-dialog", "snui-dialog--standard");
    expect(screen.getByText("Dialog body")).toBeVisible();
  });

  it("supports controlled open and reports changes", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();

    render(<ControlledDialog onOpenChange={onOpenChange} />);
    expect(screen.queryByRole("dialog")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    expect(screen.getByRole("dialog")).toBeVisible();

    await user.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("lets open win over defaultOpen when both are given", () => {
    renderDialog({ defaultOpen: true, open: false });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("throws when the title is empty", () => {
    expect(() => renderInPanel(<Dialog title="  ">Body</Dialog>)).toThrow(
      "signalk-nearlcrews-ui: Dialog requires a non-empty title.",
    );
  });

  it("closes on Escape by default", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    renderDialog({ defaultOpen: true, onOpenChange });

    await user.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("dismisses on scrim press by default", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const { container } = renderDialog({ defaultOpen: true, onOpenChange });

    await user.click(getScrim(container));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("ignores scrim presses when dismissable is false and still closes on Escape", async () => {
    // Escape as the only exit is reported in development; the report has its
    // own test below.
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const { container } = renderDialog({
      defaultOpen: true,
      dismissable: false,
      onOpenChange,
    });

    await user.click(getScrim(container));
    expect(onOpenChange).not.toHaveBeenCalled();

    // A scrim press parks focus on the body until react-aria restores it on
    // the next frame; focus the dialog so Escape reaches it now.
    screen.getByRole("dialog").focus();
    await user.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("keeps Escape disabled when keyboardDismissable is false", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const { container } = renderDialog({
      defaultOpen: true,
      keyboardDismissable: false,
      onOpenChange,
    });

    await user.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();

    // Scrim dismissal is a separate switch and stays on.
    await user.click(getScrim(container));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("reports Escape and scrim dismissal through onCancel with the route taken", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const onOpenChange = vi.fn();
    const { unmount } = renderDialog({
      defaultOpen: true,
      onCancel,
      onOpenChange,
    });

    await user.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenLastCalledWith("escape");
    expect(onOpenChange).toHaveBeenCalledWith(false);
    unmount();

    const scrimView = renderDialog({ defaultOpen: true, onCancel });
    await user.click(getScrim(scrimView.container));
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(onCancel).toHaveBeenLastCalledWith("scrim");
    expect(scrimView.queryByRole("dialog")).toBeNull();
  });

  it("reports React Aria's hidden Dismiss button as the scrim route it stands in for", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    renderDialog({ defaultOpen: true, onCancel });

    // A dismissable dialog carries a visually hidden Dismiss button, the
    // screen reader's way to the exit a scrim press offers by sight, so it
    // reports the same route.
    await user.click(
      screen.getByRole("button", { hidden: true, name: "Dismiss" }),
    );
    expect(onCancel).toHaveBeenCalledExactlyOnceWith("scrim");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("offers no hidden Dismiss button where the scrim does not dismiss", () => {
    renderDialog({ defaultOpen: true, dismissable: false });

    expect(
      screen.queryAllByRole("button", { hidden: true, name: "Dismiss" }),
    ).toHaveLength(0);
  });

  it("reports a scrim press as itself after a confirmation inside the dialog took an Escape", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const onDecline = vi.fn();
    const { container } = renderInPanel(
      <Dialog title="Connection settings" defaultOpen onCancel={onCancel}>
        <InlineConfirm
          defaultOpen
          confirmLabel="Delete route"
          message="This cannot be undone."
          onCancel={onDecline}
          onConfirm={() => undefined}
        />
      </Dialog>,
    );

    // The confirmation keeps the key for itself, so the dialog stays open.
    screen.getByRole("region", { name: "Confirm action" }).focus();
    await user.keyboard("{Escape}");
    expect(onDecline).toHaveBeenCalledExactlyOnceWith("escape");
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await user.click(getScrim(container));
    expect(onCancel).toHaveBeenCalledExactlyOnceWith("scrim");
  });

  it("reports a scrim press as itself after an Escape that only ended a composition", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const { container } = renderDialog({ defaultOpen: true, onCancel });

    fireEvent.keyDown(screen.getByRole("dialog"), {
      isComposing: true,
      key: "Escape",
    });
    expect(onCancel).not.toHaveBeenCalled();

    await user.click(getScrim(container));
    expect(onCancel).toHaveBeenCalledExactlyOnceWith("scrim");
  });

  it("keeps reporting cancellations after an action closes an already closed dialog", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    let closeFromAction: (() => void) | undefined;

    render(
      <ControlledDialog
        initiallyOpen
        onCancel={onCancel}
        actions={(close) => {
          closeFromAction = close;
          return <Button onClick={close}>Done</Button>;
        }}
      />,
    );

    // Escape closes first, then the action's own close arrives late, as an
    // asynchronous save that finished after the user gave up would.
    await user.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledTimes(1);
    act(() => {
      closeFromAction?.();
    });

    // Reopening and declining again must still report the cancellation.
    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    await user.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(onCancel).toHaveBeenLastCalledWith("escape");
  });

  it("lets an uncontrolled dialog close from its actions without canceling", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const onOpenChange = vi.fn();
    renderDialog({
      actions: (close) => <Button onClick={close}>Done</Button>,
      defaultOpen: true,
      onCancel,
      onOpenChange,
    });

    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("traps focus inside the dialog while open", async () => {
    const user = userEvent.setup();
    renderDialog({
      defaultOpen: true,
      actions: (
        <>
          <Button>Cancel</Button>
          <Button variant="primary">Save</Button>
        </>
      ),
    });

    const dialog = screen.getByRole("dialog");
    expect(dialog.contains(document.activeElement)).toBe(true);

    for (let index = 0; index < 8; index += 1) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }

    for (let index = 0; index < 8; index += 1) {
      await user.tab({ shift: true });
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
  });

  it("restores focus to the trigger after close", async () => {
    const user = userEvent.setup();

    function Harness(): React.JSX.Element {
      const [open, setOpen] = useState(false);
      return (
        <PanelRoot>
          <Button onClick={() => setOpen(true)}>Open dialog</Button>
          <Dialog
            title="Connection settings"
            open={open}
            onOpenChange={setOpen}
            actions={<Button onClick={() => setOpen(false)}>Done</Button>}
          >
            <p>Dialog body</p>
          </Dialog>
        </PanelRoot>
      );
    }

    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Open dialog" });
    await user.click(trigger);
    expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(
      true,
    );

    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    // Focus restoration runs on the next animation frame after unmount.
    await waitFor(() => {
      expect(document.activeElement).toBe(trigger);
    });
  });

  it("portals inside the panel root element", () => {
    const { container } = renderDialog({ defaultOpen: true });

    const root = panelRootOf(container);
    const dialog = screen.getByRole("dialog");
    expect(root.contains(dialog)).toBe(true);
    expect(dialog.closest(".snui-root")).toBe(root);
  });

  it("applies the width classes", () => {
    const { unmount } = renderDialog({ defaultOpen: true });
    expect(screen.getByRole("dialog")).toHaveClass("snui-dialog--standard");
    unmount();

    renderDialog({ defaultOpen: true, width: "wide" });
    expect(screen.getByRole("dialog")).toHaveClass("snui-dialog--wide");
  });

  it("forwards the ref to the dialog element", () => {
    const ref = createRef<HTMLElement>();
    renderDialog({ defaultOpen: true, ref });

    expect(ref.current).toBe(screen.getByRole("dialog"));
    expect(ref.current).toHaveClass("snui-dialog");
  });

  it("renders the description and links it with aria-describedby", () => {
    renderDialog({
      defaultOpen: true,
      description: "Changes apply to every connected display.",
    });

    const dialog = screen.getByRole("dialog");
    const description = screen.getByText(
      "Changes apply to every connected display.",
    );
    expect(dialog).toHaveAttribute("aria-describedby", description.id);
  });

  it("renders the actions slot only when actions have content", () => {
    const { container, unmount } = renderDialog({
      defaultOpen: true,
      actions: <Button>Save</Button>,
    });
    expect(container.querySelector(".snui-dialog__actions")).not.toBeNull();
    unmount();

    const { container: withoutActions } = renderDialog({ defaultOpen: true });
    expect(withoutActions.querySelector(".snui-dialog__actions")).toBeNull();
  });

  it("renders no actions row for a function that returns nothing", () => {
    const { container } = renderDialog({
      defaultOpen: true,
      actions: () => null,
    });

    expect(container.querySelector(".snui-dialog__actions")).toBeNull();
  });

  it("renders no body wrapper without children", () => {
    const { container } = renderInPanel(
      <Dialog title="Connection settings" defaultOpen />,
    );

    expect(container.querySelector(".snui-dialog__body")).toBeNull();
    expect(screen.getByRole("dialog")).toBeVisible();
  });

  it("sizes itself against the visible viewport", () => {
    renderDialog({ defaultOpen: true });

    expect(
      screen
        .getByRole("dialog")
        .style.getPropertyValue("--snui-visual-viewport-height"),
    ).toBe(`${String(window.innerHeight)}px`);
  });

  it("reports a dialog that offers no route out", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    renderDialog({
      defaultOpen: true,
      dismissable: false,
      keyboardDismissable: false,
    });

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("may have no way out"),
    );
  });

  it("reports a dialog that only Escape can close", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    // A touch screen reader on a helm tablet has no Escape key, and React Aria
    // renders its hidden dismiss button only for a dismissable overlay.
    renderInPanel(
      <Dialog title="Escape only" defaultOpen dismissable={false}>
        <p>Dialog body</p>
      </Dialog>,
    );

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("Escape is its only way out"),
    );
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("stays quiet for a dialog with actions or a scrim to close it", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    renderInPanel(
      <>
        <Dialog
          title="With actions"
          defaultOpen
          dismissable={false}
          actions={<Button>Done</Button>}
        >
          <p>Dialog body</p>
        </Dialog>
        <Dialog title="With a scrim" defaultOpen keyboardDismissable={false}>
          <p>Dialog body</p>
        </Dialog>
      </>,
    );

    expect(warn).not.toHaveBeenCalled();
  });

  it("keeps focus in the panel when the control that opened it is gone", async () => {
    const user = userEvent.setup();

    function Harness(): React.JSX.Element {
      const [rows, setRows] = useState(["Route A", "Route B"]);
      const [open, setOpen] = useState(false);
      return (
        <PanelRoot>
          {rows.map((row) => (
            <Button key={row} onClick={() => setOpen(true)}>
              Delete {row}
            </Button>
          ))}
          <AlertDialog
            title="Delete route?"
            cancelLabel="Keep route"
            open={open}
            onOpenChange={setOpen}
            actions={(close) => (
              <Button
                variant="danger"
                onClick={() => {
                  setRows(["Route B"]);
                  close();
                }}
              >
                Delete
              </Button>
            )}
          >
            <p>This cannot be undone.</p>
          </AlertDialog>
        </PanelRoot>
      );
    }

    const { container } = render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Delete Route A" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();

    // The button that opened the dialog is gone, so react-aria has nothing to
    // restore to; focus must stay in the panel rather than drop to the body.
    await flushAnimationFrames();
    expect(document.activeElement).toBe(panelRootOf(container));
  });

  it("supports an explicit heading level for the title", () => {
    renderDialog({ defaultOpen: true, headingLevel: 3 });
    expect(
      screen.getByRole("heading", { level: 3, name: "Connection settings" }),
    ).toBeVisible();
  });

  it("applies optional DOM and labeling props to the dialog and scrim", () => {
    const { container } = renderDialog({
      defaultOpen: true,
      blurScrim: true,
      className: "settings-dialog",
      id: "settings-dialog",
      style: { color: "red" },
      "aria-label": "Settings",
      "aria-labelledby": "external-title",
      "aria-details": "settings-details",
    });

    const scrim = getScrim(container);
    expect(scrim).toHaveClass("snui-scrim--blur");

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveClass("snui-dialog", "settings-dialog");
    expect(dialog).toHaveAttribute("id", "settings-dialog");
    expect(dialog).toHaveStyle({ color: "rgb(255, 0, 0)" });
    expect(dialog).toHaveAttribute("aria-label", "Settings");
    expect(dialog).toHaveAttribute("aria-labelledby", "external-title");
    expect(dialog).toHaveAttribute("aria-details", "settings-details");
  });

  it("keeps nested overlays above their owning dialog", async () => {
    const user = userEvent.setup();
    const { container } = renderInPanel(
      <Dialog title="Connection settings" defaultOpen>
        <Popover trigger={<Button>Show details</Button>}>
          <p>Nested details</p>
        </Popover>
      </Dialog>,
    );

    const scrim = getScrim(container);
    expect(scrim).toBeInstanceOf(HTMLElement);
    expect((scrim as HTMLElement).style.zIndex).toBe(
      "calc(var(--snui-z-modal) + 1)",
    );
    await user.click(screen.getByRole("button", { name: "Show details" }));
    expect(
      screen.getByRole("dialog", { name: "Show details" }).style.zIndex,
    ).toBe("calc(var(--snui-z-modal) + 2)");
  });
});

describe("AlertDialog", () => {
  it("renders with the alertdialog role", () => {
    renderAlertDialog({ actions: DISCARD_ACTION });

    expect(
      screen.getByRole("alertdialog", { name: "Discard route?" }),
    ).toBeVisible();
  });

  it("describes itself with the consequence it renders", () => {
    const { container, unmount } = renderAlertDialog();

    const alert = screen.getByRole("alertdialog");
    const body = container.querySelector(".snui-dialog__body");
    expect(body?.id).not.toBe("");
    expect(alert).toHaveAttribute("aria-describedby", body?.id);
    unmount();

    // An explicit description wins: the consumer named the summary already.
    renderAlertDialog({
      description: "Every unsaved leg is discarded.",
    });
    const described = screen.getByRole("alertdialog");
    expect(described).toHaveAttribute(
      "aria-describedby",
      screen.getByText("Every unsaved leg is discarded.").id,
    );
  });

  it("reports its cancel button as the route the user took, and closes", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    renderAlertDialog({ actions: DISCARD_ACTION, onCancel });

    // The cancel button is the leading action every alert dialog renders, and
    // it closes the dialog through the same route Escape reports.
    await user.click(screen.getByRole("button", { name: "Keep route" }));
    expect(onCancel).toHaveBeenCalledWith("cancel");
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("leaves a plain dialog's body undescribed", () => {
    renderDialog({ defaultOpen: true });

    expect(screen.getByRole("dialog")).not.toHaveAttribute("aria-describedby");
  });

  it("throws when cancelLabel is empty", () => {
    expect(() =>
      renderInPanel(
        <AlertDialog title="Discard route?" cancelLabel=" ">
          <p>This cannot be undone.</p>
        </AlertDialog>,
      ),
    ).toThrow(
      "signalk-nearlcrews-ui: AlertDialog requires a non-empty cancelLabel so the user always has an explicit way out.",
    );
  });

  it("opens with focus on the cancel action, the least destructive choice", () => {
    renderAlertDialog({ actions: DISCARD_ACTION });

    expect(screen.getByRole("button", { name: "Keep route" })).toHaveFocus();
  });

  it("ignores scrim presses by default but declines on Escape", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const onOpenChange = vi.fn();
    const { container } = renderAlertDialog({
      actions: DISCARD_ACTION,
      onCancel,
      onOpenChange,
    });

    await user.click(getScrim(container));
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();

    screen.getByRole("alertdialog").focus();
    await user.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("keeps Escape disabled when keyboardDismissable is false", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    renderAlertDialog({
      keyboardDismissable: false,
      onOpenChange,
    });

    await user.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("closes from a supplemental action's close without canceling", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    renderAlertDialog({
      actions: (close) => (
        <Button variant="danger" onClick={close}>
          Discard
        </Button>
      ),
      onCancel,
    });

    await user.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("forwards the ref to the alertdialog element", () => {
    const ref = createRef<HTMLElement>();
    renderAlertDialog({ actions: DISCARD_ACTION, ref });

    expect(ref.current).toBe(screen.getByRole("alertdialog"));
  });

  it("always provides an enabled cancel action when supplemental actions are disabled", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const onOpenChange = vi.fn();
    renderAlertDialog({
      actions: (
        <Button disabled variant="danger">
          Discard
        </Button>
      ),
      onCancel,
      onOpenChange,
    });

    const cancel = screen.getByRole("button", { name: "Keep route" });
    expect(cancel).toBeEnabled();
    await user.click(cancel);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("panel portal container", () => {
  function Probe(): React.JSX.Element {
    const container = usePanelPortalContainer("Probe");
    return (
      <span data-testid="probe">
        {container === null ? "pending" : "resolved"}
      </span>
    );
  }

  it("waits rather than throwing while the owning root is unresolved", () => {
    render(
      <PanelPortalProvider getContainer={() => null}>
        <Probe />
      </PanelPortalProvider>,
    );

    // A panel root resolves its element a commit after mounting, so an
    // overlay defers instead of portaling into nothing.
    expect(screen.getByTestId("probe")).toHaveTextContent("pending");
  });
});

describe("dialog style module", () => {
  it("stretches every narrow-panel action, a button with a visible reason included", () => {
    // A button that shows why it is blocked is wrapped with its reason, and
    // the wrapper, not the button, is then the row's child.
    const narrow = stylesFrom(DIALOG_STYLES.styles, "@container");
    expect(
      ruleBody(
        narrow,
        "  .snui-dialog__actions > :is(.snui-button, .snui-button-reason)",
      ),
    ).toContain("flex: 1 1 auto;");
    expect(
      ruleBody(narrow, "  .snui-dialog__actions > .snui-button-reason"),
    ).toContain("align-items: stretch;");
  });

  it("keeps the boundary token on the dialog outline", () => {
    // A dialog floats over the scrim and whatever lies beneath it, so its
    // outline is a boundary rather than a decorative divider.
    expect(ruleBody(DIALOG_STYLES.styles, ".snui-dialog")).toContain(
      "border: 1px solid var(--snui-color-border);",
    );
  });
});
