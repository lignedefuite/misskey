/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export type BubbleMedia = {
	id: string;
	type: string;
	url: string;
	previewUrl: string | null;
	description: string | null;
};

export type BubbleItem = {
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
	media: BubbleMedia[];
};
