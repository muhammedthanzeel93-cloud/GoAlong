import argon2 from 'argon2';

/**
 * Argon2id configuration aligned with OWASP recommendations
 * - Memory: 64 MB (65536 KiB)
 * - Iterations (Time Cost): 3
 * - Parallelism: 4 threads
 * - Type: Argon2id (2)
 */
export const ARGON2_OPTIONS = {
  type: 2 as const, // argon2.argon2id literal 2
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 4,
};

/**
 * Hashes a plaintext password using Argon2id.
 * Plaintext passwords and generated hashes are never logged.
 */
export const hashPassword = async (plainPassword: string): Promise<string> => {
  return argon2.hash(plainPassword, ARGON2_OPTIONS);
};

/**
 * Verifies a plaintext password against an existing Argon2id hash.
 */
export const verifyPassword = async (
  passwordHash: string,
  plainPassword: string
): Promise<boolean> => {
  return argon2.verify(passwordHash, plainPassword);
};
