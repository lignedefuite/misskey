<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModalWindow
	ref="dialogEl"
	:width="480"
	:height="560"
	:withOkButton="false"
	@click="cancel()"
	@close="cancel()"
	@closed="emit('closed')"
	@esc="cancel()"
>
	<template #header>
		{{ i18n.ts.private }}
	</template>

	<div class="_spacer" style="--MI_SPACER-w: 600px;">
		<div class="_gaps">
			<MkButton primary @click="create">
				<i class="ti ti-plus"></i> {{ i18n.ts.add }}
			</MkButton>

			<MkLoading v-if="loading"/>
			<MkResult v-else-if="personas.length === 0" type="empty" :text="i18n.ts.noNotes"/>
			<div v-else class="_gaps_s">
				<div v-for="persona in personas" :key="persona.id" v-panel :class="$style.persona">
					<div :class="$style.personaBody">
						<div :class="$style.personaName">{{ persona.name }}</div>
						<div v-if="persona.description != null" :class="$style.personaDescription">{{ persona.description }}</div>
					</div>
					<div class="_buttons">
						<MkButton small @click="edit(persona)">
							<i class="ti ti-edit"></i> {{ i18n.ts.edit }}
						</MkButton>
						<MkButton small danger @click="remove(persona)">
							<i class="ti ti-trash"></i> {{ i18n.ts.delete }}
						</MkButton>
					</div>
				</div>
			</div>
		</div>
	</div>
</MkModalWindow>
</template>

<script lang="ts" setup>
import { ref, shallowRef, onMounted } from 'vue';
import MkModalWindow from '@/components/MkModalWindow.vue';
import MkButton from '@/components/MkButton.vue';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';

type PrivatePersona = {
	id: string;
	name: string;
	avatarUrl: string | null;
	description: string | null;
};

const emit = defineEmits<{
	(ev: 'closed'): void;
}>();

const dialogEl = shallowRef<InstanceType<typeof MkModalWindow>>();
const personas = ref<PrivatePersona[]>([]);
const loading = ref(true);

async function load() {
	loading.value = true;
	try {
		personas.value = await misskeyApi('private-personas/list') as PrivatePersona[];
	} finally {
		loading.value = false;
	}
}

async function create() {
	const { canceled, result } = await os.inputText({
		title: i18n.ts.private,
		minLength: 1,
		maxLength: 64,
	});
	if (canceled || result == null) return;

	await os.apiWithDialog('private-personas/create', { name: result });
	await load();
}

async function edit(persona: PrivatePersona) {
	const { canceled, result } = await os.inputText({
		title: i18n.ts.edit,
		default: persona.name,
		minLength: 1,
		maxLength: 64,
	});
	if (canceled || result == null) return;

	await os.apiWithDialog('private-personas/update', {
		personaId: persona.id,
		name: result,
	});
	await load();
}

async function remove(persona: PrivatePersona) {
	const { canceled } = await os.confirm({
		type: 'warning',
		text: i18n.ts.deleteConfirm,
	});
	if (canceled) return;

	try {
		await os.apiWithDialog('private-personas/delete', { personaId: persona.id });
		await load();
	} catch {
		// os.apiWithDialog がエラーを表示する
	}
}

function cancel() {
	dialogEl.value?.close();
}

onMounted(load);
</script>

<style lang="scss" module>
.persona {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	padding: 12px 14px;
}

.personaBody {
	min-width: 0;
}

.personaName {
	font-weight: bold;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.personaDescription {
	margin-top: 4px;
	font-size: 0.85em;
	color: var(--MI_THEME-fgTransparentWeak);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
</style>
