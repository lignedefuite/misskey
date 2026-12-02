/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import type { PrivatePersonasRepository, NotesRepository } from '@/models/_.js';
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
			id: '650a73a7-fa41-47f3-ad5b-15e9f11a48ca',
		},
		personaHasNotes: {
			message: 'This private persona still has notes.',
			code: 'PRIVATE_PERSONA_HAS_NOTES',
			id: 'aab268f7-4fa7-495e-8d6f-261afc53575e',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		personaId: { type: 'string', format: 'misskey:id' },
	},
	required: ['personaId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.privatePersonasRepository)
		private privatePersonasRepository: PrivatePersonasRepository,
		@Inject(DI.notesRepository)
		private notesRepository: NotesRepository,
	) {
		super(meta, paramDef, async (ps, me) => {
			const persona = await this.privatePersonasRepository.findOneBy({ id: ps.personaId, userId: me.id });
			if (persona == null) throw new ApiError(meta.errors.noSuchPersona);

			const noteCount = await this.notesRepository.countBy({ personaId: persona.id });
			if (noteCount > 0) throw new ApiError(meta.errors.personaHasNotes);

			await this.privatePersonasRepository.delete(persona.id);
		});
	}
}
