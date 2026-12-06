export type PortalServicePackage = {
  id: string;
  name: string;
  active: boolean;
};

const priority = [
  "Базовый",
  "Стандарт",
  "Проф",
  "Премиум",
  "Сайт",
  "IT",
  "Претензии",
  "Бухучет",
  "Иные услуги",
  "РГУ",
  "1С: ИТС",
].map((name) => name.toLocaleLowerCase("ru"));

export function orderPortalServicePackages<T extends PortalServicePackage>(
  items: T[],
): T[] {
  return [...items].sort((left, right) => {
    if (left.active !== right.active) return left.active ? -1 : 1;
    const leftPriority = priority.indexOf(left.name.toLocaleLowerCase("ru"));
    const rightPriority = priority.indexOf(right.name.toLocaleLowerCase("ru"));
    const leftRank = leftPriority < 0 ? Number.MAX_SAFE_INTEGER : leftPriority;
    const rightRank = rightPriority < 0 ? Number.MAX_SAFE_INTEGER : rightPriority;
    return leftRank - rightRank || left.name.localeCompare(right.name, "ru");
  });
}
