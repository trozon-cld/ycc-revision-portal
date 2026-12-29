"use client";

import { useState } from "react";
import {
  ACCESS_PRESETS,
  DEFAULT_ACCESS_PRESET,
  KEEP_ACCESS,
  MAX_ACCESS_YEARS,
  SHOW_ACCESS_END_FIELD,
  addDays,
  dateOnly,
  formatUkDate,
  presetEnd,
} from "@/lib/candidates/access";
import { Field } from "@/components/admin/field";
import { inputClass } from "@/components/admin/styles";

// min/max come from the server so the client clock can't disagree with validation. Lengths count from today.
// `change`: Change access length, which can keep the current end date and greys out lengths ending earlier than it.
export function AccessLengthField({
  idPrefix,
  label,
  minDate,
  maxDate,
  change,
}: {
  idPrefix: string;
  label: string;
  minDate: string;
  maxDate: string;
  change?: { currentEnd: string | null; currentLabel: string; showEnd: boolean };
}) {
  const today = addDays(minDate, -1);
  const presets = ACCESS_PRESETS.map((preset) => {
    const end = presetEnd(preset, today);
    return { ...preset, end, shorter: Boolean(change?.currentEnd && end < change.currentEnd) };
  });
  const [length, setLength] = useState<string>(change ? KEEP_ACCESS : DEFAULT_ACCESS_PRESET);

  return (
    <>
      <Field id={`${idPrefix}-length`} label={label}>
        <select
          id={`${idPrefix}-length`}
          name="accessLength"
          value={length}
          onChange={(event) => setLength(event.target.value)}
          className={inputClass}
        >
          {change && <option value={KEEP_ACCESS}>Keep the current end date ({change.currentLabel})</option>}
          {presets.map(({ value, label: name, end, shorter }) => (
            <option key={value} value={value} disabled={shorter}>
              {`${name} from today (until ${formatUkDate(dateOnly(end))})${shorter ? " (shorter than now)" : ""}`}
            </option>
          ))}
          <option value="custom">Choose a date</option>
        </select>
      </Field>

      {length === "custom" && (
        <Field
          id={`${idPrefix}-date`}
          label="Access ends on"
          hint={`Access lasts until the end of this day (UK time), up to ${MAX_ACCESS_YEARS} years from today.`}
        >
          <input
            id={`${idPrefix}-date`}
            name="accessDate"
            type="date"
            required
            min={minDate}
            max={maxDate}
            className={inputClass}
          />
        </Field>
      )}

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-ink">Show the end date to the candidate?</legend>
        <p className="text-sm text-slate-600">
          When it isn&apos;t shown, the candidate sees no end date and no warnings before access ends.
        </p>
        {(
          [
            ["no", "Do not show"],
            ["yes", "Show"],
          ] as const
        ).map(([value, text]) => (
          <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink">
            <input
              type="radio"
              name={SHOW_ACCESS_END_FIELD}
              value={value}
              defaultChecked={(change?.showEnd ?? false) === (value === "yes")}
              required
              className="h-4 w-4"
            />
            {text}
          </label>
        ))}
      </fieldset>
    </>
  );
}
