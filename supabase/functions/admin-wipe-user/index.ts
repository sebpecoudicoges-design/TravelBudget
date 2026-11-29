// Temporary fail-closed pause. Supabase JWT verification remains enabled.
Deno.serve((request: Request) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Cache-Control": "no-store",
  };
  if (request.method === "OPTIONS") return new Response("ok", { headers });
  const status = request.method === "POST" ? 503 : 405;
  return new Response(JSON.stringify({
    code: status === 503 ? "ADMIN_WIPE_SUSPENDED" : "METHOD_NOT_ALLOWED",
    error: status === 503 ? "Vider un compte est temporairement suspendu. Aucune donnée n’a été modifiée." : "Method not allowed",
  }), { status, headers: { ...headers, "Content-Type": "application/json" } });
});
