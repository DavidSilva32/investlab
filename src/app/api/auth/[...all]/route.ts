export const runtime = "nodejs";

type AuthMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

async function handleAuthRequest(request: Request, method: AuthMethod) {
  const path = new URL(request.url).pathname;
  // Second-factor operations only run through the app's typed wrappers.
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(path);
  } catch {
    return new Response(null, { status: 400 });
  }
  if (/^\/api\/auth\/two-factor(?:\/|$)/.test(decodedPath)) {
    return new Response(null, { status: 404 });
  }
  const { authHandler } = await import("@/infrastructure/auth/auth");
  return authHandler[method](request);
}

export const GET = (request: Request) => handleAuthRequest(request, "GET");
export const POST = (request: Request) => handleAuthRequest(request, "POST");
export const PATCH = (request: Request) => handleAuthRequest(request, "PATCH");
export const PUT = (request: Request) => handleAuthRequest(request, "PUT");
export const DELETE = (request: Request) =>
  handleAuthRequest(request, "DELETE");
