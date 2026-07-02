import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class EmailProvider {
  private readonly logger = new Logger(EmailProvider.name);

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
      `[Email Provider Stub] Simulating email delivery to user ${userId}`,
    );
    return Promise.resolve(true);
  }
}
