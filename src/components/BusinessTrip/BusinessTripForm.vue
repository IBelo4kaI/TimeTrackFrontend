<template>
  <form class="trip-form" :style="{ colorScheme: themeStore.isDarkApplied ? 'dark' : 'light' }" @submit.prevent="submit">
    <div class="period-fields">
      <InputUi v-model="draft.startDate" label="Дата начала" type="date" min="1000-01-01" max="9999-12-31" required :disabled="busy" />
      <InputUi v-model="draft.endDate" label="Дата окончания" type="date" :min="draft.startDate || '1000-01-01'" max="9999-12-31" required :disabled="busy" />
    </div>
    <p v-if="periodDays !== null" class="period-summary" role="status">Продолжительность: {{ periodDays }} календ. дн.</p>
    <InputUi v-model="draft.destination" label="Место назначения" placeholder="Например, Москва, ООО «Партнёр»" required :disabled="busy" />
    <label>Цель командировки<textarea v-model="draft.purpose" placeholder="Например, переговоры с заказчиком и подписание договора" required rows="3" :disabled="busy"></textarea></label>
    <label>Комментарий<textarea v-model="draft.comment" placeholder="Дополнительная информация о поездке (необязательно)" rows="3" :disabled="busy"></textarea></label>
    <p v-if="error" role="alert">{{ error }}</p>
    <div class="actions"><ButtonUI :disabled="busy" @click.prevent="submit">{{ busy ? 'Сохранение…' : trip ? 'Сохранить изменения' : 'Создать командировку' }}</ButtonUI><ButtonUI type="muted" :disabled="busy" @click.prevent="$emit('cancel')">Отмена</ButtonUI></div>
  </form>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { useThemeStore } from '@/stores/themes'
import InputUi from '@/components/InputUi.vue'
import ButtonUI from '@/components/ButtonUI.vue'
const props = defineProps({ trip: Object, busy: Boolean })
const emit = defineEmits(['save', 'cancel'])
const draft = reactive({ startDate: '', endDate: '', destination: '', purpose: '', comment: '' })
const error = ref('')
const themeStore = useThemeStore()
const periodDays = computed(() => {
  const { startDate, endDate } = draft
  if (!startDate || !endDate || startDate < '1000-01-01' || endDate > '9999-12-31' || startDate > endDate) return null
  const start = Date.parse(startDate)
  const end = Date.parse(endDate)
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null
  if (new Date(start).toISOString().slice(0, 10) !== startDate || new Date(end).toISOString().slice(0, 10) !== endDate) return null
  return Math.round((end - start) / 86400000) + 1
})
watch(() => props.trip, (trip) => {
  for (const key of Object.keys(draft)) draft[key] = trip?.[key] ?? ''
  draft.startDate = draft.startDate.slice(0, 10)
  draft.endDate = draft.endDate.slice(0, 10)
}, { immediate: true })
function submit() {
  if (props.busy) return
  error.value = ''
  if (!draft.startDate || !draft.endDate || draft.startDate > draft.endDate || draft.startDate < '1000-01-01' || draft.endDate > '9999-12-31') error.value = 'Укажите корректный период командировки'
  else if (!draft.destination.trim() || [...draft.destination.trim()].length > 500 || !draft.purpose.trim()) error.value = 'Укажите место назначения (до 500 символов) и цель командировки'
  if (!error.value) emit('save', { ...draft, destination: draft.destination.trim(), purpose: draft.purpose.trim(), comment: draft.comment.trim() })
}
</script>

<style scoped>
.trip-form { display: flex; flex-direction: column; gap: 1rem; min-width: 0; }
.period-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
.period-fields > * { min-width: 0; }
.period-fields :deep(input) { min-width: 0; box-sizing: border-box; }
.period-summary { margin: 0; color: var(--muted-text); font-size: .85rem; }
label { display: flex; flex-direction: column; gap: .5rem; }
textarea { font: inherit; color: var(--text); background: var(--background); border: 1px solid var(--border-color); border-radius: var(--border-radius); padding: .75rem; resize: vertical; }
.actions { display: flex; flex-wrap: wrap; gap: .5rem; }
textarea::placeholder { color: var(--muted-text); }
[role="alert"] { color: var(--destructive); }
@media (max-width: 600px) { .period-fields { grid-template-columns: minmax(0, 1fr); } }
</style>
