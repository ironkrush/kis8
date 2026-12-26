/** The teacher stays logged in for a school day at most. */
export const ADMIN_COOKIE = {
  maxAge: 60 * 60 * 12,
  path: "/",
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
} as const;
