import { Controller, Get, Post, Patch, Delete, Body, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { SubscriptionService } from '../service/subscription.service';
import { PurchaseSubscriptionDto, RestoreStorePurchasesDto, UpgradeSubscriptionDto, VerifyStoreReceiptDto } from '../dto/subscription.dto';

@ApiTags('Subscriptions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('subscriptions')
export class SubscriptionController {
  constructor(private readonly subService: SubscriptionService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get current subscription details and metrics' })
  async getDetails(@CurrentUser('id') userId: string) {
    return this.subService.getSubscriptionDetails(userId);
  }

  @Post('purchase')
  @ApiOperation({ summary: 'Initiate or complete a plan subscription purchase' })
  async purchase(
    @CurrentUser('id') userId: string,
    @Body() dto: PurchaseSubscriptionDto,
  ) {
    return this.subService.purchaseSubscription(userId, dto);
  }

  @Post('calculate-upgrade')
  @ApiOperation({ summary: 'Calculate prorated cost to upgrade subscription' })
  async calculateUpgrade(
    @CurrentUser('id') userId: string,
    @Body() dto: UpgradeSubscriptionDto,
  ) {
    return this.subService.calculateProratedDiff(userId, dto.planName, dto.billingCycle);
  }

  @Post('upgrade')
  @ApiOperation({ summary: 'Upgrade subscription plan directly' })
  async upgrade(
    @CurrentUser('id') userId: string,
    @Body() dto: UpgradeSubscriptionDto,
  ) {
    return this.subService.upgradeSubscription(userId, dto.planName, dto.billingCycle, {
      razorpayPaymentId: dto.razorpayPaymentId,
      razorpayOrderId: dto.razorpayOrderId,
      razorpaySubscriptionId: dto.razorpaySubscriptionId,
      razorpaySignature: dto.razorpaySignature,
    });
  }

  @Post('cancel')
  @ApiOperation({ summary: 'Cancel future auto renewal plans' })
  async cancel(@CurrentUser('id') userId: string) {
    return this.subService.cancelSubscription(userId);
  }

  @Post('autorenew')
  @ApiOperation({ summary: 'Toggle auto renewal of subscription' })
  async toggleAutoRenew(
    @CurrentUser('id') userId: string,
    @Body() dto: { autoRenew: boolean },
  ) {
    return this.subService.toggleAutoRenew(userId, dto.autoRenew);
  }

  @Post('verify-store-receipt')
  @ApiOperation({ summary: 'Verify Apple App Store or Google Play receipt and activate subscription' })
  async verifyStoreReceipt(
    @CurrentUser('id') userId: string,
    @Body() dto: VerifyStoreReceiptDto,
  ) {
    return this.subService.verifyStoreReceipt(userId, dto);
  }

  @Post('restore-store-purchases')
  @ApiOperation({ summary: 'Restore Apple App Store or Google Play purchases' })
  async restoreStorePurchases(
    @CurrentUser('id') userId: string,
    @Body() dto: RestoreStorePurchasesDto,
  ) {
    return this.subService.restoreStorePurchases(userId, dto);
  }
}
