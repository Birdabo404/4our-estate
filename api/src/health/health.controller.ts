import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';

import { Public } from '../auth/decorators.js';
import { unavailable } from '../common/api.exception.js';
import { ApiEnvelope, ApiErrorResponses } from '../openapi/envelope.js';
import { HealthStatus } from '../openapi/models.dto.js';
import { PrismaService } from '../prisma/prisma.service.js';

const DB_TIMEOUT_MS = 3_000;

@ApiTags('Health')
@ApiErrorResponses()
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @ApiOperation({
    summary:
      'Public. Check the process and the database. Answers 503 when the database does not reply within 3 seconds.',
  })
  @ApiEnvelope(HealthStatus)
  @Get()
  async get(): Promise<{ status: 'ok'; db: 'up' }> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('timeout')), DB_TIMEOUT_MS);
    });
    try {
      await Promise.race([this.prisma.$queryRaw`SELECT 1`, timeout]);
    } catch {
      throw unavailable('The database is not reachable.');
    } finally {
      clearTimeout(timer);
    }
    return { status: 'ok', db: 'up' };
  }
}
