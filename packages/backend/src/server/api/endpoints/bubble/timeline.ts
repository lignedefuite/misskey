/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as fs from 'node:fs';
import { Injectable } from '@nestjs/common';
import ms from 'ms';
import sanitizeHtml from 'sanitize-html';
import { Endpoint } from '@/server/api/endpoint-base.js';

type BubbleSource = {
	tokenPath: string;
} | null;

type MastodonMedia = {
	id: string;
	type: string;
	url: string;
	preview_url: string | null;
	description: string | null;
};

type MastodonStatus = {
	id: string;
	created_at: string;
	url: string | null;
	content: string;
	spoiler_text: string;
	sensitive: boolean;
	in_reply_to_id: string | null;
	reblog: unknown | null;
	replies_count: number;
	reblogs_count: number;
	favourites_count: number;
	account: {
		acct: string;
		display_name: string;
		avatar_static: string;
		url: string;
	};
	media_attachments: MastodonMedia[];
};

type BubbleItem = {
	id: string;
	host: string;
	url: string;
	createdAt: string;
	content: string;
	spoilerText: string | null;
	sensitive: boolean;
	repliesCount: number;
	reblogsCount: number;
	favouritesCount: number;
	account: {
		acct: string;
		displayName: string;
		avatarUrl: string;
		url: string;
	};
	media: {
		id: string;
		type: string;
		url: string;
		previewUrl: string | null;
		description: string | null;
	}[];
};

const SOURCES: { host: string; token: BubbleSource }[] = [
	{ host: 'wxw.moe', token: null },
	{ host: 'm.otter.homes', token: { tokenPath: '/misskey/.config/bubble/otter-token' } },
];

const CACHE_TTL = 30_000;
const cache = new Map<string, { at: number; items: BubbleItem[] }>();

function sourceToken(source: typeof SOURCES[number]): string | null {
	if (source.token == null) return null;
	try {
		return fsRead(source.token.tokenPath);
	} catch {
		return null;
	}
}

function fsRead(path: string): string {
	// Separate helper keeps the token out of error messages and logs.
	return fs.readFileSync(path, 'utf8').trim();
}

function sanitizeContent(html: string): string {
	return sanitizeHtml(html, {
		allowedTags: ['p', 'br', 'a', 'span', 'strong', 'em', 'del', 'code', 'pre', 'blockquote', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4'],
		allowedAttributes: {
			a: ['href', 'rel', 'class'],
			span: ['class'],
		},
		transformTags: {
			a: (tagName, attribs) => ({
				tagName,
				attribs: {
					...attribs,
					href: attribs.href ?? '#',
					rel: 'nofollow noopener noreferrer',
					target: '_blank',
				},
			}),
		},
	});
}

function toItem(host: string, status: MastodonStatus): BubbleItem {
	return {
		id: host + ':' + status.id,
		host,
		url: status.url ?? ('https://' + host + '/@' + status.account.acct + '/' + status.id),
		createdAt: status.created_at,
		content: sanitizeContent(status.content),
		spoilerText: status.spoiler_text || null,
		sensitive: status.sensitive,
		repliesCount: status.replies_count,
		reblogsCount: status.reblogs_count,
		favouritesCount: status.favourites_count,
		account: {
			acct: status.account.acct,
			displayName: status.account.display_name || status.account.acct,
			avatarUrl: status.account.avatar_static,
			url: status.account.url,
		},
		media: (status.media_attachments ?? []).slice(0, 8).map((media) => ({
			id: media.id,
			type: media.type,
			url: media.url,
			previewUrl: media.preview_url,
			description: media.description,
		})),
	};
}

async function fetchSource(source: typeof SOURCES[number], limit: number): Promise<BubbleItem[]> {
	const cached = cache.get(source.host);
	if (cached != null && Date.now() - cached.at < CACHE_TTL) return cached.items;

	const token = sourceToken(source);
	if (source.token != null && token == null) return [];

	const url = 'https://' + source.host + '/api/v1/timelines/public?local=true&limit=' + limit;
	const headers: Record<string, string> = {
		'User-Agent': 'iwashi-bubble/1.0',
	};
	if (token != null) headers.Authorization = 'Bearer ' + token;

	const res = await fetch(url, {
		headers,
		signal: AbortSignal.timeout(12_000),
	});
	if (!res.ok) return [];
	const statuses = await res.json() as MastodonStatus[];
	if (!Array.isArray(statuses)) return [];

	const items = statuses
		.filter((status) => status.reblog == null && status.in_reply_to_id == null)
		.map((status) => toItem(source.host, status));
	cache.set(source.host, { at: Date.now(), items });
	return items;
}

export const meta = {
	tags: ['notes'],
	requireCredential: true,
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
			properties: {},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		limit: { type: 'integer', minimum: 1, maximum: 40, default: 20 },
	},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor() {
		super(meta, paramDef, async (ps) => {
			const batches = await Promise.all(SOURCES.map((source) => fetchSource(source, ps.limit).catch(() => [])));
			const seen = new Set<string>();
			return batches.flat().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).filter((item) => {
				if (seen.has(item.url)) return false;
				seen.add(item.url);
				return true;
			}).slice(0, ps.limit);
		});
	}
}
