// Passwords suggested on the New candidate form, e.g. "Nk8WcGHDwTQ6mJ3". No imports: safe in forms.
export const GENERATED_PASSWORD_LENGTH = 15;

// Letters and digits without look-alikes (0 O o 1 l I), so a password can be read out or copied by hand.
const GROUPS = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnpqrstuvwxyz", "23456789"] as const;
const CHARACTERS = GROUPS.join("");
// Bytes from this value up are skipped, so every character is equally likely.
const BYTE_LIMIT = 256 - (256 % CHARACTERS.length);

// A fresh password from the secure random generator, with at least one capital, one small letter and one digit.
export function generatePassword(): string {
  for (;;) {
    let password = "";
    while (password.length < GENERATED_PASSWORD_LENGTH) {
      for (const byte of crypto.getRandomValues(new Uint8Array(32))) {
        if (byte < BYTE_LIMIT && password.length < GENERATED_PASSWORD_LENGTH) password += CHARACTERS[byte % CHARACTERS.length];
      }
    }
    if (GROUPS.every((group) => [...password].some((character) => group.includes(character)))) return password;
  }
}
