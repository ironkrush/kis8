/**
 * Supabase logins need a full email address. A short login such as "name@school"
 * is stored as "name@school.invalid", an ending that can never belong to anyone.
 */
export function adminEmail(login: string): string {
  const value = login.trim().toLowerCase();
  return /@[^@.]+$/.test(value) ? `${value}.invalid` : value;
}
