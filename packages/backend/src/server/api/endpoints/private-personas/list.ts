/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import type { PrivatePersonasRepository } from '@/models/_.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';

export const meta = {
	tags: ['account'],
	requireCredential: true,
	kind: 'read:account',
	res: {
		type: 'array',
		optional: false, nullable: false,
		items: {
			type: 'object',
			optional: false, nullable: false,
			properties: {
				id: { type: 'string', optional: false, nullable: false, format: 'id' },
				name: { type: 'string', optional: false, nullable: false },
				avatarUrl: { type: 'string', optional: false, nullable: true },
				description: { type: 'string', optional: false, nullable: true },
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.privatePersonasRepository)
		private privatePersonasRepository: PrivatePersonasRepository,
	) {
		super(meta, paramDef, async (_ps, me) => {
			const personas = await this.privatePersonasRepository.findBy({ userId: me.id });
			return personas.map(p => ({
				id: p.id,
				name: p.name,
				avatarUrl: p.avatarUrl,
				description: p.description,
			}));
		});
	}
}
