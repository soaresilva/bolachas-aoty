import { checkPassword, createSession, sessionCookie } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { claimAttempt, clearAttempts, clientIp } from "@/lib/login-limit";

// The login form posts here; success sets the session cookie and goes to
// /admin, failure goes back to the form. Too many failures from one address are
// refused for a while (lib/login-limit.ts). 303 so the browser follows with GET.
export async function POST(request: Request) {
  const form = await request.formData();
  const password = String(form.get("password") ?? "");
  const db = getDb();
  const ip = clientIp(request);
  if (!(await claimAttempt(db, ip))) {
    return new Response(null, { status: 303, headers: { Location: "/admin/login?error=slow" } });
  }
  if (!checkPassword(password)) {
    await new Promise((r) => setTimeout(r, 750)); // slows down guessing
    return new Response(null, { status: 303, headers: { Location: "/admin/login?error=1" } });
  }
  await clearAttempts(db, ip);
  return new Response(null, {
    status: 303,
    headers: { Location: "/admin", "Set-Cookie": sessionCookie(await createSession()) },
  });
}
