import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import * as webPush from 'web-push';
import { PrismaService } from '../../../prisma/prisma.service';
import { BrowserPushSubscriptionDto } from '../dto/browser-push.dto';

function supportsPushEndpoint(endpoint: string) {
  try {
    const { protocol, hostname, username, password, port } = new URL(endpoint);
    const trustedHosts = ['fcm.googleapis.com', 'push.services.mozilla.com', 'push.apple.com', 'notify.windows.com'];
    return protocol === 'https:' && !port && !username && !password &&
      trustedHosts.some((host) => hostname === host || (host !== 'fcm.googleapis.com' && hostname.endsWith(`.${host}`)));
  } catch {
    return false;
  }
}

@Injectable()
export class PushProvider {
  private readonly logger = new Logger(PushProvider.name);

  constructor(private readonly prisma: PrismaService) {}

  private getCredentials() {
    const { WEB_PUSH_PUBLIC_KEY: publicKey, WEB_PUSH_PRIVATE_KEY: privateKey, WEB_PUSH_SUBJECT: subject } = process.env;
    return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
  }

  async status(userId: string, endpoint?: string) {
    const registered = endpoint
      ? await this.prisma.browserPushSubscription.findFirst({ where: { userId, endpoint }, select: { endpoint: true } })
      : null;
    return { enabled: !!registered, publicKey: this.getCredentials()?.publicKey ?? null };
  }

  async subscribe(userId: string, { endpoint, auth, p256dh }: BrowserPushSubscriptionDto) {
    if (!this.getCredentials()) throw new ServiceUnavailableException('Browser push is not configured.');
    if (!supportsPushEndpoint(endpoint)) throw new BadRequestException('Unsupported browser push endpoint.');
    await this.prisma.browserPushSubscription.upsert({
      where: { endpoint },
      create: { userId, endpoint, auth, p256dh },
      update: { userId, auth, p256dh },
    });
    return { enabled: true };
  }

  async unsubscribe(userId: string, endpoint: string) {
    await this.prisma.browserPushSubscription.deleteMany({ where: { userId, endpoint } });
    return { enabled: false };
  }

  async deliver(userId: string, title: string, body: string, tag?: string) {
    const vapidDetails = this.getCredentials();
    if (!vapidDetails) return;

    try {
      const subscriptions = await this.prisma.browserPushSubscription.findMany({ where: { userId } });
      await Promise.all(subscriptions.map(async ({ endpoint, auth, p256dh }) => {
        try {
          await webPush.sendNotification(
            { endpoint, keys: { auth, p256dh } },
            JSON.stringify({ title, body, tag }),
            { vapidDetails, TTL: 3600, timeout: 5000 },
          );
        } catch (error) {
          const status = (error as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) {
            await this.prisma.browserPushSubscription.deleteMany({ where: { userId, endpoint, auth, p256dh } });
          } else {
            this.logger.warn(`Browser push delivery failed${status ? ` (HTTP ${status})` : ''}.`);
          }
        }
      }));
    } catch {
      this.logger.warn('Browser push subscriptions could not be processed.');
    }
  }
}
