import { env } from "./env";

/** Test payments never exist in production (PAY-001). */
export const allowTestPayments = () => env().APP_ENV !== "production";
