import {
  type HTMLAttributes,
  type ReactNode,
  type RefAttributes,
  useId,
} from "react";
import {
  Label,
  type RadioFieldProps as RACRadioFieldProps,
  RadioGroup as RACRadioGroup,
  type RadioGroupProps as RACRadioGroupProps,
  RadioButton,
  RadioField,
  Text,
} from "react-aria-components/RadioGroup";
import { RADIO_STYLES } from "../styles/radio.js";
import { useOptionalModuleStyles } from "../styles/use-module-styles.js";
import type { AnnouncementMode } from "../utils/announcement.js";
import { classNames } from "../utils/class-names.js";
import { fieldDescribedBy, resolveFieldRegions } from "../utils/field-error.js";
import { definedProps } from "../utils/props.js";
import { racDomProps } from "../utils/react-aria.js";
import {
  requireContent,
  resolveLabelContent,
  type WithLabel,
} from "../utils/react-node.js";
import type { Orientation } from "../utils/variants.js";
import { FieldError } from "./FieldError.js";

export interface RadioGroupProps
  extends Omit<HTMLAttributes<HTMLDivElement>, "children" | "onChange">,
    RefAttributes<HTMLDivElement> {
  readonly children: ReactNode;
  readonly defaultValue?: string | undefined;
  readonly description?: ReactNode | undefined;
  readonly disabled?: boolean | undefined;
  readonly error?: ReactNode | undefined;
  readonly errorLive?: AnnouncementMode | undefined;
  /** Associates every radio with a form outside the group's DOM subtree. */
  readonly form?: string | undefined;
  readonly label: ReactNode;
  /** Applied to every radio input, so native form submission and reset work. */
  readonly name?: string | undefined;
  /**
   * Receives the selected value. Composed controls report values, not React
   * change events; the native inputs keep the event form.
   */
  readonly onValueChange?: ((value: string) => void) | undefined;
  readonly orientation?: Orientation | undefined;
  /**
   * Blocks the selection from changing while every radio stays focusable and
   * in the roving tab order. Reach for it where the choice is real but cannot
   * be changed right now; `disabled` takes the group out of the tab order
   * instead, which destroys focus if it lands on the radio the user is
   * standing on. React Aria owns the blocking, as it does for `Switch`.
   */
  readonly readOnly?: boolean | undefined;
  /**
   * Requires a choice before the form submits, and reports the group as
   * required to assistive technology.
   */
  readonly required?: boolean | undefined;
  readonly value?: string | undefined;
}

export function RadioGroup({
  "aria-describedby": ariaDescribedBy,
  children,
  className,
  defaultValue,
  description,
  disabled,
  error,
  errorLive = "off",
  form,
  label,
  name,
  onValueChange,
  orientation = "vertical",
  readOnly,
  ref,
  required,
  value,
  ...props
}: RadioGroupProps): React.JSX.Element {
  // The group and each option install the one module, reference counted, so
  // an option inside a React Aria RadioGroup of the consumer's own still
  // reaches its rules.
  useOptionalModuleStyles(RADIO_STYLES);

  requireContent(label, "RadioGroup requires a non-empty label.");

  const generatedId = useId();
  // React Aria wires the description slot itself, so the resolved description
  // id goes unused here and only the error half reaches the group.
  const regions = resolveFieldRegions(
    generatedId,
    description,
    error,
    errorLive,
  );
  const { hasDescription, hasError, referencedErrorId } = regions;
  // React Aria puts the description slot ahead of these ids, which
  // completes the order every field reads in.
  const describedBy = fieldDescribedBy({ referencedErrorId }, ariaDescribedBy);
  const domProps = racDomProps<RACRadioGroupProps>(props);

  return (
    <RACRadioGroup
      {...domProps}
      ref={ref}
      className={classNames("snui-radio-group", className)}
      isDisabled={disabled ?? false}
      isReadOnly={readOnly ?? false}
      isRequired={required ?? false}
      isInvalid={hasError}
      orientation={orientation}
      {...definedProps({
        form,
        name,
        value,
        defaultValue,
        onChange: onValueChange,
        "aria-describedby": describedBy,
        "aria-errormessage": referencedErrorId,
      })}
    >
      <Label className="snui-radio-group__label">{label}</Label>
      {hasDescription ? (
        <Text slot="description" className="snui-radio-group__description">
          {description}
        </Text>
      ) : null}
      <div className="snui-radio-group__options">{children}</div>
      <FieldError
        className="snui-radio-group__error"
        error={error}
        live={errorLive}
        region={regions}
      />
    </RACRadioGroup>
  );
}

interface RadioBaseProps
  extends Omit<HTMLAttributes<HTMLDivElement>, "children" | "onClick">,
    RefAttributes<HTMLDivElement> {
  readonly disabled?: boolean | undefined;
  readonly value: string;
}

/**
 * Visible label and accessible name through `label`, or through children,
 * which remain supported. One of the two is required.
 */
export type RadioProps = RadioBaseProps & WithLabel<"children">;

export function Radio({
  children,
  className,
  disabled,
  label,
  ref,
  value,
  ...props
}: RadioProps): React.JSX.Element {
  useOptionalModuleStyles(RADIO_STYLES);

  const labelContent = resolveLabelContent(
    label,
    children,
    "Radio requires a non-empty label.",
  );
  const domProps = racDomProps<RACRadioFieldProps>(props);

  return (
    <RadioField
      {...domProps}
      ref={ref}
      className={classNames("snui-radio", className)}
      isDisabled={disabled ?? false}
      value={value}
    >
      <RadioButton className="snui-radio__button">
        <span className="snui-radio__control" aria-hidden="true" />
        <span className="snui-radio__label">{labelContent}</span>
      </RadioButton>
    </RadioField>
  );
}
