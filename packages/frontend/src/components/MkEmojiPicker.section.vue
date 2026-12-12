<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<!-- このコンポーネントの要素のclassは親から利用されるのでむやみに弄らないこと -->
<!-- フォルダの中にはカスタム絵文字だけ（Unicode絵文字もこっち） -->
<section v-if="!hasChildSection" v-panel style="border-radius: 6px; border-bottom: 0.5px solid var(--MI_THEME-divider);">
	<header class="_acrylic" @click="toggleShown()">
		<i class="toggle ti-fw" :class="shown ? 'ti ti-chevron-down' : 'ti ti-chevron-up'"></i> <slot></slot> (<i class="ti ti-icons"></i>:{{ emojis.length }})
	</header>
	<div v-if="shown" class="body">
		<button
			v-for="emoji in renderedEmojis"
			:key="emoji"
			:data-emoji="emoji"
			class="_button item"
			:disabled="disabledEmojis?.value.includes(emoji)"
			@pointerenter="computeButtonTitle"
			@click="emit('chosen', emoji, $event)"
		>
			<MkCustomEmoji v-if="emoji[0] === ':'" class="emoji" :name="emoji" :normal="true" :fallbackToImage="true"/>
			<MkEmoji v-else class="emoji" :emoji="emoji" :normal="true"/>
			<span v-if="showFavorites" class="star" :class="{ active: isFavorite(emoji) }" role="button" tabindex="-1" :title="isFavorite(emoji) ? i18n.ts.unfavorite : i18n.ts.favorite" :aria-label="isFavorite(emoji) ? i18n.ts.unfavorite : i18n.ts.favorite" :aria-pressed="isFavorite(emoji)" @click.stop.prevent="toggleFavorite(emoji)">
				<i :class="isFavorite(emoji) ? 'ti ti-star-filled' : 'ti ti-star'"></i>
			</span>
		</button>
		<button v-if="hasMore" class="_textButton showMore" @click="showMore">{{ i18n.ts.showMore }} ({{ emojis.length - renderedCount }})</button>
	</div>
</section>
<!-- フォルダの中にはカスタム絵文字やフォルダがある -->
<section v-else v-panel style="border-radius: 6px; border-bottom: 0.5px solid var(--MI_THEME-divider);">
	<header class="_acrylic" @click="toggleShown()">
		<i class="toggle ti-fw" :class="shown ? 'ti ti-chevron-down' : 'ti ti-chevron-up'"></i> <slot></slot> (<i class="ti ti-folder ti-fw"></i>:{{ customEmojiTree?.length }} <i class="ti ti-icons ti-fw"></i>:{{ emojis.length }})
	</header>
	<div v-if="shown" style="padding-left: 9px;">
		<MkEmojiPickerSection
			v-for="child in visibleChildTree"
			:key="`custom:${child.value}`"
			:initialShown="initialShown"
			:emojis="computed(() => visibleCustomEmojis.filter(e => isEmojiInCategory(e, child.category)).map(e => `:${e.name}:`))"
			:hasChildSection="child.children.length !== 0"
			:customEmojiTree="child.children"
			@chosen="nestedChosen"
		>
			{{ child.value || i18n.ts.other }}
		</MkEmojiPickerSection>
	</div>
	<div v-if="shown" class="body">
		<button
			v-for="emoji in renderedEmojis"
			:key="emoji"
			:data-emoji="emoji"
			class="_button item"
			:disabled="disabledEmojis?.value.includes(emoji)"
			@pointerenter="computeButtonTitle"
			@click="emit('chosen', emoji, $event)"
		>
			<MkCustomEmoji v-if="emoji[0] === ':'" class="emoji" :name="emoji" :normal="true"/>
			<MkEmoji v-else class="emoji" :emoji="emoji" :normal="true"/>
			<span v-if="showFavorites" class="star" :class="{ active: isFavorite(emoji) }" role="button" tabindex="-1" :title="isFavorite(emoji) ? i18n.ts.unfavorite : i18n.ts.favorite" :aria-label="isFavorite(emoji) ? i18n.ts.unfavorite : i18n.ts.favorite" :aria-pressed="isFavorite(emoji)" @click.stop.prevent="toggleFavorite(emoji)">
				<i :class="isFavorite(emoji) ? 'ti ti-star-filled' : 'ti ti-star'"></i>
			</span>
		</button>
		<button v-if="hasMore" class="_textButton showMore" @click="showMore">{{ i18n.ts.showMore }} ({{ emojis.length - renderedCount }})</button>
	</div>
</section>
</template>

<script lang="ts" setup>
import { ref, computed } from 'vue';
import { getEmojiName } from '@@/js/emojilist.js';
import type { Ref } from 'vue';
import type { CustomEmojiFolderTree } from '@@/js/emojilist.js';
import { i18n } from '@/i18n.js';
import { useEmojiFavorites } from '@/utility/emoji-favorites.js';
import { customEmojis } from '@/custom-emojis.js';
import { prefer } from '@/preferences.js';
import { isCustomEmojiVisible } from '@/utility/emoji-category-visibility.js';
import MkEmojiPickerSection from '@/components/MkEmojiPicker.section.vue';

const props = defineProps<{
	emojis: string[] | Ref<string[]>;
	disabledEmojis?: Ref<string[]>;
	initialShown?: boolean;
	hasChildSection?: boolean;
	customEmojiTree?: CustomEmojiFolderTree[];
	/** 展開状態を記憶するための一意キー */
	stateKey?: string;
}>();

const { isFavorite, toggleFavorite } = useEmojiFavorites();
const showFavorites = prefer.r.emojiPickerShowFavorites;

const emit = defineEmits<{
	(ev: 'chosen', v: string, event: PointerEvent): void;
}>();

const INITIAL_RENDER_COUNT = 80;

const emojis = computed(() => {
	const value = Array.isArray(props.emojis) ? props.emojis : props.emojis?.value;
	return Array.isArray(value) ? value : [];
});

const renderedCount = ref(INITIAL_RENDER_COUNT);
const renderedEmojis = computed(() => emojis.value.slice(0, renderedCount.value));
const hasMore = computed(() => renderedCount.value < emojis.value.length);

function showMore(): void {
	renderedCount.value += INITIAL_RENDER_COUNT;
}

const visibleCustomEmojis = computed(() => {
	void prefer.r.emojiCategoryOverrides.value;
	return customEmojis.value.filter(isCustomEmojiVisible);
});

function isEmojiInCategory(emoji: { category?: string | null }, category: string): boolean {
	// 空カテゴリノードの category は '' だが、未分類絵文字の category は null。
	return category === ''
		? (emoji.category === 'null' || !emoji.category)
		: emoji.category === category;
}

function subtreeHasVisibleEmoji(node: CustomEmojiFolderTree): boolean {
	if (visibleCustomEmojis.value.some(e => isEmojiInCategory(e, node.category))) return true;
	return node.children.some(child => subtreeHasVisibleEmoji(child));
}

const visibleChildTree = computed(() => (props.customEmojiTree ?? []).filter(subtreeHasVisibleEmoji));

function resolveInitialShown(): boolean {
	const mode = prefer.s.emojiPickerExpandMode;
	if (mode === 'all') return true;
	if (mode === 'default') return !!props.initialShown;
	if (props.stateKey != null && prefer.s.emojiPickerExpandedCategories.includes(props.stateKey)) return true;
	return !!props.initialShown;
}

const shown = ref(resolveInitialShown());

function toggleShown(): void {
	shown.value = !shown.value;
	if (prefer.s.emojiPickerExpandMode !== 'remember' || props.stateKey == null) return;
	const set = new Set(prefer.s.emojiPickerExpandedCategories);
	if (shown.value) set.add(props.stateKey);
	else set.delete(props.stateKey);
	prefer.commit('emojiPickerExpandedCategories', [...set]);
}

/** @see MkEmojiPicker.vue */
function computeButtonTitle(ev: PointerEvent): void {
	const elm = ev.target as HTMLElement;
	const emoji = elm.dataset.emoji;
	if (!emoji) return;
	elm.title = getEmojiName(emoji);
}

function nestedChosen(emoji: string, ev: PointerEvent) {
	emit('chosen', emoji, ev);
}
</script>

<style lang="scss" scoped>
.showMore {
	display: block;
	grid-column: 1 / -1;
	width: 100%;
	padding: 8px;
	font-size: 84%;
	color: var(--MI_THEME-accent);
}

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
</style>
