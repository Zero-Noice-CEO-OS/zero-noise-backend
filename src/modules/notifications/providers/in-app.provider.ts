import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class InAppProvider {
  private readonly logger = new Logger(InAppProvider.name);

  constructor(private prisma: PrismaService) {}

  async deliver(
    userId: string,
    category: string,
    title: string,
    body: string,
    deliveryKey?: string,
  ): Promise<boolean> {
    const typeMap: Record<string, 'REMINDER' | 'NUDGE' | 'SUMMARY' | 'ALERT'> =
      {
        Goal: 'ALERT',
        Review: 'SUMMARY',
        DeepWork: 'REMINDER',
        AI: 'NUDGE',
        Reminder: 'REMINDER',
        System: 'REMINDER',
      };
    const mappedType = typeMap[category] || 'REMINDER';

    try {
      await this.prisma.notification.create({
        data: {
          userId,
          title,
          message: body,
          type: mappedType,
          deliveryKey,
        },
      });
      this.logger.log(`Notification Delivered via In-App for user ${userId}`);
      return true;
    } catch (err) {
      if (deliveryKey && (err as { code?: string }).code === 'P2002') return false;
      const errMsg = err instanceof Error ? err.message : String(err);
      this.logger.error(`Notification Failed via In-App: ${errMsg}`);
      if (deliveryKey) throw err;
      return false;
    }
  }
}
