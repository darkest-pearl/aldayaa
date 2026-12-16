'use client';

import { MIN_PASSWORD_CHARACTERS, PASSWORD_GUIDANCE, validNewPassword } from '../lib/password-policy';

export default function NewPasswordInput(props) {
  return (
    <>
      <input
        {...props}
        type="password"
        autoComplete="new-password"
        minLength={MIN_PASSWORD_CHARACTERS}
        onInput={({ currentTarget: input }) => {
          input.setCustomValidity(!input.value || validNewPassword(input.value) ? '' : PASSWORD_GUIDANCE);
        }}
      />
      <span className="block text-xs font-normal text-neutral-600">{PASSWORD_GUIDANCE}</span>
    </>
  );
}
