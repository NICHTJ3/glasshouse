// Block DNS rebinding and cross-site writes.
export function isLocalRequest(request, port) {
  // URL drops the default HTTP port, as browsers do in Host and Origin.
  const local = ["localhost", "127.0.0.1"].map((name) => new URL(`http://${name}:${port}`));
  const host = request.headers.get("host");
  if (!local.some((url) => url.host === host)) return false;
  const origin = request.headers.get("origin");
  return request.method !== "POST" || !origin || local.some((url) => url.origin === origin);
}
