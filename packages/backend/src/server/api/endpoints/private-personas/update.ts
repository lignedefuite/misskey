/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import type { PrivatePersonasRepository } from '@/models/_.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { DI } from '@/di-symbols.js';

export const meta = {
	tags: ['account'],
	requireCredential: true,
	kind: 'write:account',
	errors: {
		noSuchPersona: {
			message: 'No such private persona.',
			code: 'NO_SUCH_PRIVATE_PERSONA',
			id: '3d9f33bf-f6d0-437c-bbea-2d285efa9ee1',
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
		personaId: { type: 'string', format: 'misskey:id' },
		name: { type: 'string', minLength: 1, maxLength: 64 },
		avatarUrl: { type: 'string', nullable: true, maxLength: 512 },
		description: { type: 'string', nullable: true, maxLength: 2048 },
	},
	required: ['personaId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.privatePersonasRepository)
		private privatePersonasRepository: PrivatePersonasRepository,
	) {
		super(meta, paramDef, async (ps, me) => {
			const persona = await this.privatePersonasRepository.findOneBy({ id: ps.personaId, userId: me.id });
			if (persona == null) throw new ApiError(meta.errors.noSuchPersona);

			const patch: Partial<typeof persona> = {};
			if (ps.name != null) patch.name = ps.name.trim();
			if (ps.avatarUrl !== undefined) patch.avatarUrl = ps.avatarUrl;
			if (ps.description !== undefined) patch.description = ps.description;
			if (Object.keys(patch).length > 0) {
				await this.privatePersonasRepository.update(persona.id, patch);
			}
			const updated = await this.privatePersonasRepository.findOneByOrFail({ id: persona.id });
			return {
				id: updated.id,
				name: updated.name,
				avatarUrl: updated.avatarUrl,
				description: updated.description,
			};
		});
	}
}
