import { IsNotEmpty, IsString, IsBoolean, IsOptional, IsIn, IsArray, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

export class PurchaseSubscriptionDto {
  @ApiProperty({ example: 'Founder Pro' })
  @IsNotEmpty()
  @IsString()
  planName!: string;

  @ApiProperty({ example: 'monthly' })
  @IsNotEmpty()
  @IsString()
  billingCycle!: string;

  @ApiProperty({ example: 'Arjun Kumar' })
  @IsNotEmpty()
  @IsString()
  name!: string;

  @ApiProperty({ example: 'arjun@zeronoise.co' })
  @IsNotEmpty()
  @IsString()
  email!: string;

  @ApiProperty({ example: '+919576543210' })
  @IsNotEmpty()
  @IsString()
  mobileNumber!: string;

  @ApiProperty({ example: true })
  @IsNotEmpty()
  @IsBoolean()
  autoRenew!: boolean;

  @ApiProperty({ example: 'pay_success_123' })
  @IsOptional()
  @IsString()
  razorpayPaymentId?: string;

  @ApiProperty({ example: 'order_active_123' })
  @IsOptional()
  @IsString()
  razorpayOrderId?: string;

  @ApiProperty({ example: 'sub_active_123' })
  @IsOptional()
  @IsString()
  razorpaySubscriptionId?: string;

  @ApiProperty({ example: 'sig_123' })
  @IsOptional()
  @IsString()
  razorpaySignature?: string;

  @ApiProperty({ example: 'cod' })
  @IsOptional()
  @IsString()
  method?: string;
}

export class UpgradeSubscriptionDto {
  @ApiProperty({ example: 'Founder Elite' })
  @IsNotEmpty()
  @IsString()
  planName!: string;

  @ApiProperty({ example: 'yearly' })
  @IsNotEmpty()
  @IsString()
  billingCycle!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  razorpayPaymentId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  razorpayOrderId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  razorpaySubscriptionId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  razorpaySignature?: string;
}

export class VerifyStoreReceiptDto {
  @ApiProperty({ enum: ['ios', 'android'] })
  @IsIn(['ios', 'android'])
  platform!: 'ios' | 'android';

  @ApiProperty({ example: 'com.zeronoise.ceoos.founder_pro.yearly' })
  @IsNotEmpty()
  @IsString()
  productId!: string;

  @ApiProperty({ example: 'Founder Pro' })
  @IsNotEmpty()
  @IsString()
  planName!: string;

  @ApiProperty({ example: 'yearly' })
  @IsNotEmpty()
  @IsString()
  billingCycle!: string;

  @ApiProperty()
  @IsNotEmpty()
  @IsString()
  transactionId!: string;

  @ApiProperty()
  @IsNotEmpty()
  @IsString()
  receiptData!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  purchaseToken?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  packageName?: string;
}

export class StorePurchaseItemDto {
  @IsNotEmpty() @IsString() productId!: string;
  @IsNotEmpty() @IsString() transactionId!: string;
  @IsNotEmpty() @IsString() receiptData!: string;
  @IsOptional() @IsString() purchaseToken?: string;
}

export class RestoreStorePurchasesDto {
  @IsIn(['ios', 'android'])
  platform!: 'ios' | 'android';

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StorePurchaseItemDto)
  purchases!: StorePurchaseItemDto[];
}
