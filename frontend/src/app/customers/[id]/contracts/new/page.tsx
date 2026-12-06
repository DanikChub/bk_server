import { LiveContractCreate } from '@/views/backend/ui/live-contract-create';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LiveContractCreate customerId={id} />;
}
