import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Principal } from '../auth/auth.types';
import { PrismaService } from '../database/prisma.service';

type NotificationQuery = Record<string, string | undefined>;

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async categories() {
    const categories = await this.prisma.notificationCategories.findMany({
      orderBy: { name: 'asc' },
    });
    return categories.map((item) => ({
      Id: item.id,
      Name: item.name,
      Style: item.style,
    }));
  }

  async statuses(userId: string) {
    const [statuses, counts] = await Promise.all([
      this.prisma.notificationStatuses.findMany({ orderBy: { status: 'asc' } }),
      this.prisma.userNotifications.groupBy({
        by: ['seen'],
        where: { identityUserId: userId },
        _count: { _all: true },
      }),
    ]);
    const unread = counts.find((item) => item.seen === null)?._count._all ?? 0;
    const read = counts
      .filter((item) => item.seen !== null)
      .reduce((sum, item) => sum + item._count._all, 0);
    const all = unread + read;
    return statuses.map((item) => ({
      Id: item.id,
      Name: item.name,
      DisplayName: item.displayName,
      Style: item.style,
      DisplayNameMany: item.displayNameMany,
      Icon: item.icon,
      Status: item.status,
      NotificationStatusEnum: item.status,
      Count: item.status === 2 ? all : item.status === 1 ? read : unread,
    }));
  }

  async list(userId: string, query: NotificationQuery) {
    const where = await this.listWhere(userId, query);
    const skip = this.integer(query.skip ?? query.skipCount, 0, 0, 2_147_483_647, 'skip');
    const take = this.integer(
      query.take ?? query.maxResultCount,
      query.maxResultCount === undefined ? 30 : 10,
      1,
      query.maxResultCount === undefined ? 200 : 1000,
      'take',
    );
    const sorting = query.Sorting;
    const requestedSort =
      query.sort ?? (sorting ? sorting.split(/\s+/)[0] : undefined) ?? 'created';
    const legacySorts: Record<string, string> = {
      CreationTime: 'created',
      Title: 'title',
      CategoryNotificationName: 'category',
    };
    const sort = legacySorts[requestedSort] ?? requestedSort;
    const requestedDirection = query.direction ?? sorting?.split(/\s+/)[1]?.toLowerCase();
    const direction: 'asc' | 'desc' = requestedDirection === 'asc' ? 'asc' : 'desc';
    const orderBy =
      sort === 'title'
        ? { title: direction }
        : sort === 'category'
          ? { notificationCategories: { name: direction } }
          : sort === 'created'
            ? { creationTime: direction }
            : null;
    if (!orderBy) throw new BadRequestException('Неизвестная сортировка.');
    const [totalCount, records] = await Promise.all([
      this.prisma.userNotifications.count({ where }),
      this.prisma.userNotifications.findMany({
        where,
        include: {
          notificationCategories: { select: { name: true, style: true } },
          createdBy: { select: { name: true, surname: true } },
        },
        orderBy: [orderBy, { id: 'asc' }],
        skip,
        take,
      }),
    ]);
    return {
      totalCount,
      items: records.map((item) => this.toLegacyItem(item)),
    };
  }

  async count(userId: string, query: NotificationQuery) {
    const where = await this.listWhere(userId, query);
    return { totalCount: await this.prisma.userNotifications.count({ where }) };
  }

  async findCategoryContainingName(name: string) {
    const category = await this.prisma.notificationCategories.findFirst({
      where: { name: { contains: name, mode: 'insensitive' } },
    });
    return category
      ? { Id: category.id, Name: category.name, Style: category.style }
      : null;
  }

  async get(id: string, userId: string) {
    const record = await this.prisma.userNotifications.findFirst({
      where: { id, identityUserId: userId },
    });
    if (!record) throw new NotFoundException('Уведомление не найдено.');
    return this.toLegacyItem(record);
  }

  async markRead(id: string, principal: Principal) {
    const result = await this.prisma.userNotifications.updateMany({
      where: { id, identityUserId: principal.id, seen: null },
      data: {
        seen: new Date(),
        lastModificationTime: new Date(),
        lastModifierId: principal.id,
      },
    });
    if (!result.count) {
      const exists = await this.prisma.userNotifications.findFirst({
        where: { id, identityUserId: principal.id },
        select: { id: true },
      });
      if (!exists) throw new NotFoundException('Уведомление не найдено.');
    }
    return { ok: true };
  }

  async send(input: {
    title: string;
    identityUserId: string;
    notificationCategoryId?: string | null;
    creatorId?: string | null;
    url?: string | null;
  }) {
    const now = new Date();
    const result = await this.prisma.userNotifications.create({
      data: {
        id: randomUUID(),
        title: input.title,
        identityUserId: input.identityUserId,
        notificationCategoryId: input.notificationCategoryId ?? null,
        creatorId: input.creatorId ?? null,
        url: input.url ?? null,
        creationTime: now,
      },
    });
    return this.toLegacyItem(result);
  }

  private async listWhere(userId: string, query: NotificationQuery) {
    const where: {
      identityUserId: string;
      seen?: { not: null } | null;
      notificationCategoryId?: string;
      title?: { contains: string; mode: 'insensitive' };
    } = { identityUserId: userId };
    const statusId = query.statusId ?? query.NotificationStatusId;
    if (query.read === 'true') where.seen = { not: null };
    else if (query.read === 'all') delete where.seen;
    else if (query.read === undefined && statusId && this.isUuid(statusId)) {
      const status = await this.prisma.notificationStatuses.findUnique({
        where: { id: statusId },
        select: { status: true },
      });
      if (!status) throw new BadRequestException('Статус уведомления не найден.');
      if (status.status === 1) where.seen = { not: null };
      else if (status.status === 2) delete where.seen;
      else where.seen = null;
    } else {
      where.seen = null;
    }
    const categoryId = query.categoryId ?? query.NotificationCategoryId;
    if (categoryId) {
      if (!this.isUuid(categoryId))
        throw new BadRequestException('Некорректная категория.');
      where.notificationCategoryId = categoryId;
    }
    const search = query.search ?? query.Title;
    if (search?.trim()) where.title = { contains: search.trim(), mode: 'insensitive' };
    return where;
  }

  private integer(
    value: string | undefined,
    fallback: number,
    min: number,
    max: number,
    name: string,
  ) {
    if (value === undefined) return fallback;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < min || parsed > max)
      throw new BadRequestException(`Некорректный параметр ${name}.`);
    return parsed;
  }

  private isUuid(value: string) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    );
  }

  private toLegacyItem(item: {
    id: string;
    title: string | null;
    seen: Date | null;
    identityUserId: string;
    notificationCategoryId: string | null;
    creationTime: Date;
    creatorId: string | null;
    lastModificationTime: Date | null;
    lastModifierId: string | null;
    url: string | null;
    rating?: number | null;
    ratingComment?: string | null;
    notificationCategories?: { name: string | null; style: string | null } | null;
    createdBy?: { name: string | null; surname: string | null } | null;
  }) {
    return {
      Id: item.id,
      Title: item.title,
      Seen: item.seen,
      IdentityUserId: item.identityUserId,
      NotificationCategoryId: item.notificationCategoryId,
      CreationTime: item.creationTime,
      CreatorId: item.creatorId,
      LastModificationTime: item.lastModificationTime,
      LastModifierId: item.lastModifierId,
      Url: item.url,
      Rating: item.rating ?? null,
      Comment: item.ratingComment ?? null,
      CategoryName: item.notificationCategories?.name ?? null,
      CategoryStyle: item.notificationCategories?.style ?? null,
      CategoryNotificationName: item.notificationCategories?.name ?? null,
      CategoryNotificationStyle: item.notificationCategories?.style ?? null,
      StatusNotificationId: '00000000-0000-0000-0000-000000000000',
      CreatorFirstName: item.createdBy?.name ?? null,
      CreatorLastName: item.createdBy?.surname ?? null,
    };
  }
}
