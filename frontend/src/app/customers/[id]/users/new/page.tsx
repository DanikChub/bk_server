import { CustomerUserPage } from '@/views/customers/ui/customer-user-page';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CustomerUserPage customerId={id} />;
}
