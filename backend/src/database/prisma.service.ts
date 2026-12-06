import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '../generated/prisma/client';
import { DatabaseService } from './database.service';

export type TransactionClient = Prisma.TransactionClient;
export type DataClient = TransactionClient | PrismaService;

@Injectable()
export class PrismaService extends PrismaClient implements OnApplicationShutdown {
  constructor(database: DatabaseService) {
    super({ adapter: new PrismaPg(database.pool) });
  }

  transaction<Result>(work: (transaction: TransactionClient) => Promise<Result>) {
    return this.$transaction(work, {
      maxWait: 5000,
      timeout: 15000,
    });
  }

  async onApplicationShutdown() {
    await this.$disconnect();
  }
}
