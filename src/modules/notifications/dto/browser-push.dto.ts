import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class PushStatusDto {
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  endpoint?: string;
}

export class PushEndpointDto {
  @IsString()
  @MaxLength(2048)
  endpoint!: string;
}

export class BrowserPushSubscriptionDto extends PushEndpointDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{87}$/)
  p256dh!: string;

  @IsString()
  @Matches(/^[A-Za-z0-9_-]{22}$/)
  auth!: string;
}
