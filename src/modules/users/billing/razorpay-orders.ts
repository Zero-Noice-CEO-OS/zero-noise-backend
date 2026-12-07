import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

const orderSchema = z.object({ id: z.string().regex(/^order_\w+$/), amount: z.number().int(), currency: z.string() });
const paymentSchema = z.object({
  id: z.string(), order_id: z.string(), amount: z.number().int(), currency: z.string(), status: z.string(),
});

@Injectable()
export class RazorpayOrders {
  get key() {
    const key = process.env.RAZORPAY_KEY_ID;
    if (!key || !process.env.RAZORPAY_KEY_SECRET) {
      throw new ServiceUnavailableException('Razorpay checkout is unavailable.');
    }
    return key;
  }

  async create(amount: number, receipt: string) {
    const result = orderSchema.safeParse(await this.request('orders', { amount, currency: 'INR', receipt }));
    if (!result.success || result.data.amount !== amount || result.data.currency !== 'INR') {
      throw new ServiceUnavailableException('Could not initialize the exact checkout amount.');
    }
    return result.data.id;
  }

  async verify(orderId: string, paymentId: string, signature: string, amount: number) {
    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (!secret) throw new ServiceUnavailableException('Razorpay checkout is unavailable.');
    if (!/^pay_\w+$/.test(paymentId) || !/^[0-9a-fA-F]{64}$/.test(signature)) {
      throw new BadRequestException('Invalid checkout confirmation.');
    }
    const expected = createHmac('sha256', secret).update(orderId + '|' + paymentId).digest();
    if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) {
      throw new BadRequestException('Invalid checkout confirmation.');
    }
    const result = paymentSchema.safeParse(await this.request('payments/' + paymentId));
    if (!result.success || result.data.status !== 'captured' || result.data.order_id !== orderId ||
        result.data.id !== paymentId || result.data.currency !== 'INR' || result.data.amount !== amount) {
      throw new BadRequestException('Payment is not captured for this amount. Retry confirmation after capture.');
    }
  }

  private async request(path: string, data?: object): Promise<unknown> {
    const authorization = Buffer.from(this.key + ':' + process.env.RAZORPAY_KEY_SECRET).toString('base64');
    try {
      const response = await fetch('https://api.razorpay.com/v1/' + path, {
        method: data ? 'POST' : 'GET',
        headers: { Authorization: 'Basic ' + authorization, 'Content-Type': 'application/json' },
        body: data ? JSON.stringify(data) : undefined,
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error('Razorpay request failed');
      return await response.json() as unknown;
    } catch {
      throw new ServiceUnavailableException('Could not reach Razorpay. Try again.');
    }
  }
}
