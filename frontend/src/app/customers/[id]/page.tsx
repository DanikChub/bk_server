import { notFound } from "next/navigation";
import { customers } from "@/entities/customer/model/mock";
import { CustomerDetailsPage } from "@/views/customers/ui/customer-details-page";
import { LiveCustomerDetails } from '@/views/backend/ui/live-directories';

export function generateStaticParams() {
  return process.env.NEXT_PUBLIC_DATA_MODE==='demo'?customers.map(({ id }) => ({ id })):[];
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id } = await params;
  const { tab } = await searchParams;
  if(process.env.NEXT_PUBLIC_DATA_MODE!=='demo')return <LiveCustomerDetails id={id} initialTab={tab}/>;
  const customer = customers.find((item) => item.id === id);
  if (!customer) notFound();
  return <CustomerDetailsPage customer={customer} />;
}
