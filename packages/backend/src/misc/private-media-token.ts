/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Config } from '@/config.js';

const TTL = 1000 * 60 * 60 * 24 * 365;

function getSecret(config: Config): Buffer {
	return createHmac('sha256', config.db.pass ?? '')
		.update('private-media:')
		.update(config.id)
		.digest();
}

function sign(config: Config, fileId: string, expires: number): string {
	return createHmac('sha256', getSecret(config))
		.update(fileId)
		.update(':')
		.update(String(expires))
		.digest('hex');
}

export function createPrivateMediaToken(config: Config, fileId: string): string {
	const expires = Date.now() + TTL;
	return expires + '.' + sign(config, fileId, expires);
}

export function verifyPrivateMediaToken(config: Config, fileId: string, token: string | null | undefined): boolean {
	if (token == null) return false;
	const [expiresRaw, signature] = token.split('.');
	if (expiresRaw == null || signature == null) return false;
	const expires = Number(expiresRaw);
	if (!Number.isSafeInteger(expires) || expires < Date.now()) return false;
	const expected = sign(config, fileId, expires);
	const actual = Buffer.from(signature, 'hex');
	const expectedBuffer = Buffer.from(expected, 'hex');
	return actual.length === expectedBuffer.length && timingSafeEqual(actual, expectedBuffer);
}

export function createPrivateMediaUrl(config: Config, accessKey: string, fileId: string): string {
	return `${config.url}/private-files/${createPrivateMediaToken(config, fileId)}/${accessKey}`;
}
