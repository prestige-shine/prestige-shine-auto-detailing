// Deliberately local-only for Phase 1. No hosted project can enable this build.
export function managementEnabled(env: Record<string, string | undefined>): boolean {
  if (env.MANAGEMENT_V3_ENABLED !== "true") return false;
  try {
    const actual = new URL(env.SUPABASE_URL || "");
    const allowed = new URL(env.MANAGEMENT_V3_ALLOWED_SUPABASE_URL || "");
    return actual.href === allowed.href &&
      actual.protocol === "http:" &&
      ["127.0.0.1", "localhost", "[::1]"].includes(actual.hostname) &&
      !actual.username && !actual.password && actual.pathname === "/" &&
      !actual.search && !actual.hash;
  } catch { return false; }
}
