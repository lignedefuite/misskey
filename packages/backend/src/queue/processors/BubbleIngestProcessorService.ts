/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as fs from 'node:fs';
import { Inject, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type Logger from '@/logger.js';
import type { NotesRepository } from '@/models/_.js';
import { DI } from '@/di-symbols.js';
import { ApNoteService } from '@/core/activitypub/models/ApNoteService.js';
import { bindThis } from '@/decorators.js';
import { QueueLoggerService } from '../QueueLoggerService.js';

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
	{ host: 'c7.io', tokenPath: null },
];

// Mastodon caps one public timeline page at 40. We page backwards until
// we hit a full page that is already in the local DB, so a burst of more
// than 40 posts between runs is still caught up.
const PAGE_SIZE = 40;
const MAX_PAGES_PER_SOURCE = 10;

function sourceToken(source: Source): string | null {
	if (source.tokenPath == null) return null;
	try {
		return fs.readFileSync(source.tokenPath, 'utf8').trim();
	} catch {
		return null;
	}
}

@Injectable()
export class BubbleIngestProcessorService {
	private logger: Logger;

	constructor(
		@Inject(DI.notesRepository)
		private notesRepository: NotesRepository,

		private apNoteService: ApNoteService,
		private queueLoggerService: QueueLoggerService,
	) {
		this.logger = this.queueLoggerService.logger.createSubLogger('bubble-ingest');
	}

	@bindThis
	public async process(): Promise<void> {
		let imported = 0;
		let failed = 0;

		for (const source of SOURCES) {
			const token = sourceToken(source);
			if (source.tokenPath != null && token == null) {
				this.logger.warn(`No token for ${source.host}; skipping.`);
				continue;
			}

			const headers: Record<string, string> = {
				'User-Agent': 'iwashi-bubble/1.0',
			};
			if (token != null) headers.Authorization = 'Bearer ' + token;

			let maxId: string | null = null;
			let pages = 0;

			while (pages < MAX_PAGES_PER_SOURCE) {
				let url = 'https://' + source.host + '/api/v1/timelines/public?local=true&limit=' + PAGE_SIZE;
				if (maxId != null) url += '&max_id=' + encodeURIComponent(maxId);

				let statuses: MastodonStatus[] = [];
				try {
					const res = await fetch(url, {
						headers,
						signal: AbortSignal.timeout(20_000),
					});
					if (!res.ok) break;
					const body = await res.json();
					if (!Array.isArray(body)) break;
					statuses = body as MastodonStatus[];
				} catch {
					break;
				}

				if (statuses.length === 0) break;
				pages++;

				const candidates = statuses.filter((status) =>
					status.reblog == null && status.in_reply_to_id == null && status.uri != null,
				);
				const uris = candidates.map((status) => status.uri!).filter(Boolean);
				const existing = uris.length > 0
					? await this.notesRepository.find({
						select: { uri: true },
						where: { uri: In(uris) },
					})
					: [];
				const existingUris = new Set(existing.map((note) => note.uri));

				// Entire page already known: we have reached the overlap and
				// everything older is presumably known as well.
				if (candidates.length > 0 && existingUris.size >= candidates.length) break;

				for (const status of candidates) {
					if (status.uri == null || existingUris.has(status.uri)) continue;
					try {
						await this.apNoteService.createNote(status.uri, undefined, undefined, true);
						imported++;
					} catch {
						failed++;
					}
				}

				if (statuses.length < PAGE_SIZE) break;
				maxId = statuses[statuses.length - 1].id;
			}
		}

		this.logger.info(`Bubble ingest finished: imported=${imported} failed=${failed}`);
	}
}
