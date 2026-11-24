/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ref } from 'vue';

type PreviewState = {
	key: string;
	x: number;
	y: number;
};

const preview = ref<PreviewState | null>(null);

function canHover(): boolean {
	return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

export function useEmojiPreview() {
	function showPreview(key: string, ev: PointerEvent): void {
		if (!canHover()) return;
		preview.value = { key, x: ev.clientX, y: ev.clientY };
	}

	function movePreview(ev: PointerEvent): void {
		if (preview.value == null) return;
		preview.value = { ...preview.value, x: ev.clientX, y: ev.clientY };
	}

	function hidePreview(): void {
		preview.value = null;
	}

	return { preview, showPreview, movePreview, hidePreview };
}
