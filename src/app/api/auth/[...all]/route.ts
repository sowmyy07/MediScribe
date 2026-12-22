// Better Auth's own endpoints (the password-reset link lands here, then goes to /reset).
import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth/auth";

export const { GET, POST } = toNextJsHandler(auth);
