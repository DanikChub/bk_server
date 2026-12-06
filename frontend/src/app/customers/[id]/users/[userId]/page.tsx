import { CustomerUserPage } from '@/views/customers/ui/customer-user-page';

export default async function Page({ params }: { params: Promise<{ id: string; userId: string }> }) {
  const { id, userId } = await params;
  return <CustomerUserPage customerId={id} userId={userId} />;
}
