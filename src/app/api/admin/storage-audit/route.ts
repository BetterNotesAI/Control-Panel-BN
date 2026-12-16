import { requireAdminForApi } from "@/lib/auth/require-admin";
import { audit } from "@/lib/admin/storage-audit";
export async function GET() {
  const auth = await requireAdminForApi();
  if ("error" in auth) return auth.error;
  const {stats} = await audit();
  return Response.json(stats,{headers:{"Cache-Control":"private, no-store"}});
}
