import { CustomerUserCreateTicketPage } from '@/views/customers/ui/customer-user-create-ticket-page';

export default async function Page({
  params,
}: {
  params: Promise<{ id: string; userId: string }>;
}) {
  const { id, userId } = await params;
  return <CustomerUserCreateTicketPage customerId={id} userId={userId} />;
}
