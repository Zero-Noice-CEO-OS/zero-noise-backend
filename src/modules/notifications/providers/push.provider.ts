import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class PushProvider {
  private readonly logger = new Logger(PushProvider.name);

  deliver(
    userId: string,
    category: string,
    title: string,
    body: string,
  ): Promise<boolean> {
    void category;
    void title;
    void body;
    this.logger.log(
      `[Push Provider Stub] Simulating push delivery to user ${userId}`,
    );
    return Promise.resolve(true);
  }
}
