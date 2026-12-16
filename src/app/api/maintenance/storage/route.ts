import { createRemoteJWKSet, jwtVerify } from "jose";
import { consolidate } from "@/lib/admin/consolidate";

export const maxDuration = 300;
const issuer = "https://token.actions.githubusercontent.com";
const keys = createRemoteJWKSet(new URL(issuer + "/.well-known/jwks"));
const repository = "BetterNotesAI/Control-Panel-BN";

export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
  if (!token || process.env.VERCEL_ENV !== "production") return new Response(null,{status:401});
  try {
    const {payload} = await jwtVerify(token, keys, {
      issuer, algorithms: ["RS256"], audience: "https://control-panel-bn.vercel.app/api/maintenance/storage",
      requiredClaims: ["exp","iat"], maxTokenAge: "5m",
    });
    if (payload.repository_id !== "1196655046" || payload.repository !== repository ||
        payload.workflow_ref !== repository+"/.github/workflows/storage.yml@refs/heads/main" ||
        payload.ref !== "refs/heads/main" ||
        !["schedule","workflow_dispatch"].includes(String(payload.event_name))) {
      return new Response(null,{status:403});
    }
  } catch {
    return new Response(null,{status:401});
  }
  const result = await consolidate();
  console.info("Storage maintenance", result);
  return new Response(null,{status:204});
}
