/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import type { PrivatePersonasRepository } from '@/models/_.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { IdService } from '@/core/IdService.js';
import { DI } from '@/di-symbols.js';

const MAX_PERSONAS = 20;

export const meta = {
	tags: ['account'],
	requireCredential: true,
	kind: 'write:account',
	limit: { duration: 1000 * 60 * 60, max: 20 },
	errors: {
		tooManyPersonas: {
			message: 'Too many private personas.',
			code: 'TOO_MANY_PRIVATE_PERSONAS',
			id: 'bde9c9f5-7004-4e3c-ac94-687ff78be939',
		},
	},
	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			id: { type: 'string', optional: false, nullable: false, format: 'id' },
			name: { type: 'string', optional: false, nullable: false },
			avatarUrl: { type: 'string', optional: false, nullable: true },
			description: { type: 'string', optional: false, nullable: true },
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		name: { type: 'string', minLength: 1, maxLength: 64 },
		avatarUrl: { type: 'string', nullable: true, maxLength: 512 },
		description: { type: 'string', nullable: true, maxLength: 2048 },
	},
	required: ['name'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.privatePersonasRepository)
		private privatePersonasRepository: PrivatePersonasRepository,
		private idService: IdService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const count = await this.privatePersonasRepository.countBy({ userId: me.id });
			if (count >= MAX_PERSONAS) throw new ApiError(meta.errors.tooManyPersonas);

			const persona = await this.privatePersonasRepository.insertOne({
				id: this.idService.gen(),
				userId: me.id,
				name: ps.name.trim(),
				avatarUrl: ps.avatarUrl ?? null,
				description: ps.description ?? null,
			});

			return {
				id: persona.id,
				name: persona.name,
				avatarUrl: persona.avatarUrl,
				description: persona.description,
			};
		});
	}
}
