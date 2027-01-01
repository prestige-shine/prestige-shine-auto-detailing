import { createServerFn } from "@tanstack/react-start";
import { querySchema, readWebsiteCalendar } from "./website-calendar";

// Public read-only endpoint; no owner session, private tables or elevated database key.
export const websiteCalendar = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => querySchema.parse(input))
  .handler(async ({ data }) => readWebsiteCalendar(process.env, data));
