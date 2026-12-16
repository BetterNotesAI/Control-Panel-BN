import { requireAdminForApi } from "@/lib/auth/require-admin";
import { audit } from "@/lib/admin/storage-audit";
export async function GET() {
  const auth = await requireAdminForApi();
  if ("error" in auth) return auth.error;
  const {stats} = await audit();
  return Response.json(stats,{headers:{"Cache-Control":"private, no-store"}});
}

export const maxDuration = 300;

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin ||
      request.headers.get("x-bn-action") !== "consolidate") {
    return new Response(null,{status:403});
  }
  const auth = await requireAdminForApi();
  if ("error" in auth) return auth.error;
  const {consolidate} = await import("@/lib/admin/consolidate");
  try {
    return Response.json(await consolidate());
  } catch (e) {
    return Response.json({error: e instanceof Error && ["Missing file version","Cannot verify references","Cannot verify upload"].includes(e.message) ? e.message : "Maintenance interrupted"},{status:500});
  }
}
