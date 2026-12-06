import { ClientLoginPage } from "@/views/client-portal/ui/login-page";
export default async function Page({ searchParams }: { searchParams: Promise<{ error?: string; returnTo?: string }> }) {
  const params = await searchParams;
  return <ClientLoginPage error={params.error ?? null} returnTo={params.returnTo ?? null} />;
}
