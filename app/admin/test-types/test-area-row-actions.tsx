"use client";

import { ActionForm } from "@/components/admin/action-form";
import { Field } from "@/components/admin/field";
import { PanelButton, RowActions, type RowAction } from "@/components/admin/row-actions";
import { panelFooterClass, buttonClass, inputClass, labelClass, warnNoteClass } from "@/components/admin/styles";
import { countOf } from "@/lib/format";
import { BOOKING_URL_MAX_LENGTH, TEST_TYPE_NAME_MAX_LENGTH } from "@/lib/limits";
import { createTestArea, deleteTestArea, moveTestArea, renameTestArea, setTestAreaBookingLink } from "./test-area-actions";

const radioClass = "mt-0.5 size-4 shrink-0 accent-primary";

type HandbookOption = { no: number; name: string };

export function NewTestAreaButton({ handbooks }: { handbooks: HandbookOption[] }) {
  return (
    <PanelButton label="New test area" title="New test area" variant="secondary">
      {(close) => (
        <ActionForm
          action={createTestArea}
          submitLabel="Add test area"
          pendingLabel="Adding…"
          successMessage="Test area added."
          onSuccess={close}
          onCancel={close}
        >
          <Field id="new-test-area-name" label="Test area name" hint="It's added at the end. You can move it afterwards.">
            <input id="new-test-area-name" name="name" type="text" required maxLength={TEST_TYPE_NAME_MAX_LENGTH} className={inputClass} />
          </Field>
          <HandbookChoice handbooks={handbooks} />
        </ActionForm>
      )}
    </PanelButton>
  );
}

// Share an existing Handbook, or start a separate one. Nothing is chosen at first, as it can't be changed later.
function HandbookChoice({ handbooks }: { handbooks: HandbookOption[] }) {
  const choices = [
    ...handbooks.map((handbook) => ({
      value: String(handbook.no),
      label: `Shares the ${handbook.name} Handbook`,
      hint: "Its test types use those sections and chapters.",
    })),
    { value: "own", label: "Has its own Handbook", hint: "For separate content. You add its own sections (A, B, C…) and chapters; titles can be the same as in another Handbook." },
  ];
  return (
    <fieldset className="space-y-2">
      <legend className={`${labelClass} mb-1.5`}>Handbook</legend>
      {choices.map((choice) => (
        <div key={choice.value} className="flex items-start gap-3">
          <input
            id={`new-test-area-handbook-${choice.value}`}
            name="handbook"
            type="radio"
            value={choice.value}
            required
            aria-describedby={`new-test-area-handbook-${choice.value}-hint`}
            className={radioClass}
          />
          <div>
            <label htmlFor={`new-test-area-handbook-${choice.value}`} className="text-sm font-medium text-ink">
              {choice.label}
            </label>
            <p id={`new-test-area-handbook-${choice.value}-hint`} className="text-sm text-slate-600">
              {choice.hint}
            </p>
          </div>
        </div>
      ))}
      <p className={warnNoteClass}>This can&apos;t be changed after the test area is added.</p>
    </fieldset>
  );
}

export function TestAreaRowActions({
  id,
  name,
  bookingUrl,
  testTypeCount,
  sectionsLeft,
  isFirst,
  isLast,
}: {
  id: string;
  name: string;
  bookingUrl: string | null;
  testTypeCount: number;
  // Sections still in its own Handbook (0 when the Handbook is shared).
  sectionsLeft: number;
  isFirst: boolean;
  isLast: boolean;
}) {
  const hidden = { testAreaId: id };

  const actions: RowAction[] = [
    {
      label: "Rename",
      title: "Rename test area",
      description: name,
      render: (close) => (
        <ActionForm
          action={renameTestArea}
          hidden={hidden}
          submitLabel="Save name"
          successMessage="Test area renamed."
          onSuccess={close}
          onCancel={close}
        >
          <Field id={`rename-test-area-${id}`} label="New name">
            <input
              id={`rename-test-area-${id}`}
              name="name"
              type="text"
              required
              maxLength={TEST_TYPE_NAME_MAX_LENGTH}
              defaultValue={name}
              className={inputClass}
            />
          </Field>
        </ActionForm>
      ),
    },
    {
      label: "Booking link",
      title: "Booking link",
      description: name,
      render: (close) => (
        <ActionForm
          action={setTestAreaBookingLink}
          hidden={hidden}
          submitLabel="Save link"
          successMessage="Booking link saved."
          onSuccess={close}
          onCancel={close}
        >
          <Field
            id={`booking-link-${id}`}
            label="Where candidates book their test"
            hint="Shown as a Book your test button when a candidate in this test area scores 90% or more in a mock test. It opens in a new tab. Leave empty for no button."
          >
            <input
              id={`booking-link-${id}`}
              name="bookingUrl"
              type="url"
              maxLength={BOOKING_URL_MAX_LENGTH}
              pattern="https://.+"
              placeholder="https://"
              defaultValue={bookingUrl ?? ""}
              autoComplete="off"
              className={inputClass}
            />
          </Field>
        </ActionForm>
      ),
    },
  ];

  if (!isFirst) actions.push({ label: "Move up", run: () => moveTestArea(id, "up"), successMessage: "Test area moved up." });
  if (!isLast) {
    actions.push({ label: "Move down", run: () => moveTestArea(id, "down"), successMessage: "Test area moved down." });
  }

  actions.push({
    label: "Delete",
    danger: true,
    title: testTypeCount > 0 || sectionsLeft > 0 ? "Can't delete this test area" : "Delete test area?",
    variant: "confirm",
    render: (close) =>
      testTypeCount > 0 || sectionsLeft > 0 ? (
        <div>
          <p className="px-5 py-4 text-sm">
            <strong className="font-medium">{name}</strong> still has{" "}
            {testTypeCount > 0
              ? `${countOf(testTypeCount, "test type")}. Move them to another test area or delete them first.`
              : `${countOf(sectionsLeft, "section")} in its own Handbook. Delete ${sectionsLeft === 1 ? "it" : "them"} on the Handbook page first.`}
          </p>
          <div className={panelFooterClass}>
            <button type="button" onClick={close} className={buttonClass("secondary")}>
              Close
            </button>
          </div>
        </div>
      ) : (
        <ActionForm
          action={deleteTestArea}
          hidden={hidden}
          submitLabel="Delete"
          pendingLabel="Deleting…"
          variant="danger"
          successMessage="Test area deleted."
          onSuccess={close}
          onCancel={close}
        >
          <p className="text-sm">
            <strong className="font-medium">{name}</strong> will be removed. This can&apos;t be undone.
          </p>
        </ActionForm>
      ),
  });

  return <RowActions label={`Actions for test area ${name}`} actions={actions} />;
}
