/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { prefer } from '@/preferences.js';

export function useEmojiFavorites() {
	const favorites = prefer.r.emojiFavorites;

	function isFavorite(key: string): boolean {
		return favorites.value.includes(key);
	}

	function toggleFavorite(key: string): void {
		const set = new Set(favorites.value);
		if (set.has(key)) set.delete(key);
		else set.add(key);
		prefer.commit('emojiFavorites', [...set]);
	}

	return {
		favorites,
		isFavorite,
		toggleFavorite,
	};
}
