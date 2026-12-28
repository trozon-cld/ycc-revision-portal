"use client";

import { useState } from "react";
import { Field } from "@/components/admin/field";
import { buttonClass, inputClass } from "@/components/admin/styles";
import { Icon } from "@/components/icons";
import { PasswordInput } from "@/components/password-input";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/users/credentials";
import { generatePassword } from "@/lib/users/generated-password";

// The New candidate form's password: filled in and shown when the form opens; the Admin can still type their own.
export function GeneratedPasswordField({ id }: { id: string }) {
  const [password, setPassword] = useState(generatePassword);
  const [said, setSaid] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(password);
      setSaid("Password copied.");
    } catch {
      setSaid("Couldn’t copy. Select the password and copy it by hand.");
    }
  }

  return (
    <Field id={id} label="Password" hint={`A strong password is filled in for you. You can type your own (at least ${MIN_PASSWORD_LENGTH} characters).`}>
      <PasswordInput
        look="staff"
        id={id}
        name="password"
        required
        startShown
        value={password}
        onChange={(event) => {
          setPassword(event.target.value);
          setSaid("");
        }}
        minLength={MIN_PASSWORD_LENGTH}
        maxLength={MAX_PASSWORD_LENGTH}
        autoComplete="new-password"
        className={`${inputClass} font-mono`}
      />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setPassword(generatePassword());
            setSaid("New password filled in.");
          }}
          className={buttonClass("secondary", "sm")}
        >
          <Icon name="new-password" size={16} weight="regular" />
          New password
        </button>
        <button type="button" onClick={copy} disabled={password === ""} className={buttonClass("secondary", "sm")}>
          <Icon name="duplicate" size={16} weight="regular" />
          Copy
        </button>
        <span role="status" className="text-sm text-slate-600">
          {said}
        </span>
      </div>
    </Field>
  );
}
