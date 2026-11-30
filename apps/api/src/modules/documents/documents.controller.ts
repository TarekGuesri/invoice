import {
	Body,
	Controller,
	Get,
	HttpCode,
	HttpStatus,
	Param,
	Post,
	Query,
} from '@nestjs/common'
import {
	ListDocumentsQuerySchema,
	UploadIntentsRequestSchema,
} from '@repo/shared'
import type {
	DocumentDetailResponse,
	DocumentListResponse,
	DocumentResponse,
	ListDocumentsQuery,
	UploadIntentsRequest,
	UploadIntentsResponse,
} from '@repo/shared'

import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe'
import type { AuthUser } from '../auth/auth.types'
import { CurrentUser } from '../auth/current-user.decorator'
import { DocumentsService } from './documents.service'

@Controller('documents')
export class DocumentsController {
	constructor(private readonly documents: DocumentsService) {}

	/** 200, not 201: some files may be duplicates or rejected. */
	@Post('upload-intents')
	@HttpCode(HttpStatus.OK)
	createUploadIntents(
		@CurrentUser() user: AuthUser,
		@Body(new ZodValidationPipe(UploadIntentsRequestSchema))
		body: UploadIntentsRequest
	): Promise<UploadIntentsResponse> {
		return this.documents.createUploadIntents(user, body.files)
	}

	@Post(':id/confirm-upload')
	@HttpCode(HttpStatus.OK)
	async confirmUpload(
		@CurrentUser() user: AuthUser,
		@Param('id') id: string
	): Promise<DocumentResponse> {
		return { document: await this.documents.confirmUpload(user, id) }
	}

	@Get()
	list(
		@CurrentUser() user: AuthUser,
		@Query(new ZodValidationPipe(ListDocumentsQuerySchema))
		query: ListDocumentsQuery
	): Promise<DocumentListResponse> {
		return this.documents.list(user, query)
	}

	@Get(':id')
	get(
		@CurrentUser() user: AuthUser,
		@Param('id') id: string
	): Promise<DocumentDetailResponse> {
		return this.documents.get(user, id)
	}
}
