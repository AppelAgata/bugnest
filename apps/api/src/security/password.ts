import { hash, verify } from "@node-rs/argon2";

export function hashPassword(password: string): Promise<string> {
  return hash(password);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

/**
 * A real hash used when the email does not exist, so a login attempt for an
 * unknown email takes as long as one with a wrong password.
 */
export const DUMMY_HASH = await hashPassword("dummy-password-for-timing");
