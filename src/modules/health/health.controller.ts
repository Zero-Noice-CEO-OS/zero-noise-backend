import { Controller, Get } from '@nestjs/common';
import { HealthService } from './health.service';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator'; // Adjust path if needed

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private healthService: HealthService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Get application health status' })
  @ApiResponse({
    status: 200,
    description: 'Application is running.',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        statusCode: { type: 'number', example: 200 },
        data: {
          type: 'object',
          properties: {
            status: { type: 'string', example: 'ok' },
            timestamp: { type: 'string', example: '2026-07-01T13:47:42.000Z' },
            uptime: { type: 'number', example: 45.2 },
            environment: { type: 'string', example: 'development' },
          },
        },
        timestamp: { type: 'string', example: '2026-07-01T13:47:42.000Z' },
      },
    },
  })
  getHealth() {
    return this.healthService.getHealth();
  }
}
