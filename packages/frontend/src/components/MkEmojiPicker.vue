<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="omfetrab" :class="['s' + size, 'w' + width, 'h' + height, { asDrawer, asWindow, expanded }]" :style="{ maxHeight: maxHeight ? maxHeight + 'px' : undefined }">
	<input
		ref="searchEl"
		:value="q"
		class="search"
		data-prevent-emoji-insert
		:class="{ filled: q != null && q != '' }"
		:placeholder="i18n.ts.search"
		type="search"
		autocapitalize="off"
		@input="input()"
		@paste.stop="paste"
		@keydown="onKeydown"
	>
	<button v-tooltip="i18n.ts._emojiCategorySettings.title" class="_button settingsButton" @click="openCategorySettings"><i class="ti ti-settings ti-fw"></i></button>
	<button v-tooltip="i18n.ts.windowMaximize" class="_button expandButton" :aria-pressed="expanded" @click="toggleExpanded"><i :class="expanded ? 'ti ti-minimize' : 'ti ti-maximize'"></i></button>
	<!-- FirefoxのTabフォーカスが想定外の挙動となるためtabindex="-1"を追加 https://github.com/misskey-dev/misskey/issues/10744 -->
	<div ref="emojisEl" class="emojis" tabindex="-1" @pointerover="onEmojiPointerOver" @pointermove="onEmojiPointerMove" @pointerleave="hidePreview" @pointerdown="hidePreview">
		<section class="result">
			<div v-if="searchResultCustom.length > 0" class="body">
				<button
					v-for="emoji in searchResultCustom"
					:key="emoji.name"
					class="_button item"
					:disabled="!canReact(emoji)"
					:title="emoji.name"
					:data-emoji="getKey(emoji)"
					tabindex="0"
					@click="chosen(emoji, $event)"
				>
					<MkCustomEmoji class="emoji" :name="emoji.name" :fallbackToImage="true"/>
					<span v-if="showFavorites" class="star" :class="{ active: isFavorite(getKey(emoji)) }" role="button" tabindex="-1" :title="isFavorite(getKey(emoji)) ? i18n.ts.unfavorite : i18n.ts.favorite" :aria-label="isFavorite(getKey(emoji)) ? i18n.ts.unfavorite : i18n.ts.favorite" :aria-pressed="isFavorite(getKey(emoji))" @click.stop.prevent="toggleFavorite(getKey(emoji))">
						<i :class="isFavorite(getKey(emoji)) ? 'ti ti-star-filled' : 'ti ti-star'"></i>
					</span>
				</button>
			</div>
			<div v-if="searchResultUnicode.length > 0" class="body">
				<button
					v-for="emoji in searchResultUnicode"
					:key="emoji.name"
					class="_button item"
					:title="emoji.name"
					:data-emoji="getKey(emoji)"
					tabindex="0"
					@click="chosen(emoji, $event)"
				>
					<MkEmoji class="emoji" :emoji="emoji.char"/>
					<span v-if="showFavorites" class="star" :class="{ active: isFavorite(getKey(emoji)) }" role="button" tabindex="-1" :title="isFavorite(getKey(emoji)) ? i18n.ts.unfavorite : i18n.ts.favorite" :aria-label="isFavorite(getKey(emoji)) ? i18n.ts.unfavorite : i18n.ts.favorite" :aria-pressed="isFavorite(getKey(emoji))" @click.stop.prevent="toggleFavorite(getKey(emoji))">
						<i :class="isFavorite(getKey(emoji)) ? 'ti ti-star-filled' : 'ti ti-star'"></i>
					</span>
				</button>
			</div>
		</section>

		<div class="rollBar">
			<button class="_button rollButton" :disabled="visibleCustomEmojis.length === 0" @click="roll">
				<i class="ti ti-dice"></i> Roll 10 个冷门表情
			</button>
		</div>
		<XSection
			v-if="rollResult.length > 0"
			:initialShown="true"
			stateKey="roll"
			:emojis="rollResult"
			:hasChildSection="false"
			@chosen="chosen"
		>
			<i class="ti ti-dice ti-fw"></i> Roll 结果（再点一次重新抽）
		</XSection>

		<div v-if="tab === 'index'" class="group index">
			<section v-if="showPinned && (pinned && pinned.length > 0)">
				<div class="body">
					<button
						v-for="emoji in pinnedEmojisDef"
						:key="getKey(emoji)"
						:data-emoji="getKey(emoji)"
						class="_button item"
						:disabled="!canReact(emoji)"
						tabindex="0"
						@pointerenter="computeButtonTitle"
						@click="chosen(emoji, $event)"
					>
						<MkCustomEmoji v-if="!emoji.hasOwnProperty('char')" class="emoji" :name="getKey(emoji)" :normal="true"/>
						<MkEmoji v-else class="emoji" :emoji="getKey(emoji)" :normal="true"/>
						<span v-if="showFavorites" class="star" :class="{ active: isFavorite(getKey(emoji)) }" role="button" tabindex="-1" :title="isFavorite(getKey(emoji)) ? i18n.ts.unfavorite : i18n.ts.favorite" :aria-label="isFavorite(getKey(emoji)) ? i18n.ts.unfavorite : i18n.ts.favorite" :aria-pressed="isFavorite(getKey(emoji))" @click.stop.prevent="toggleFavorite(getKey(emoji))">
						<i :class="isFavorite(getKey(emoji)) ? 'ti ti-star-filled' : 'ti ti-star'"></i>
					</span>
					</button>
					<button v-tooltip="i18n.ts.settings" class="_button config" @click="settings"><i class="ti ti-settings"></i></button>
				</div>
			</section>

			<XSection
				v-if="showRecent"
				:initialShown="true"
				stateKey="recent"
				:emojis="recentlyUsedEmojis"
				:disabledEmojis="computed(() => (recentlyUsedEmojis.value ?? []).filter(e => !canReact(getDef(e))))"
				:hasChildSection="false"
				@chosen="chosen"
			>
				<i class="ti ti-clock ti-fw"></i> {{ i18n.ts.recentUsed }}
			</XSection>

			<XSection
				v-if="showFavorites"
				:initialShown="true"
				stateKey="favorites"
				:emojis="favorites"
				:disabledEmojis="computed(() => (favorites.value ?? []).filter(e => !canReact(getDef(e))))"
				:hasChildSection="false"
				@chosen="chosen"
			>
				<i class="ti ti-star ti-fw"></i> {{ i18n.ts.favorites }}
			</XSection>
		</div>
		<div v-once class="group">
			<header class="_acrylic">{{ i18n.ts.customEmojis }}</header>
			<XSection
				v-for="child in visibleRootChildren"
				:key="`custom:${child.value}`"
				:initialShown="false"
				:stateKey="`custom:${child.value}`"
				:emojis="computed(() => visibleCustomEmojis.filter(e => filterCategory(e, child.value)).map(e => `:${e.name}:`))"
				:disabledEmojis="computed(() => visibleCustomEmojis.filter(e => filterCategory(e, child.value)).filter(e => !canReact(e)).map(e => `:${e.name}:`))"
				:hasChildSection="child.children.length !== 0"
				:customEmojiTree="child.children"
				@chosen="chosen"
			>
				{{ child.value || i18n.ts.other }}
			</XSection>
		</div>
		<div v-once class="group">
			<header class="_acrylic">{{ i18n.ts.emoji }}</header>
			<XSection v-for="category in categories" :key="category" :emojis="emojiCharByCategory.get(category) ?? []" :hasChildSection="false" :stateKey="`emoji:${category}`" @chosen="chosen">{{ category }}</XSection>
		</div>
	</div>
	<Teleport to="body">
		<div v-if="preview && previewName" class="emojiPreview" :style="previewStyle">
			<div class="previewEmoji" :aria-hidden="true">
				<MkCustomEmoji v-if="preview.key.startsWith(':')" :name="preview.key" :normal="true" class="previewEmojiImage"/>
				<MkEmoji v-else :emoji="preview.key" :normal="true" class="previewEmojiImage"/>
			</div>
			<span class="previewName">{{ previewName }}</span>
		</div>
	</Teleport>
	<div class="tabs">
		<button class="_button tab" :class="{ active: tab === 'index' }" @click="tab = 'index'"><i class="ti ti-asterisk ti-fw"></i></button>
		<button class="_button tab" :class="{ active: tab === 'custom' }" @click="tab = 'custom'"><i class="ti ti-mood-happy ti-fw"></i></button>
		<button class="_button tab" :class="{ active: tab === 'unicode' }" @click="tab = 'unicode'"><i class="ti ti-leaf ti-fw"></i></button>
		<button class="_button tab" :class="{ active: tab === 'tags' }" @click="tab = 'tags'"><i class="ti ti-hash ti-fw"></i></button>
	</div>
</div>
</template>

<script lang="ts" setup>
import { ref, useTemplateRef, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import * as Misskey from 'misskey-js';
import {
	emojilist,
	emojiCharByCategory,
	unicodeEmojiCategories as categories,
	getEmojiName,
	getUnicodeEmoji,
} from '@@/js/emojilist.js';
import type {
	UnicodeEmojiDef,
	CustomEmojiFolderTree,
} from '@@/js/emojilist.js';
import XSection from '@/components/MkEmojiPicker.section.vue';
import MkRippleEffect from '@/components/MkRippleEffect.vue';
import * as os from '@/os.js';
import { isTouchUsing } from '@/utility/touch.js';
import { deviceKind } from '@/utility/device-kind.js';
import { i18n } from '@/i18n.js';
import { store } from '@/store.js';
import { customEmojiCategories, customEmojis, customEmojisMap } from '@/custom-emojis.js';
import { isCustomEmojiVisible } from '@/utility/emoji-category-visibility.js';
import MkEmojiCategorySettingsDialog from '@/components/MkEmojiCategorySettingsDialog.vue';
import { $i } from '@/i.js';
import { checkReactionPermissions } from '@/utility/check-reaction-permissions.js';
import { prefer } from '@/preferences.js';
import { useRouter } from '@/router.js';
import { haptic } from '@/utility/haptic.js';
import { useEmojiFavorites } from '@/utility/emoji-favorites.js';
import { useEmojiPreview } from '@/utility/emoji-preview.js';

const router = useRouter();

const props = withDefaults(defineProps<{
	showPinned?: boolean;
	pinnedEmojis?: string[];
	maxHeight?: number;
	asDrawer?: boolean;
	asWindow?: boolean;
	asReactionPicker?: boolean; // 今は使われてないが将来的に使いそう
	targetNote?: Misskey.entities.Note | null;
}>(), {
	showPinned: true,
});

const emit = defineEmits<{
	(ev: 'chosen', v: string): void;
	(ev: 'esc'): void;
}>();

const searchEl = useTemplateRef('searchEl');
const emojisEl = useTemplateRef('emojisEl');

const {
	emojiPickerScale,
	emojiPickerWidth,
	emojiPickerHeight,
	emojiPickerExpanded,
} = prefer.r;

const expanded = emojiPickerExpanded;
const showRecent = prefer.r.emojiPickerShowRecent;
const showFavorites = prefer.r.emojiPickerShowFavorites;

function toggleExpanded(): void {
	prefer.commit('emojiPickerExpanded', !expanded.value);
}

const previewName = computed(() => {
	if (preview.value == null) return '';
	return preview.value.key.startsWith(':') ? preview.value.key.replaceAll(':', '') : preview.value.key;
});

const previewStyle = computed(() => {
	const p = preview.value;
	if (p == null) return {};
	const size = 120;
	const gap = 16;
	let x = p.x + gap;
	let y = p.y + gap;
	if (x + size > window.innerWidth - 8) x = p.x - size - gap;
	if (y + size > window.innerHeight - 8) y = p.y - size - gap;
	return { left: x + 'px', top: y + 'px' };
});

function onEmojiPointerOver(ev: PointerEvent): void {
	const target = ev.target as HTMLElement | null;
	const item = target?.closest<HTMLElement>('.item');
	const key = item?.dataset.emoji;
	if (key) showPreview(key, ev);
}

function onEmojiPointerMove(ev: PointerEvent): void {
	const target = ev.target as HTMLElement | null;
	if (target?.closest('.item')) movePreview(ev);
}

onBeforeUnmount(() => {
	hidePreview();
});

const recentlyUsedEmojis = store.r.recentlyUsedEmojis;
const { favorites, isFavorite, toggleFavorite } = useEmojiFavorites();

const rollResult = ref<string[]>([]);

function roll(): void {
	const recent = new Set((recentlyUsedEmojis.value ?? []).map(e => e.replace(/^:/, '').replace(/:$/, '')));
	const pool = visibleCustomEmojis.value.filter(e => !recent.has(e.name) && !isFavorite(`:${e.name}:`));
	if (pool.length === 0) {
		rollResult.value = [];
		return;
	}
	const picked: string[] = [];
	const used = new Set<number>();
	while (picked.length < Math.min(10, pool.length) && used.size < pool.length) {
		const i = Math.floor(Math.random() * pool.length);
		if (used.has(i)) continue;
		used.add(i);
		picked.push(`:${pool[i].name}:`);
	}
	rollResult.value = picked;
}

const { preview, showPreview, movePreview, hidePreview } = useEmojiPreview();

const recentlyUsedEmojisDef = computed(() => {
	return recentlyUsedEmojis.value.map(getDef);
});
const pinnedEmojisDef = computed(() => {
	return pinned.value?.map(getDef);
});
const favoriteEmojisDef = computed(() => {
	return favorites.value.map(getDef);
});

const pinned = computed(() => props.pinnedEmojis);
const size = computed(() => emojiPickerScale.value);
const width = computed(() => emojiPickerWidth.value);
const height = computed(() => emojiPickerHeight.value);
const q = ref<string>('');
const searchResultCustom = ref<Misskey.entities.EmojiSimple[]>([]);
const searchResultUnicode = ref<UnicodeEmojiDef[]>([]);
const tab = ref<'index' | 'custom' | 'unicode' | 'tags'>('index');

const customEmojiFolderRoot: CustomEmojiFolderTree = { value: '', category: '', children: [] };

function parseAndMergeCategories(input: string, root: CustomEmojiFolderTree): CustomEmojiFolderTree {
	const parts = input.split('/').map(p => p.trim());
	let currentNode: CustomEmojiFolderTree = root;

	for (const part of parts) {
		let existingNode = currentNode.children.find((node) => node.value === part);

		if (!existingNode) {
			const newNode: CustomEmojiFolderTree = { value: part, category: input, children: [] };
			currentNode.children.push(newNode);
			existingNode = newNode;
		}

		currentNode = existingNode;
	}

	return currentNode;
}

customEmojiCategories.value.forEach(ec => {
	if (ec !== null) {
		parseAndMergeCategories(ec, customEmojiFolderRoot);
	}
});

parseAndMergeCategories('', customEmojiFolderRoot);

const categoryOverrides = prefer.r.emojiCategoryOverrides;

const visibleCustomEmojis = computed(() => {
	// 依存関係を明示して、設定変更時に再計算されるようにする
	void categoryOverrides.value;
	return customEmojis.value.filter(isCustomEmojiVisible);
});

function subtreeHasVisibleEmoji(node: CustomEmojiFolderTree): boolean {
	// 空カテゴリノードの category は '' だが、未分類絵文字の category は null なので、
	// 単純比較だと「その他」ノードが可視判定から漏れる。filterCategory で同一視する。
	if (visibleCustomEmojis.value.some(e => filterCategory(e, node.category))) return true;
	return node.children.some(child => subtreeHasVisibleEmoji(child));
}

const visibleRootChildren = computed(() => customEmojiFolderRoot.children.filter(subtreeHasVisibleEmoji));

function openCategorySettings(): void {
	// ピッカーはモーダル(zPriority: middle)なので、設定ダイアログが下に隠れて
	// クリックが届かなくなる。いったんピッカーを閉じてから設定を開く。
	emit('esc');
	window.setTimeout(() => {
		os.popup(MkEmojiCategorySettingsDialog, {}, {});
	}, 150);
}

watch(q, () => {
	if (emojisEl.value) emojisEl.value.scrollTop = 0;

	if (q.value === '') {
		searchResultCustom.value = [];
		searchResultUnicode.value = [];
		return;
	}

	const newQ = q.value.replace(/:/g, '').toLowerCase();

	const searchCustom = () => {
		const max = 100;
		const emojis = visibleCustomEmojis.value;
		const matches = new Set<Misskey.entities.EmojiSimple>();

		const exactMatch = emojis.find(emoji => emoji.name === newQ);
		if (exactMatch) matches.add(exactMatch);

		if (newQ.includes(' ')) { // AND検索
			const keywords = newQ.split(' ');

			// 名前にキーワードが含まれている
			for (const emoji of emojis) {
				if (keywords.every(keyword => emoji.name.includes(keyword))) {
					matches.add(emoji);
					if (matches.size >= max) break;
				}
			}
			if (matches.size >= max) return matches;

			// 名前またはエイリアスにキーワードが含まれている
			for (const emoji of emojis) {
				if (keywords.every(keyword => emoji.name.includes(keyword) || emoji.aliases.some(alias => alias.includes(keyword)))) {
					matches.add(emoji);
					if (matches.size >= max) break;
				}
			}
		} else {
			if (customEmojisMap.has(newQ)) {
				matches.add(customEmojisMap.get(newQ)!);
			}
			if (matches.size >= max) return matches;

			for (const emoji of emojis) {
				if (emoji.aliases.some(alias => alias === newQ)) {
					matches.add(emoji);
					if (matches.size >= max) break;
				}
			}
			if (matches.size >= max) return matches;

			for (const emoji of emojis) {
				if (emoji.name.startsWith(newQ)) {
					matches.add(emoji);
					if (matches.size >= max) break;
				}
			}
			if (matches.size >= max) return matches;

			for (const emoji of emojis) {
				if (emoji.aliases.some(alias => alias.startsWith(newQ))) {
					matches.add(emoji);
					if (matches.size >= max) break;
				}
			}
			if (matches.size >= max) return matches;

			for (const emoji of emojis) {
				if (emoji.name.includes(newQ)) {
					matches.add(emoji);
					if (matches.size >= max) break;
				}
			}
			if (matches.size >= max) return matches;

			for (const emoji of emojis) {
				if (emoji.aliases.some(alias => alias.includes(newQ))) {
					matches.add(emoji);
					if (matches.size >= max) break;
				}
			}
		}

		return matches;
	};

	const searchUnicode = () => {
		const max = 100;
		const emojis = emojilist;
		const matches = new Set<UnicodeEmojiDef>();

		const exactMatch = emojis.find(emoji => emoji.name === newQ);
		if (exactMatch) matches.add(exactMatch);

		if (newQ.includes(' ')) { // AND検索
			const keywords = newQ.split(' ');

			for (const emoji of emojis) {
				if (keywords.every(keyword => emoji.name.includes(keyword))) {
					matches.add(emoji);
					if (matches.size >= max) break;
				}
			}
			if (matches.size >= max) return matches;

			for (const index of Object.values(store.s.additionalUnicodeEmojiIndexes)) {
				for (const emoji of emojis) {
					if (keywords.every(keyword => index[emoji.char]?.some(k => k.includes(keyword)))) {
						matches.add(emoji);
						if (matches.size >= max) break;
					}
				}
			}
		} else {
			for (const emoji of emojis) {
				if (emoji.name.startsWith(newQ)) {
					matches.add(emoji);
					if (matches.size >= max) break;
				}
			}
			if (matches.size >= max) return matches;

			for (const index of Object.values(store.s.additionalUnicodeEmojiIndexes)) {
				for (const emoji of emojis) {
					if (index[emoji.char]?.some(k => k.startsWith(newQ))) {
						matches.add(emoji);
						if (matches.size >= max) break;
					}
				}
			}

			for (const emoji of emojis) {
				if (emoji.name.includes(newQ)) {
					matches.add(emoji);
					if (matches.size >= max) break;
				}
			}
			if (matches.size >= max) return matches;

			for (const index of Object.values(store.s.additionalUnicodeEmojiIndexes)) {
				for (const emoji of emojis) {
					if (index[emoji.char]?.some(k => k.includes(newQ))) {
						matches.add(emoji);
						if (matches.size >= max) break;
					}
				}
			}
		}

		return matches;
	};

	searchResultCustom.value = Array.from(searchCustom());
	searchResultUnicode.value = Array.from(searchUnicode());
});

function canReact(emoji: Misskey.entities.EmojiSimple | UnicodeEmojiDef | string): boolean {
	return !props.targetNote || checkReactionPermissions($i!, props.targetNote, emoji);
}

function filterCategory(emoji: Misskey.entities.EmojiSimple, category: string): boolean {
	return category === '' ? (emoji.category === 'null' || !emoji.category) : emoji.category === category;
}

function focus() {
	if (!['smartphone', 'tablet'].includes(deviceKind) && !isTouchUsing) {
		searchEl.value?.focus({
			preventScroll: true,
		});
	}
}

function reset() {
	if (emojisEl.value) emojisEl.value.scrollTop = 0;
	q.value = '';
}

function getKey(emoji: string | Misskey.entities.EmojiSimple | UnicodeEmojiDef): string {
	return typeof emoji === 'string' ? emoji : 'char' in emoji ? emoji.char : `:${emoji.name}:`;
}

function getDef(emoji: string): string | Misskey.entities.EmojiSimple | UnicodeEmojiDef {
	if (emoji.includes(':')) {
		// カスタム絵文字が存在する場合はその情報を持つオブジェクトを返し、
		// サーバの管理画面から削除された等で情報が見つからない場合は名前の文字列をそのまま返しておく（undefinedを返すとエラーになるため）
		const name = emoji.replaceAll(':', '');
		return customEmojisMap.get(name) ?? emoji;
	} else {
		return getUnicodeEmoji(emoji);
	}
}

/** @see MkEmojiPicker.section.vue */
function computeButtonTitle(ev: PointerEvent): void {
	const elm = ev.target as HTMLElement;
	const emoji = elm.dataset.emoji;
	if (!emoji) return;
	elm.title = getEmojiName(emoji);
}

function chosen(emoji: string | Misskey.entities.EmojiSimple | UnicodeEmojiDef, ev?: PointerEvent) {
	const el = ev && (ev.currentTarget ?? ev.target) as HTMLElement | null | undefined;
	if (el && prefer.s.animation) {
		const rect = el.getBoundingClientRect();
		const x = rect.left + (el.offsetWidth / 2);
		const y = rect.top + (el.offsetHeight / 2);
		const { dispose } = os.popup(MkRippleEffect, { x, y }, {
			end: () => dispose(),
		});
	}

	const key = getKey(emoji);
	emit('chosen', key);

	haptic();

	// 最近使った絵文字更新
	if (!pinned.value?.includes(key)) {
		let recents = store.s.recentlyUsedEmojis;
		recents = recents.filter((emoji) => emoji !== key);
		recents.unshift(key);
		store.set('recentlyUsedEmojis', recents.splice(0, 32));
	}
}

function input(): void {
	// Using custom input event instead of v-model to respond immediately on
	// Android, where composition happens on all languages
	// (v-model does not update during composition)
	q.value = searchEl.value?.value.trim() ?? '';
}

function paste(event: ClipboardEvent): void {
	const pasted = event.clipboardData?.getData('text') ?? '';
	if (done(pasted)) {
		event.preventDefault();
	}
}

function onKeydown(ev: KeyboardEvent) {
	if (ev.isComposing || ev.key === 'Process' || ev.keyCode === 229) return;
	if (ev.key === 'Enter') {
		ev.preventDefault();
		ev.stopPropagation();
		done();
	}
	if (ev.key === 'Escape') {
		ev.preventDefault();
		ev.stopPropagation();
		emit('esc');
	}
}

function done(query?: string): boolean | void {
	if (query == null) query = q.value;
	if (query == null || typeof query !== 'string') return;

	const q2 = query.replace(/:/g, '');
	const exactMatchCustom = customEmojisMap.get(q2);
	if (exactMatchCustom) {
		chosen(exactMatchCustom);
		return true;
	}
	const exactMatchUnicode = emojilist.find(emoji => emoji.char === q2 || emoji.name === q2);
	if (exactMatchUnicode) {
		chosen(exactMatchUnicode);
		return true;
	}
	if (searchResultCustom.value.length > 0) {
		chosen(searchResultCustom.value[0]);
		return true;
	}
	if (searchResultUnicode.value.length > 0) {
		chosen(searchResultUnicode.value[0]);
		return true;
	}
}

function settings() {
	emit('esc');
	router.push('/settings/emoji-palette');
}

onMounted(() => {
	focus();
});

defineExpose({
	focus,
	reset,
});
</script>

<style lang="scss" scoped>
.star {
	position: absolute;
	top: 1px;
	right: 1px;
	z-index: 2;
	display: flex;
	align-items: center;
	justify-content: center;
	width: 15px;
	height: 15px;
	border-radius: 50%;
	font-size: 10px;
	line-height: 1;
	color: var(--MI_THEME-fg);
	background: var(--MI_THEME-panel);
	opacity: 0.28;
	transition: opacity 0.15s, color 0.15s;

	&:hover {
		opacity: 1;
	}

	&.active {
		opacity: 1;
		color: var(--MI_THEME-accent);
	}
}

.omfetrab {
	$pad: 8px;

	display: flex;
	flex-direction: column;

	&.s1 {
		--eachSize: 40px;
	}

	&.s2 {
		--eachSize: 45px;
	}

	&.s3 {
		--eachSize: 50px;
	}

	&.s4 {
		--eachSize: 55px;
	}

	&.s5 {
		--eachSize: 60px;
	}

	&.w1 {
		--columns: 5;
	}

	&.w2 {
		--columns: 6;
	}

	&.w3 {
		--columns: 7;
	}

	&.w4 {
		--columns: 8;
	}

	&.w5 {
		--columns: 9;
	}

	&.h1 {
		--rows: 4;
	}

	&.h2 {
		--rows: 6;
	}

	&.h3 {
		--rows: 8;
	}

	&.h4 {
		--rows: 10;
	}

	width: calc((var(--eachSize) * var(--columns)) + (#{$pad} * 2));
	height: calc((var(--eachSize) * var(--rows)) + (#{$pad} * 2));

	position: relative;

	&.expanded {
		width: min(1200px, calc(100vw - 32px)) !important;
		height: min(82vh, 900px) !important;
		max-height: none !important;
		--columns: 22;
		--eachSize: 48px;

		@media (max-width: 1100px) {
			--columns: 18;
			--eachSize: 46px;
		}

		@media (max-width: 800px) {
			width: calc(100vw - 16px) !important;
			--columns: 10;
			--eachSize: 42px;
		}
	}

	> .expandButton {
		position: absolute;
		top: 6px;
		right: 6px;
		z-index: 4;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		border-radius: 6px;
		color: var(--MI_THEME-fg);
		opacity: 0.55;
		background: var(--MI_THEME-panel);

		&:hover {
			opacity: 1;
		}
	}

	&.asDrawer {
		width: 100% !important;

		> .emojis {
			::v-deep(section) {
				> header {
					height: 32px;
					line-height: 32px;
					padding: 0 12px;
					font-size: 15px;
				}

				> .body {
					display: grid;
					grid-template-columns: repeat(var(--columns), 1fr);
					font-size: 30px;

					> .config {
						aspect-ratio: 1 / 1;
						width: auto;
						height: auto;
						min-width: 0;
						font-size: 14px;
					}

					> .item {
						aspect-ratio: 1 / 1;
						width: auto;
						height: auto;
						min-width: 0;

						&:disabled {
							cursor: not-allowed;
							background: linear-gradient(-45deg, transparent 0% 48%, light-dark(rgba(0, 0, 0, 0.25), rgba(255, 255, 255, 0.15)) 48% 52%, transparent 52% 100%);
							opacity: 1;

							> .emoji {
								filter: grayscale(1);
								mix-blend-mode: exclusion;
								opacity: 0.8;
							}
						}
					}
				}
			}
		}
	}

	&.asWindow {
		width: 100% !important;
		height: 100% !important;

		> .emojis {
			::v-deep(section) {
				> .body {
					display: grid;
					grid-template-columns: repeat(var(--columns), 1fr);
					font-size: 30px;

					> .item {
						aspect-ratio: 1 / 1;
						width: auto;
						height: auto;
						min-width: 0;
						padding: 0;

						&:disabled {
							cursor: not-allowed;
							background: linear-gradient(-45deg, transparent 0% 48%, light-dark(rgba(0, 0, 0, 0.25), rgba(255, 255, 255, 0.15)) 48% 52%, transparent 52% 100%);
							opacity: 1;

							> .emoji {
								filter: grayscale(1);
								mix-blend-mode: exclusion;
								opacity: 0.8;
							}
						}
					}
				}
			}
		}
	}

	> .search {
		width: 100%;
		padding: 12px;
		box-sizing: border-box;
		font-size: 1em;
		outline: none;
		border: none;
		background: transparent;
		color: var(--MI_THEME-fg);

		&:not(:focus):not(.filled) {
			margin-bottom: env(safe-area-inset-bottom, 0px);
		}

		&:not(.filled) {
			order: 1;
			z-index: 2;
			box-shadow: 0px -1px 0 0px var(--MI_THEME-divider);
		}
	}

	> .tabs {
		display: flex;
		display: none;

		> .tab {
			flex: 1;
			height: 38px;
			border-top: solid 0.5px var(--MI_THEME-divider);

			&.active {
				border-top: solid 1px var(--MI_THEME-accent);
				color: var(--MI_THEME-accent);
			}
		}
	}

	> .emojis {
		height: 100%;
		overflow-y: auto;
		overflow-x: hidden;
		scrollbar-width: none;

		> .group {
			&:not(.index) {
				padding: 4px 0 8px 0;
				border-top: solid 0.5px var(--MI_THEME-divider);
			}

			> header {
				/*position: sticky;
				top: 0;
				left: 0;*/
				height: 32px;
				line-height: 32px;
				z-index: 2;
				padding: 0 8px;
				font-size: 12px;
			}
		}

		::v-deep(section) {
			> header {
				position: sticky;
				top: 0;
				left: 0;
				line-height: 28px;
				z-index: 1;
				padding: 0 8px;
				font-size: 12px;
				cursor: pointer;

				&:hover {
					color: var(--MI_THEME-accent);
				}
			}

			> .body {
				position: relative;
				padding: $pad;

				> .config {
					position: relative;
					padding: 0 3px;
					width: var(--eachSize);
					height: var(--eachSize);
					contain: strict;
					opacity: 0.5;
				}

				> .item {
					position: relative;
					padding: 0 3px;
					width: var(--eachSize);
					height: var(--eachSize);
					contain: strict;
					border-radius: 4px;
					font-size: 24px;

					&:hover {
						background: rgba(0, 0, 0, 0.05);
					}

					&:active {
						background: var(--MI_THEME-accent);
						box-shadow: inset 0 0.15em 0.3em rgba(27, 31, 35, 0.15);
					}

					&:disabled {
						cursor: not-allowed;
						background: linear-gradient(-45deg, transparent 0% 48%, light-dark(rgba(0, 0, 0, 0.25), rgba(255, 255, 255, 0.15)) 48% 52%, transparent 52% 100%);
						opacity: 1;

						> .emoji {
							filter: grayscale(1);
							mix-blend-mode: exclusion;
							opacity: 0.8;
						}
					}

					> .emoji {
						height: 1.25em;
						vertical-align: -.25em;
						pointer-events: none;
						width: 100%;
						object-fit: contain;
					}
				}
			}

			&.result {
				border-bottom: solid 0.5px var(--MI_THEME-divider);

				&:empty {
					display: none;
				}
			}
		}
	}
}

.emojiPreview {
	position: fixed;
	z-index: 1000000;
	pointer-events: none;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 6px;
	padding: 12px 14px;
	border-radius: 14px;
	background: color-mix(in srgb, var(--MI_THEME-panel) 88%, transparent);
	box-shadow: 0 12px 40px rgba(0, 0, 0, 0.22), 0 0 0 1px var(--MI_THEME-divider);
	backdrop-filter: blur(16px);
	-webkit-backdrop-filter: blur(16px);
}

.previewEmoji {
	width: 96px;
	height: 96px;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 96px;
	line-height: 1;
}

.previewEmojiImage {
	width: 96px !important;
	height: 96px !important;
	object-fit: contain;
}

.previewName {
	max-width: 180px;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-size: 11px;
	opacity: 0.62;
}

.rollBar {
	display: flex;
	align-items: center;
	justify-content: flex-end;
	padding: 6px 10px;
}

.rollButton {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 4px 10px;
	border: 1px solid var(--MI_THEME-divider);
	border-radius: 999px;
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	font-size: 12px;
	opacity: 0.75;

	&:hover {
		opacity: 1;
		border-color: var(--MI_THEME-accent);
	}

	&:disabled {
		opacity: 0.4;
		cursor: not-allowed;
	}
}
</style>
