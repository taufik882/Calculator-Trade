<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue'
import NumberField from '@/components/NumberField.vue'
import TextField from '@/components/TextField.vue'
import { useProfilesStore } from '@/stores/profiles'
import type { Profile, ProfileIssue, ProfileType, Quote } from '@/types/profile'
import {
  FUTURES_FIELD_NAMES,
  SPOT_FIELD_NAMES,
  createForm,
  formToDraft,
  futuresKey,
  profileToForm,
  sahamKey,
  spotKey,
} from '@/utils/profileForm'
import type { ConfigSection, FuturesFieldName, SpotFieldName } from '@/utils/profileForm'

/**
 * Form tambah atau ubah profil. Tanpa `profile` berarti profil baru bertipe `type`.
 * Seluruh galat (penguraian angka dan rentang skema) ditampilkan sekaligus di bawah
 * kolom terkait saat Simpan ditekan.
 */
const props = defineProps<{ type: ProfileType; profile?: Profile }>()
const emit = defineEmits<{ saved: [profile: Profile]; cancel: [] }>()

const store = useProfilesStore()
const form = reactive(props.profile ? profileToForm(props.profile) : createForm(props.type))
const errors = ref<Record<string, string>>({})
const generalErrors = ref<string[]>([])
const formElement = ref<HTMLFormElement | null>(null)

const title = computed(() => {
  const kind = props.type === 'saham' ? 'Broker Saham' : 'Exchange Crypto'
  return props.profile ? `Ubah ${kind}` : `Tambah ${kind}`
})

interface FieldDef {
  name: string
  label: string
  placeholder: string
  prefix?: string
  suffix?: string
  optional?: boolean
}

const sahamFields: (FieldDef & { key: string })[] = [
  { key: sahamKey('feeBuyPct'), name: 'feeBuyPct', label: 'Fee Beli', suffix: '%', placeholder: '0,15' },
  { key: sahamKey('feeSellPct'), name: 'feeSellPct', label: 'Fee Jual', suffix: '%', placeholder: '0,25' },
]

const quoteSections: { quote: Quote; title: string; minOrder: Pick<FieldDef, 'prefix' | 'suffix' | 'placeholder'> }[] = [
  { quote: 'IDR', title: 'Spot Rupiah (IDR)', minOrder: { prefix: 'Rp', placeholder: '10000' } },
  { quote: 'USDT', title: 'Spot USDT', minOrder: { suffix: 'USDT', placeholder: '5' } },
]

function spotFieldDefs(section: (typeof quoteSections)[number]): (FieldDef & { name: SpotFieldName })[] {
  return SPOT_FIELD_NAMES.map((name) => {
    switch (name) {
      case 'feeBuyPct':
        return { name, label: 'Fee Beli', suffix: '%', placeholder: '0,1' }
      case 'feeSellPct':
        return { name, label: 'Fee Jual', suffix: '%', placeholder: '0,1' }
      case 'quantityDecimals':
        return { name, label: 'Presisi desimal koin', suffix: 'desimal', placeholder: '6' }
      case 'minOrderValue':
        return { name, label: 'Minimal order', ...section.minOrder }
    }
  })
}

const futuresFields: (FieldDef & { name: FuturesFieldName })[] = FUTURES_FIELD_NAMES.map((name) => {
  switch (name) {
    case 'makerFeePct':
      return { name, label: 'Fee Maker', suffix: '%', placeholder: '0,02' }
    case 'takerFeePct':
      return { name, label: 'Fee Taker', suffix: '%', placeholder: '0,05' }
    case 'mmrPct':
      return { name, label: 'MMR', suffix: '%', placeholder: '0,5' }
    case 'stepSize':
      return { name, label: 'Step Size', placeholder: '0,001' }
    case 'fundingIntervalHours':
      return { name, label: 'Interval funding', suffix: 'jam', placeholder: '8' }
    case 'minNotional':
      return { name, label: 'Minimal notional', suffix: 'USDT', placeholder: '5', optional: true }
  }
})

function setField(key: string, value: string) {
  form.fields[key] = value
  // Galat kolom ini dihapus saat diedit; kolom lain tetap sampai Simpan ditekan lagi.
  if (errors.value[key]) {
    const { [key]: _removed, ...rest } = errors.value
    errors.value = rest
  }
}

function setEnabled(section: ConfigSection, checked: boolean) {
  form.enabled[section] = checked
}

function showIssues(issues: ProfileIssue[]) {
  const byField: Record<string, string> = {}
  const general: string[] = []
  for (const issue of issues) {
    if (issue.path in form.fields) byField[issue.path] ??= issue.message
    else general.push(issue.message)
  }
  errors.value = byField
  generalErrors.value = general
  // Pindahkan fokus ke kolom pertama yang bergalat agar mudah diperbaiki.
  void nextTick(() => formElement.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
}

function onSubmit() {
  errors.value = {}
  generalErrors.value = []

  const result = formToDraft(form)
  if (!result.ok) return showIssues(result.issues)

  const saved = props.profile
    ? store.updateProfile(props.profile.id, result.draft)
    : store.addProfile(result.draft)
  if (!saved.ok) return showIssues(saved.issues)

  emit('saved', saved.profile)
}
</script>

<template>
  <form ref="formElement" class="flex flex-col gap-5" novalidate @submit.prevent="onSubmit">
    <h2 class="text-lg font-semibold">{{ title }}</h2>

    <TextField
      :model-value="form.fields.name ?? ''"
      label="Nama profil"
      :maxlength="60"
      :placeholder="type === 'saham' ? 'Contoh: Broker A' : 'Contoh: Exchange X'"
      :error="errors.name"
      @update:model-value="setField('name', $event)"
    />

    <fieldset v-if="type === 'saham'" class="rounded-lg border border-white/10 p-4">
      <legend class="px-2 text-sm font-semibold">Fee spot</legend>
      <div class="grid gap-4 sm:grid-cols-2">
        <NumberField
          v-for="field in sahamFields"
          :key="field.key"
          :model-value="form.fields[field.key] ?? ''"
          :label="field.label"
          :field-key="field.name"
          :suffix="field.suffix"
          :placeholder="field.placeholder"
          :error="errors[field.key]"
          @update:model-value="setField(field.key, $event)"
        />
      </div>
    </fieldset>

    <template v-else>
      <fieldset
        v-for="section in quoteSections"
        :key="section.quote"
        class="rounded-lg border border-white/10 p-4"
      >
        <legend class="px-2 text-sm font-semibold">{{ section.title }}</legend>
        <label class="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            class="h-5 w-5 accent-aksen"
            :checked="form.enabled[section.quote]"
            @change="setEnabled(section.quote, ($event.target as HTMLInputElement).checked)"
          />
          Didukung exchange ini
        </label>
        <div v-if="form.enabled[section.quote]" class="mt-3 grid gap-4 sm:grid-cols-2">
          <NumberField
            v-for="field in spotFieldDefs(section)"
            :key="field.name"
            :model-value="form.fields[spotKey(section.quote, field.name)] ?? ''"
            :label="field.label"
            :field-key="field.name"
            :prefix="field.prefix"
            :suffix="field.suffix"
            :placeholder="field.placeholder"
            :error="errors[spotKey(section.quote, field.name)]"
            @update:model-value="setField(spotKey(section.quote, field.name), $event)"
          />
        </div>
      </fieldset>

      <fieldset class="rounded-lg border border-white/10 p-4">
        <legend class="px-2 text-sm font-semibold">Futures (USDT)</legend>
        <label class="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            class="h-5 w-5 accent-aksen"
            :checked="form.enabled.futures"
            @change="setEnabled('futures', ($event.target as HTMLInputElement).checked)"
          />
          Exchange ini mendukung futures
        </label>
        <div v-if="form.enabled.futures" class="mt-3 grid gap-4 sm:grid-cols-2">
          <NumberField
            v-for="field in futuresFields"
            :key="field.name"
            :model-value="form.fields[futuresKey(field.name)] ?? ''"
            :label="field.label"
            :field-key="field.name"
            :required="!field.optional"
            :suffix="field.suffix"
            :placeholder="field.placeholder"
            :error="errors[futuresKey(field.name)]"
            @update:model-value="setField(futuresKey(field.name), $event)"
          />
        </div>
      </fieldset>
    </template>

    <ul v-if="generalErrors.length > 0" role="alert" class="list-disc pl-5 text-sm text-rugi">
      <li v-for="message in generalErrors" :key="message">{{ message }}</li>
    </ul>

    <div class="flex flex-wrap gap-3">
      <button
        type="submit"
        class="min-h-11 rounded-md bg-aksen px-5 text-sm font-semibold text-latar hover:opacity-90"
      >
        Simpan
      </button>
      <button
        type="button"
        class="min-h-11 rounded-md border border-white/15 px-5 text-sm hover:border-aksen hover:text-aksen"
        @click="emit('cancel')"
      >
        Batal
      </button>
    </div>
  </form>
</template>