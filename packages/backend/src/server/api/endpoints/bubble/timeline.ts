/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as fs from 'node:fs';
import { Inject, Injectable } from '@nestjs/common';
import ms from 'ms';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { QueryService } from '@/core/QueryService.js';
import { NoteEntityService } from '@/core/entities/NoteEntityService.js';
import { ApNoteService } from '@/core/activitypub/models/ApNoteService.js';
import type { NotesRepository } from '@/models/_.js';

type Source = {
	host: string;
	tokenPath: string | null;
};

type MastodonStatus = {
	id: string;
	uri: string | null;
	reblog: unknown | null;
	in_reply_to_id: string | null;
};

const SOURCES: Source[] = [
	{ host: 'wxw.moe', tokenPath: null },
	{ host: 'm.otter.homes', tokenPath: '/misskey/.config/bubble/otter-token' },
];

const SOURCE_HOSTS = SOURCES.map(source => source.host);
const INGEST_INTERVAL = 60_000;
// Mastodon caps a public timeline page at 40 posts; this is also the
// maximum number of fresh remote notes we ask the AP resolver to cache
// per source per refresh cycle.
const INGEST_PER_SOURCE = 40;

let lastIngestAt = 0;
let ingestPromise: Promise<void> | null = null;

function sourceToken(source: Source): string | null {
	if (source.tokenPath == null) return null;
	try {
		return fs.readFileSync(source.tokenPath, 'utf8').trim();
	} catch {
		return null;
	}
}

async function fetchStatuses(source: Source): Promise<MastodonStatus[]> {
	const token = sourceToken(source);
	if (source.tokenPath != null && token == null) return [];

	const headers: Record<string, string> = {
		'User-Agent': 'iwashi-bubble/1.0',
	};
	if (token != null) headers.Authorization = 'Bearer ' + token;

	const url = 'https://' + source.host + '/api/v1/timelines/public?local=true&limit=' + INGEST_PER_SOURCE;
	const res = await fetch(url, {
		headers,
		signal: AbortSignal.timeout(12_000),
	});
	if (!res.ok) return [];
	const statuses = await res.json() as MastodonStatus[];
	if (!Array.isArray(statuses)) return [];
	return statuses.filter(status => status.reblog == null && status.in_reply_to_id == null && status.uri != null);
}

async function ingest(apNoteService: ApNoteService): Promise<void> {
	for (const source of SOURCES) {
		const statuses = await fetchStatuses(source).catch(() => []);
		for (const status of statuses) {
			if (status.uri == null) continue;
			try {
				// silent: do not create notifications or push this into local timelines
				// as a fresh activity; it is a cached remote note for the Bubble view.
				await apNoteService.createNote(status.uri, undefined, undefined, true);
			} catch {
				// A single deleted/protected post must not block the whole source.
			}
		}
	}
}

export const meta = {
	tags: ['notes'],
	requireCredential: true,
	requireAdmin: true,
	kind: 'read:account',
	limit: { duration: ms('1min'), max: 60 },

	res: {
		type: 'array',
		optional: false,
		nullable: false,
		items: {
			type: 'object',
			optional: false,
			nullable: false,
			ref: 'Note',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		limit: { type: 'integer', minimum: 1, maximum: 40, default: 20 },
		sinceId: { type: 'string', format: 'misskey:id' },
		untilId: { type: 'string', format: 'misskey:id' },
		sinceDate: { type: 'integer' },
		untilDate: { type: 'integer' },
	},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.notesRepository)
		private notesRepository: NotesRepository,

		private noteEntityService: NoteEntityService,
		private queryService: QueryService,
		private apNoteService: ApNoteService,
	) {
		super(meta, paramDef, async (ps, me) => {
			if (Date.now() - lastIngestAt > INGEST_INTERVAL) {
				ingestPromise ??= ingest(this.apNoteService).finally(() => {
					ingestPromise = null;
					lastIngestAt = Date.now();
				});
				await ingestPromise;
			}

			const query = this.queryService.makePaginationQuery(this.notesRepository.createQueryBuilder('note'),
				ps.sinceId, ps.untilId, ps.sinceDate, ps.untilDate)
				.andWhere('note.visibility = \'public\'')
				.andWhere('note.channelId IS NULL')
				.andWhere('note.renoteId IS NULL')
				.andWhere('note.replyId IS NULL')
				.andWhere('note.userHost IN (:...bubbleHosts)', { bubbleHosts: SOURCE_HOSTS })
				.innerJoinAndSelect('note.user', 'user')
				.leftJoinAndSelect('note.reply', 'reply')
				.leftJoinAndSelect('note.renote', 'renote')
				.leftJoinAndSelect('reply.user', 'replyUser')
				.leftJoinAndSelect('renote.user', 'renoteUser');

			this.queryService.generateBaseNoteFilteringQuery(query, me);

			const notes = await query.limit(ps.limit).getMany();
			return await this.noteEntityService.packMany(notes, me);
		});
	}
}
