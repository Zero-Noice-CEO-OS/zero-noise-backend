import { IsEnum, IsOptional } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { NotificationTemplateKey } from './create-notification.dto';

export class SendTestNotificationDto {
  @ApiProperty({
    required: false,
    enum: NotificationTemplateKey,
    example: NotificationTemplateKey.Generic,
  })
  @IsOptional()
  @IsEnum(NotificationTemplateKey)
  templateKey?: NotificationTemplateKey;
}
