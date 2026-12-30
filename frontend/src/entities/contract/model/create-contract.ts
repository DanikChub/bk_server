export type ContractCreateInput = {
  name: string;
  contractPayer?: string;
  payerOrganizationId?: string;
  creationTime?: string;
  tenantId: string;
  statusId: string;
  startsAt: string;
  endsAt: string;
  servicePackageId: string;
  tags?: string[];
  limits: { name: string; constraintTypeId: string; max: number }[];
};

type Post = <T>(path: string, body: unknown) => Promise<T>;

export async function createContract(
  input: ContractCreateInput,
  post: Post,
): Promise<{ id: string }> {
  const contractStartDate = new Date(input.startsAt).toISOString();
  const contractFinishDate = new Date(input.endsAt).toISOString();
  return post<{ id: string }>('contracts', {
    name: input.name,
    ...(input.contractPayer?.trim() ? { contractPayer: input.contractPayer.trim() } : {}),
    ...(input.payerOrganizationId ? { payerOrganizationId: input.payerOrganizationId } : {}),
    ...(input.creationTime ? { creationTime: new Date(input.creationTime).toISOString() } : {}),
    tenantId: input.tenantId,
    statusId: input.statusId,
    contractStartDate,
    contractFinishDate,
    servicePackageId: input.servicePackageId,
    ...(input.tags ? { tags: input.tags.map(tag => tag.trim()).filter(Boolean) } : {}),
    limits: input.limits.filter(limit => limit.max > 0)
      .map(({ constraintTypeId, max }) => ({ constraintTypeId, max })),
  });
}
