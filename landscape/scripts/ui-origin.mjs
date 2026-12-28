// Block DNS rebinding and cross-site writes.
export function isLocalRequest(request, port) {
  // Accept the explicit port and the URL form, which omits the default HTTP port as browsers do.
  const hosts = ["localhost", "127.0.0.1"].flatMap((name) => [`${name}:${port}`, new URL(`http://${name}:${port}`).host]);
  const host = request.headers.get("host");
  if (!hosts.includes(host)) return false;
  const origin = request.headers.get("origin");
  return request.method !== "POST" || !origin || hosts.some((local) => origin === `http://${local}`);
}
