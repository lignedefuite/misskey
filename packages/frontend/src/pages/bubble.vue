<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div class="_spacer" style="--MI_SPACER-w: 800px;">
		<div :class="$style.intro">
			<p>{{ i18n.ts.bubbleDescription || '来自 wxw.moe / m.otter.homes 的公开时间线聚合。' }}</p>
			<MkButton :disabled="loading" @click="load">{{ i18n.ts.reload }}</MkButton>
		</div>

		<div v-if="items.length > 0" :class="$style.feed">
			<article v-for="item in items" :key="item.id" :class="$style.card">
				<header :class="$style.head">
					<a :href="item.account.url" target="_blank" rel="noopener noreferrer">
						<img :class="$style.avatar" :src="avatar(item.account.avatarUrl)" alt="" loading="lazy" />
					</a>
					<div :class="$style.identity">
						<a :href="item.account.url" target="_blank" rel="noopener noreferrer" :class="$style.displayName">{{ item.account.displayName }}</a>
						<span :class="$style.acct">@{{ item.account.acct }}</span>
					</div>
					<a :href="item.url" target="_blank" rel="noopener noreferrer" :class="$style.time">{{ formatDate(item.createdAt) }}</a>
				</header>

				<details v-if="item.sensitive || item.spoilerText" :class="$style.spoiler">
					<summary>{{ item.spoilerText || i18n.ts.sensitive }}</summary>
					<div :class="$style.body">
						<div v-html="item.content"></div>
						<div v-if="item.media.length > 0" :class="$style.media">
							<a v-for="media in item.media" :key="media.id" :href="proxied(media.url)" target="_blank" rel="noopener noreferrer">
								<img :src="proxied(media.previewUrl ?? media.url, 'preview')" :alt="media.description ?? ''" loading="lazy" />
							</a>
						</div>
					</div>
				</details>
				<div v-else :class="$style.body">
					<div v-html="item.content"></div>
					<div v-if="item.media.length > 0" :class="$style.media">
						<a v-for="media in item.media" :key="media.id" :href="proxied(media.url)" target="_blank" rel="noopener noreferrer">
							<img :src="proxied(media.previewUrl ?? media.url, 'preview')" :alt="media.description ?? ''" loading="lazy" />
						</a>
					</div>
				</div>

				<footer :class="$style.foot">
					<span :class="$style.source">{{ item.host }}</span>
					<span>{{ item.repliesCount }} {{ i18n.ts.replies }}</span>
					<span>{{ item.reblogsCount }} {{ i18n.ts.renotes }}</span>
					<span>{{ item.favouritesCount }} {{ i18n.ts.reactions }}</span>
					<a :href="item.url" target="_blank" rel="noopener noreferrer">{{ i18n.ts.openInNewTab }}</a>
				</footer>
			</article>
		</div>

		<MkResult v-else-if="!loading" type="empty" :text="i18n.ts.noNotes" />
		<MkLoading v-if="loading" :em="true" />
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { onMounted, ref } from 'vue';
import type { BubbleItem } from '@/types/bubble.js';
import MkButton from '@/components/MkButton.vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import { getProxiedImageUrl } from '@/utility/media-proxy.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';

const items = ref<BubbleItem[]>([]);
const loading = ref(false);

function avatar(url: string) {
	return getProxiedImageUrl(url, 'avatar');
}

function proxied(url: string, type?: 'preview') {
	return getProxiedImageUrl(url, type);
}

function formatDate(value: string) {
	return new Date(value).toLocaleString();
}

async function load() {
	loading.value = true;
	try {
		items.value = await misskeyApi('bubble/timeline', { limit: 40 }) as unknown as BubbleItem[];
	} finally {
		loading.value = false;
	}
}

onMounted(load);

definePage(() => ({
	title: i18n.ts.bubble || 'Bubble',
	icon: 'ti ti-bubble',
}));
</script>

<style lang="scss" module>
.intro {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16px;
	margin-bottom: var(--MI-margin);
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 0.9em;
}

.intro p {
	margin: 0;
}

.feed {
	display: flex;
	flex-direction: column;
	gap: var(--MI-margin);
}

.card {
	padding: 16px;
	background: var(--MI_THEME-panel);
	border: 1px solid var(--MI_THEME-divider);
	border-radius: var(--MI-radius);
}

.head {
	display: flex;
	align-items: center;
	gap: 10px;
}

.avatar {
	width: 42px;
	height: 42px;
	border-radius: 50%;
	object-fit: cover;
}

.identity {
	display: flex;
	flex-direction: column;
	min-width: 0;
	flex: 1;
}

.displayName {
	color: var(--MI_THEME-fg);
	font-weight: 600;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.acct {
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 0.8em;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.time {
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 0.8em;
	white-space: nowrap;
}

.body {
	margin-top: 12px;
	line-height: 1.65;
	overflow-wrap: anywhere;
}

.body :global(p) {
	margin: 0 0 0.6em;
}

.body :global(a) {
	color: var(--MI_THEME-link);
}

.spoiler {
	margin-top: 12px;
}

.spoiler summary {
	cursor: pointer;
	color: var(--MI_THEME-warn);
}

.media {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
	gap: 8px;
	margin-top: 12px;
}

.media a {
	display: block;
	aspect-ratio: 4 / 3;
	overflow: hidden;
	background: var(--MI_THEME-bgTransparent);
	border-radius: 8px;
}

.media img {
	width: 100%;
	height: 100%;
	object-fit: cover;
}

.foot {
	display: flex;
	flex-wrap: wrap;
	gap: 12px;
	margin-top: 12px;
	padding-top: 10px;
	border-top: 1px solid var(--MI_THEME-divider);
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 0.8em;
}

.source {
	color: var(--MI_THEME-accent);
	font-weight: 600;
}

@media (max-width: 500px) {
	.card {
		padding: 12px;
	}

	.intro {
		align-items: flex-start;
	}
}
</style>
