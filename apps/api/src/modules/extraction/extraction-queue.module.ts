import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'

import { EXTRACTION_QUEUE } from './extraction.constants'

/** The extraction queue, shared by the API (producer) and the worker. */
@Module({
	imports: [
		BullModule.registerQueue({
			name: EXTRACTION_QUEUE,
			// Redis Cloud's free tier has 30 MB, so finished jobs are trimmed.
			defaultJobOptions: {
				removeOnComplete: { count: 100 },
				removeOnFail: { count: 100 },
			},
		}),
	],
	exports: [BullModule],
})
export class ExtractionQueueModule {}
