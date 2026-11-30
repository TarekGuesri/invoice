import { Module } from '@nestjs/common'

import { ExtractionQueueModule } from '../extraction/extraction-queue.module'
import { QuotaModule } from '../quota/quota.module'
import { StorageModule } from '../storage/storage.module'
import { DocumentsController } from './documents.controller'
import { DocumentsService } from './documents.service'

@Module({
	imports: [StorageModule, QuotaModule, ExtractionQueueModule],
	controllers: [DocumentsController],
	providers: [DocumentsService],
})
export class DocumentsModule {}
