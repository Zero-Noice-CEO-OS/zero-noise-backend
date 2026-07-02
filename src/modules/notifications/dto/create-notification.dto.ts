import { IsEnum, IsNotEmpty, IsObject } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export enum NotificationTemplateKey {
  GoalCompleted = 'GoalCompleted',
  GoalAtRisk = 'GoalAtRisk',
  DeepWorkReminder = 'DeepWorkReminder',
  ReviewReady = 'ReviewReady',
  AIInsight = 'AIInsight',
  Generic = 'Generic',
}

export class CreateNotificationDto {
  @ApiProperty({
    enum: NotificationTemplateKey,
    example: NotificationTemplateKey.Generic,
  })
  @IsNotEmpty()
  @IsEnum(NotificationTemplateKey)
  templateKey!: NotificationTemplateKey;

  @ApiProperty({ example: { title: 'Hello', body: 'Test' } })
  @IsNotEmpty()
  @IsObject()
  data!: Record<string, any>;
}
