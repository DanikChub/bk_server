import { ClientLoginPage } from "@/views/client-portal/ui/login-page";
import { isOidcConfigured, safeReturnTo } from "@/server/auth/oidc-client";
export default async function Page({ searchParams }: { searchParams: Promise<{ error?: string; returnTo?: string }> }) {
  const params = await searchParams;
  return <ClientLoginPage error={params.error ?? null} returnTo={safeReturnTo(params.returnTo)} oidcEnabled={isOidcConfigured()} />;
}
