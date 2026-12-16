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
  tags: string[];
  limits: { name: string; constraintTypeId: string; max: number }[];
};

type Post = <T>(path: string, body: unknown) => Promise<T>;

export class LegacyContractCreateError extends Error {
  constructor(
    readonly contractId: string,
    cause: unknown,
  ) {
    super(cause instanceof Error ? cause.message : 'Не удалось сохранить дополнительные данные договора.');
    this.name = 'LegacyContractCreateError';
  }
}

export async function saveContractLegacySequence(
  input: ContractCreateInput,
  post: Post,
): Promise<{ id: string }> {
  const contractStartDate = new Date(input.startsAt).toISOString();
  const contractFinishDate = new Date(input.endsAt).toISOString();
  const contract = await post<{ id: string }>('contracts', {
    name: input.name,
    ...(input.contractPayer?.trim() ? { contractPayer: input.contractPayer.trim() } : {}),
    ...(input.payerOrganizationId ? { payerOrganizationId: input.payerOrganizationId } : {}),
    ...(input.creationTime ? { creationTime: new Date(input.creationTime).toISOString() } : {}),
    tenantId: input.tenantId,
    statusId: input.statusId,
    contractStartDate,
    contractFinishDate,
  });

  try {
    await post(`contracts/${contract.id}/service-packages`, {
      servicePackageId: input.servicePackageId,
      contractStartDate,
      contractFinishDate,
    });
    for (const name of input.tags.map((tag) => tag.trim()).filter(Boolean)) {
      await post(`contracts/${contract.id}/tags`, { name });
    }
    const legacyLimitOrder = ['нпа', 'закупки', 'торги', 'бухучет', 'претензии'];
    const orderedLimits = [...input.limits]
      .filter((limit) => legacyLimitOrder.includes(limit.name.toLowerCase()))
      .sort((left, right) => legacyLimitOrder.indexOf(left.name.toLowerCase()) - legacyLimitOrder.indexOf(right.name.toLowerCase()));
    for (const limit of orderedLimits) {
      if (limit.max > 0) {
        await post(`contracts/${contract.id}/limits`, limit);
      }
    }
  } catch (error) {
    throw new LegacyContractCreateError(contract.id, error);
  }
  return contract;
}
