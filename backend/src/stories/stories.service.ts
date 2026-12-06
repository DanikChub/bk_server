import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { Prisma } from '../generated/prisma/client';
import { Principal } from '../auth/auth.types';
import { PrismaService } from '../database/prisma.service';
import { deleteObject, getObject, putObject } from '../storage/s3';

type Query = Record<string, string | undefined>;
type StoryInput = {
  CoverImageUrl?: string | null;
  OrderIndex?: number;
  GroupName?: string | null;
  Name?: string | null;
  Status?: number;
};
type SlideInput = {
  StoryId?: string;
  ImageUrl?: string | null;
  OrderIndex?: number;
};
type StoryWithSlides = Awaited<
  ReturnType<PrismaService['stories']['findMany']>
>[number] & {
  slides?: Awaited<ReturnType<PrismaService['slides']['findMany']>>;
};

@Injectable()
export class StoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async compatibilityList(principal: Principal, id: string | undefined, query: Query) {
    const host = principal.tenantId === null;
    if (host) this.require(principal, 'StoriesManagement.Get');
    const where = {
      ...(host && query.active !== 'true' ? {} : { status: 1 }),
      ...(id ? { id: this.uuid(id, 'Некорректный идентификатор истории.') } : {}),
      ...(query.group ? { groupName: query.group } : {}),
    };
    const take = this.int(query.take, 100, 1, 200, 'take');
    const skip = this.int(query.skip, 0, 0, 2_147_483_647, 'skip');
    const orderBy = this.orderBy(query.sort, query.direction);
    const [totalCount, stories] = await Promise.all([
      this.prisma.stories.count({ where }),
      this.prisma.stories.findMany({
        where,
        include: { slides: { orderBy: [{ orderIndex: 'asc' }, { id: 'asc' }] } },
        orderBy,
        skip: id ? 0 : skip,
        take: id ? 1 : take,
      }),
    ]);
    if (id && !stories[0]) throw new NotFoundException('История не найдена.');
    if (id) return this.storyDto(stories[0]! as StoryWithSlides);
    return {
      items: stories.map((story) => this.storyDto(story as StoryWithSlides)),
      totalCount,
    };
  }

  async managementList(principal: Principal, query: Query) {
    this.require(principal, 'StoriesManagement.Get');
    const skip = this.int(
      query.skipCount ?? query.skip,
      0,
      0,
      2_147_483_647,
      'skipCount',
    );
    const take = this.int(
      query.maxResultCount ?? query.take,
      10,
      1,
      1000,
      'maxResultCount',
    );
    const orderBy = this.orderByLegacy(query.Sorting ?? query.sorting);
    const [totalCount, items] = await Promise.all([
      this.prisma.stories.count(),
      this.prisma.stories.findMany({ orderBy, skip, take }),
    ]);
    return { totalCount, items: items.map((item) => this.storyDto(item)) };
  }

  async managementAll(principal: Principal) {
    this.require(principal, 'StoriesManagement.Get');
    const stories = await this.prisma.stories.findMany({
      include: { slides: true },
    });
    return stories.map((story) => this.storyDto(story as StoryWithSlides));
  }

  async managementSlides(principal: Principal, storyId: string) {
    this.require(principal, 'StoriesManagement.Get');
    const id = this.uuid(storyId, 'Некорректный идентификатор истории.');
    await this.storyOr404(id);
    const slides = await this.prisma.slides.findMany({
      where: { storyId: id },
    });
    return slides.map((slide) => this.slideDto(slide));
  }

  async managementPagedSlides(principal: Principal, storyId: string, query: Query) {
    this.require(principal, 'StoriesManagement.Get');
    const id = this.uuid(storyId, 'Некорректный идентификатор истории.');
    await this.storyOr404(id);
    const skip = this.int(
      query.skipCount ?? query.skip,
      0,
      0,
      2_147_483_647,
      'skipCount',
    );
    const take = this.int(
      query.maxResultCount ?? query.take,
      10,
      1,
      1000,
      'maxResultCount',
    );
    const sorting = query.Sorting ?? query.sorting;
    const orderBy = sorting?.trim() ? this.orderBySlideLegacy(sorting) : undefined;
    const where = { storyId: id };
    const [totalCount, slides] = await Promise.all([
      this.prisma.slides.count({ where }),
      this.prisma.slides.findMany({ where, orderBy, skip, take }),
    ]);
    return { totalCount, items: slides.map((slide) => this.slideDto(slide)) };
  }

  async getManagementSlide(principal: Principal, slideId: string) {
    this.require(principal, 'StoriesManagement.Get');
    const id = this.uuid(slideId, 'Некорректный идентификатор слайда.');
    const slide = await this.prisma.slides.findUnique({ where: { id } });
    if (!slide) throw new NotFoundException('Слайд не найден.');
    return this.slideDto(slide);
  }

  async managementSlideForStory(principal: Principal, storyId: string, slideId: string) {
    this.require(principal, 'StoriesManagement.Get');
    const parentId = this.uuid(storyId, 'Некорректный идентификатор истории.');
    const id = this.uuid(slideId, 'Некорректный идентификатор слайда.');
    const slide = await this.prisma.slides.findFirst({
      where: { id, storyId: parentId },
    });
    if (!slide) throw new NotFoundException('Слайд не найден.');
    return this.slideDto(slide);
  }

  async pagedSlides(
    principal: Principal,
    storyId: string,
    slideId: string | undefined,
    query: Query,
  ) {
    const id = this.uuid(storyId, 'Некорректный идентификатор истории.');
    const story = await this.storyOr404(id);
    if (principal.tenantId !== null && story.status !== 1)
      throw new NotFoundException('История не найдена.');
    if (principal.tenantId === null) this.require(principal, 'StoriesManagement.Get');
    if (slideId && slideId !== 'new') {
      const slide = await this.prisma.slides.findFirst({
        where: {
          id: this.uuid(slideId, 'Некорректный идентификатор слайда.'),
          storyId: id,
        },
      });
      if (!slide) throw new NotFoundException('Слайд не найден.');
      return this.slideDto(slide);
    }
    const skip = this.int(query.skip, 0, 0, 2_147_483_647, 'skip');
    const take = this.int(query.take, 100, 1, 200, 'take');
    const [totalCount, slides] = await Promise.all([
      this.prisma.slides.count({ where: { storyId: id } }),
      this.prisma.slides.findMany({
        where: { storyId: id },
        orderBy: [{ orderIndex: 'asc' }, { id: 'asc' }],
        skip,
        take,
      }),
    ]);
    return { items: slides.map((slide) => this.slideDto(slide)), totalCount };
  }

  async createStory(principal: Principal, body: unknown) {
    this.require(principal, 'StoriesManagement.Create');
    const input = this.storyInput(body, false);
    const story = await this.prisma.stories.create({
      data: {
        id: randomUUID(),
        coverImageUrl: input.CoverImageUrl ?? null,
        orderIndex: input.OrderIndex ?? 0,
        groupName: input.GroupName ?? null,
        name: input.Name ?? null,
        status: input.Status ?? 0,
        creationTime: new Date(),
        creatorId: principal.id,
      },
    });
    return this.storyDto(story);
  }

  async updateStory(principal: Principal, id: string, body: unknown) {
    this.require(principal, 'StoriesManagement.Edit');
    const storyId = this.uuid(id, 'Некорректный идентификатор истории.');
    const input = this.storyInput(body, true);
    if (input.Id && input.Id !== storyId)
      throw new BadRequestException('Идентификатор истории не совпадает с маршрутом.');
    return this.prisma.transaction(async (tx) => {
      const story = await tx.stories.findUnique({ where: { id: storyId } });
      if (!story) throw new NotFoundException('История не найдена.');
      if (
        input.CoverImageUrl !== undefined &&
        input.CoverImageUrl !== story.coverImageUrl
      )
        await this.enqueueCleanup(tx, story.id, story.coverImageUrl);
      const updated = await tx.stories.update({
        where: { id: storyId },
        data: {
          ...(input.CoverImageUrl !== undefined
            ? { coverImageUrl: input.CoverImageUrl }
            : {}),
          ...(input.OrderIndex !== undefined ? { orderIndex: input.OrderIndex } : {}),
          ...(input.GroupName !== undefined ? { groupName: input.GroupName } : {}),
          ...(input.Name !== undefined ? { name: input.Name } : {}),
          ...(input.Status !== undefined ? { status: input.Status } : {}),
          lastModificationTime: new Date(),
          lastModifierId: principal.id,
        },
      });
      return this.storyDto(updated);
    });
  }

  async deleteStory(principal: Principal, id: string) {
    this.require(principal, 'StoriesManagement.Delete');
    const storyId = this.uuid(id, 'Некорректный идентификатор истории.');
    return this.prisma.transaction(async (tx) => {
      const story = await tx.stories.findUnique({
        where: { id: storyId },
        include: { slides: true },
      });
      if (!story) throw new NotFoundException('История не найдена.');
      await tx.stories.delete({ where: { id: storyId } });
      for (const slide of story.slides)
        await this.enqueueCleanup(tx, slide.id, slide.imageUrl);
      await this.enqueueCleanup(tx, story.id, story.coverImageUrl);
      return { ok: true };
    });
  }

  async createSlide(principal: Principal, storyId: string, body: unknown) {
    this.require(principal, 'StoriesManagement.Create');
    const parentId = this.uuid(storyId, 'Некорректный идентификатор истории.');
    const input = this.slideInput(body, false);
    if (input.StoryId && input.StoryId !== parentId)
      throw new BadRequestException('История не совпадает с маршрутом.');
    await this.storyOr404(parentId);
    const slide = await this.prisma.slides.create({
      data: {
        id: randomUUID(),
        storyId: parentId,
        imageUrl: input.ImageUrl ?? null,
        orderIndex: input.OrderIndex ?? 0,
        creationTime: new Date(),
        creatorId: principal.id,
      },
    });
    return this.slideDto(slide);
  }

  async updateSlide(
    principal: Principal,
    storyId: string,
    slideId: string,
    body: unknown,
  ) {
    this.require(principal, 'StoriesManagement.Edit');
    const parentId = this.uuid(storyId, 'Некорректный идентификатор истории.');
    const id = this.uuid(slideId, 'Некорректный идентификатор слайда.');
    const input = this.slideInput(body, true);
    if (
      input.StoryId &&
      !(await this.prisma.stories.findUnique({
        where: { id: input.StoryId },
        select: { id: true },
      }))
    )
      throw new NotFoundException('Целевая история не найдена.');
    return this.prisma.transaction(async (tx) => {
      const slide = await tx.slides.findFirst({ where: { id, storyId: parentId } });
      if (!slide) throw new NotFoundException('Слайд не найден.');
      if (input.ImageUrl !== undefined && input.ImageUrl !== slide.imageUrl)
        await this.enqueueCleanup(tx, slide.id, slide.imageUrl);
      const updated = await tx.slides.update({
        where: { id },
        data: {
          ...(input.StoryId ? { storyId: input.StoryId } : {}),
          ...(input.ImageUrl !== undefined ? { imageUrl: input.ImageUrl } : {}),
          ...(input.OrderIndex !== undefined ? { orderIndex: input.OrderIndex } : {}),
          lastModificationTime: new Date(),
          lastModifierId: principal.id,
        },
      });
      return this.slideDto(updated);
    });
  }

  async deleteSlide(principal: Principal, storyId: string, slideId: string) {
    this.require(principal, 'StoriesManagement.Delete');
    const parentId = this.uuid(storyId, 'Некорректный идентификатор истории.');
    const id = this.uuid(slideId, 'Некорректный идентификатор слайда.');
    return this.prisma.transaction(async (tx) => {
      const slide = await tx.slides.findFirst({ where: { id, storyId: parentId } });
      if (!slide) throw new NotFoundException('Слайд не найден.');
      await tx.slides.delete({ where: { id } });
      await this.enqueueCleanup(tx, id, slide.imageUrl);
      return { ok: true };
    });
  }

  async publicList(principal: Principal, query: Query) {
    const skip = this.int(
      query.skipCount ?? query.skip,
      0,
      0,
      2_147_483_647,
      'skipCount',
    );
    const take = this.int(
      query.maxResultCount ?? query.take,
      10,
      1,
      1000,
      'maxResultCount',
    );
    const where = {
      status: 1,
      ...(query.groupName ? { groupName: query.groupName } : {}),
    };
    const sorting = this.orderByLegacy(query.Sorting ?? query.sorting);
    const [totalCount, items] = await Promise.all([
      this.prisma.stories.count({ where }),
      this.prisma.stories.findMany({
        where,
        include: { slides: true },
        orderBy: sorting,
        skip,
        take,
      }),
    ]);
    void principal;
    return {
      totalCount,
      items: items.map((story) => this.storyDto(story as StoryWithSlides)),
    };
  }

  async publicAll() {
    const items = await this.prisma.stories.findMany({
      include: { slides: true },
    });
    return items.map((story) => this.storyDto(story as StoryWithSlides));
  }

  async activeByGroup(name: string) {
    const stories = await this.prisma.stories.findMany({
      where: { groupName: name, status: 1 },
    });
    return stories.map((story) => this.storyDto(story));
  }

  async upload(principal: Principal, file: StoryImageUpload | undefined) {
    this.require(principal, 'StoriesManagement.Create');
    if (!file?.buffer?.length) throw new BadRequestException('Изображение отсутствует.');
    if (file.size > 5 * 1024 * 1024)
      throw new BadRequestException('Изображение больше 5 МБ.');
    const contentType = this.detectImage(file.buffer);
    if (!contentType) throw new BadRequestException('Поддерживаются PNG, JPEG и WebP.');
    if (!file.originalname || file.originalname.length > 1024)
      throw new BadRequestException('Недопустимое имя файла.');
    const id = randomUUID();
    await putObject('stories', null, id, file.buffer, contentType);
    try {
      await this.prisma.uploadedFiles.create({
        data: {
          id,
          title: file.originalname,
          fileName: file.originalname,
          originalFileName: file.originalname,
          contentType,
          sizeInBytes: BigInt(file.size),
          creationTime: new Date(),
          creatorId: principal.id,
          storageProvider: 'S3',
        },
      });
    } catch (error) {
      try {
        if (
          !(await this.prisma.uploadedFiles.findUnique({
            where: { id },
            select: { id: true },
          }))
        )
          await deleteObject('stories', null, id);
      } catch {
        await this.enqueueCleanupOutsideTransaction(id);
      }
      throw error;
    }
    return { Id: id, id, url: `/api/v1/assets/stories/${id}` };
  }

  async download(id: string) {
    const fileId = this.uuid(id, 'Некорректный идентификатор файла.');
    const file = await this.prisma.uploadedFiles.findUnique({
      where: { id: fileId },
      select: { contentType: true },
    });
    const body: Readable = await getObject('stories', null, fileId);
    return { body, contentType: file?.contentType ?? 'image/jpeg' };
  }

  private require(principal: Principal, permission: string) {
    if (
      !principal.permissions.includes('StoriesManagement') ||
      !principal.permissions.includes(permission)
    )
      throw new ForbiddenException('Недостаточно прав.');
  }

  private async storyOr404(id: string) {
    const story = await this.prisma.stories.findUnique({ where: { id } });
    if (!story) throw new NotFoundException('История не найдена.');
    return story;
  }

  private storyInput(body: unknown, partial: boolean): StoryInput & { Id?: string } {
    const value = this.object(body);
    const allowed = ['Id', 'CoverImageUrl', 'OrderIndex', 'GroupName', 'Name', 'Status'];
    this.only(value, allowed);
    const result: StoryInput & { Id?: string } = {};
    if (value.Id !== undefined)
      result.Id = this.uuid(value.Id, 'Некорректный идентификатор истории.');
    if (value.CoverImageUrl !== undefined)
      result.CoverImageUrl =
        value.CoverImageUrl === null
          ? null
          : this.string(value.CoverImageUrl, 'CoverImageUrl', 2000);
    if (value.OrderIndex !== undefined)
      result.OrderIndex = this.intValue(value.OrderIndex, 'OrderIndex');
    if (value.GroupName !== undefined)
      result.GroupName =
        value.GroupName === null ? null : this.string(value.GroupName, 'GroupName', 1000);
    if (value.Name !== undefined)
      result.Name = value.Name === null ? null : this.string(value.Name, 'Name', 1000);
    if (value.Status !== undefined) {
      result.Status = this.intValue(value.Status, 'Status');
      if (![0, 1].includes(result.Status))
        throw new BadRequestException('Некорректный статус истории.');
    }
    if (partial && Object.keys(result).filter((key) => key !== 'Id').length === 0)
      throw new BadRequestException('Нет изменений.');
    return result;
  }

  private slideInput(body: unknown, partial: boolean): SlideInput {
    const value = this.object(body);
    this.only(value, ['StoryId', 'ImageUrl', 'OrderIndex']);
    const result: SlideInput = {};
    if (value.StoryId !== undefined)
      result.StoryId = this.uuid(value.StoryId, 'Некорректный идентификатор истории.');
    if (value.ImageUrl !== undefined)
      result.ImageUrl =
        value.ImageUrl === null ? null : this.string(value.ImageUrl, 'ImageUrl', 2000);
    if (value.OrderIndex !== undefined)
      result.OrderIndex = this.intValue(value.OrderIndex, 'OrderIndex');
    if (partial && !Object.keys(result).length)
      throw new BadRequestException('Нет изменений.');
    return result;
  }

  private object(value: unknown): Record<string, unknown> {
    if (typeof value !== 'object' || value === null || Array.isArray(value))
      throw new BadRequestException('Ожидался JSON-объект.');
    return value as Record<string, unknown>;
  }

  private only(value: Record<string, unknown>, keys: string[]) {
    if (Object.keys(value).some((key) => !keys.includes(key)))
      throw new BadRequestException('Переданы неизвестные поля.');
  }

  private string(value: unknown, name: string, max: number) {
    if (typeof value !== 'string' || value.length > max)
      throw new BadRequestException(`Некорректное поле ${name}.`);
    return value;
  }

  private intValue(value: unknown, name: string) {
    if (!Number.isInteger(value))
      throw new BadRequestException(`Некорректное поле ${name}.`);
    return value as number;
  }

  private int(
    value: string | undefined,
    fallback: number,
    min: number,
    max: number,
    name: string,
  ) {
    if (value === undefined || value === '') return fallback;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < min || parsed > max)
      throw new BadRequestException(`Некорректный параметр ${name}.`);
    return parsed;
  }

  private uuid(value: unknown, message: string) {
    if (
      typeof value !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        value,
      )
    )
      throw new BadRequestException(message);
    return value;
  }

  private orderBy(
    sort: string | undefined,
    direction: string | undefined,
  ): Prisma.StoriesOrderByWithRelationInput[] {
    const fields: Record<string, string> = {
      order: 'orderIndex',
      name: 'name',
      group: 'groupName',
    };
    const field = fields[sort ?? 'order'];
    if (!field) throw new BadRequestException('Неизвестная сортировка.');
    return [
      {
        [field]: direction === 'desc' ? 'desc' : 'asc',
      } as Prisma.StoriesOrderByWithRelationInput,
      { id: 'asc' },
    ];
  }

  private orderByLegacy(
    sorting: string | undefined,
  ): Prisma.StoriesOrderByWithRelationInput[] {
    if (!sorting?.trim()) return [{ orderIndex: 'asc' }, { id: 'asc' }];
    const [name, direction] = sorting.trim().split(/\s+/);
    const fields: Record<string, string> = {
      OrderIndex: 'orderIndex',
      orderIndex: 'orderIndex',
      Name: 'name',
      name: 'name',
      GroupName: 'groupName',
      groupName: 'groupName',
      CreationTime: 'creationTime',
      creationTime: 'creationTime',
    };
    const field = fields[name ?? ''];
    if (!field || (direction && !['asc', 'desc'].includes(direction.toLowerCase())))
      throw new BadRequestException('Неизвестная сортировка.');
    return [
      {
        [field]: direction?.toLowerCase() === 'desc' ? 'desc' : 'asc',
      } as Prisma.StoriesOrderByWithRelationInput,
      { id: 'asc' },
    ];
  }

  private orderBySlideLegacy(
    sorting: string | undefined,
  ): Prisma.SlidesOrderByWithRelationInput[] {
    if (!sorting?.trim()) return [{ orderIndex: 'asc' }, { id: 'asc' }];
    const [name, direction] = sorting.trim().split(/\s+/);
    const fields: Record<string, string> = {
      OrderIndex: 'orderIndex',
      orderIndex: 'orderIndex',
      CreationTime: 'creationTime',
      creationTime: 'creationTime',
      ImageUrl: 'imageUrl',
      imageUrl: 'imageUrl',
    };
    const field = fields[name ?? ''];
    if (!field || (direction && !['asc', 'desc'].includes(direction.toLowerCase())))
      throw new BadRequestException('Неизвестная сортировка.');
    return [
      {
        [field]: direction?.toLowerCase() === 'desc' ? 'desc' : 'asc',
      } as Prisma.SlidesOrderByWithRelationInput,
      { id: 'asc' },
    ];
  }

  private storyDto(story: StoryWithSlides | Record<string, unknown>) {
    const item = story as Record<string, unknown>;
    return {
      Id: item.id,
      CoverImageUrl: item.coverImageUrl,
      OrderIndex: item.orderIndex,
      GroupName: item.groupName,
      Name: item.name,
      Status: item.status,
      CreationTime: item.creationTime,
      CreatorId: item.creatorId,
      LastModificationTime: item.lastModificationTime,
      LastModifierId: item.lastModifierId,
      ...('slides' in item
        ? {
            Slides: (item.slides as Record<string, unknown>[]).map((slide) =>
              this.slideDto(slide),
            ),
          }
        : {}),
    };
  }

  private slideDto(item: Record<string, unknown>) {
    return {
      Id: item.id,
      StoryId: item.storyId,
      ImageUrl: item.imageUrl,
      OrderIndex: item.orderIndex,
      CreationTime: item.creationTime,
      CreatorId: item.creatorId,
      LastModificationTime: item.lastModificationTime,
      LastModifierId: item.lastModifierId,
    };
  }

  private imageId(value: unknown) {
    const id = String(value ?? '')
      .split('?')[0]
      ?.replace(/\/$/, '')
      .split('/')
      .at(-1);
    return typeof id === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        id,
      )
      ? id
      : null;
  }

  private async enqueueCleanup(
    tx: Parameters<Parameters<PrismaService['transaction']>[0]>[0],
    rowId: string,
    imageUrl: unknown,
  ) {
    const ids = new Set(
      [rowId, this.imageId(imageUrl)].filter((id): id is string => Boolean(id)),
    );
    for (const id of ids) {
      await tx.$executeRawUnsafe(
        `INSERT INTO "NextJobs" ("Id","Kind","Payload")
         VALUES ($1,'story.delete-image',$2::jsonb)`,
        randomUUID(),
        JSON.stringify({ id }),
      );
    }
  }

  private async enqueueCleanupOutsideTransaction(id: string) {
    try {
      await this.prisma.$executeRawUnsafe(
        `INSERT INTO "NextJobs" ("Id","Kind","Payload")
         VALUES ($1,'story.delete-image',$2::jsonb)`,
        randomUUID(),
        JSON.stringify({ id }),
      );
    } catch {
      // Preserve the metadata failure while leaving the S3 object for operator cleanup.
    }
  }

  private detectImage(buffer: Buffer) {
    if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
      return 'image/png';
    if (buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255) return 'image/jpeg';
    if (
      buffer.subarray(0, 4).toString() === 'RIFF' &&
      buffer.subarray(8, 12).toString() === 'WEBP'
    )
      return 'image/webp';
    return null;
  }
}

export interface StoryImageUpload {
  originalname: string;
  size: number;
  buffer: Buffer;
}
