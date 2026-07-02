import { IsEnum, IsNotEmpty } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { NotificationTemplateKey } from './create-notification.dto';

export class SendTestNotificationDto {
  @ApiProperty({
    enum: NotificationTemplateKey,
    example: NotificationTemplateKey.Generic,
  })
  @IsNotEmpty()
  @IsEnum(NotificationTemplateKey)
  templateKey!: NotificationTemplateKey;
}
