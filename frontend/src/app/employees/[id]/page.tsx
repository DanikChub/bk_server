import { LiveEmployeeProfile } from '@/views/backend/ui/live-employee-profile';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LiveEmployeeProfile id={id} />;
}
