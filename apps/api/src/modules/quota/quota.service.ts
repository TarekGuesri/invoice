import { Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Prisma, Role } from '@repo/db'
import type { Usage } from '@repo/shared'

import type { ApiEnv } from '../../config/env'
import { PrismaService } from '../prisma/prisma.service'

/** `YYYY-MM-DD` of the UTC day; quotas reset at midnight UTC. */
export function utcDay(now = new Date()) {
	return now.toISOString().slice(0, 10)
}

/**
 * Daily upload quota per user (F11). A document counts when its upload
 * intent is created; duplicates and re-sent intents don't.
 */
@Injectable()
export class QuotaService {
	private readonly limits: Record<Role, number>

	constructor(
		private readonly prisma: PrismaService,
		config: ConfigService<ApiEnv, true>
	) {
		this.limits = {
			USER: config.get('QUOTA_USER_DAILY', { infer: true }),
			DEMO: config.get('QUOTA_DEMO_DAILY', { infer: true }),
		}
	}

	limitFor(role: Role) {
		return this.limits[role]
	}

	async usage(userId: string, role: Role, day = utcDay()): Promise<Usage> {
		const counter = await this.prisma.usageCounter.findUnique({
			where: { userId_day: { userId, day: new Date(day) } },
		})
		return {
			day,
			uploads: counter?.uploads ?? 0,
			limit: this.limitFor(role),
		}
	}

	/**
	 * Returns today's count and locks the counter row until the transaction
	 * ends, so concurrent upload requests of one user can't both spend the
	 * last slots.
	 */
	async lockCounter(
		tx: Prisma.TransactionClient,
		userId: string,
		day: string
	): Promise<number> {
		await tx.$executeRaw`
			INSERT INTO "UsageCounter" ("userId", "day", "uploads")
			VALUES (${userId}, ${day}::date, 0)
			ON CONFLICT DO NOTHING`
		const [row] = await tx.$queryRaw<{ uploads: number }[]>`
			SELECT "uploads" FROM "UsageCounter"
			WHERE "userId" = ${userId} AND "day" = ${day}::date
			FOR UPDATE`
		return row?.uploads ?? 0
	}

	async setCount(
		tx: Prisma.TransactionClient,
		userId: string,
		day: string,
		uploads: number
	) {
		await tx.usageCounter.update({
			where: { userId_day: { userId, day: new Date(day) } },
			data: { uploads },
		})
	}
}
