<template>
  <form class="trip-form" :style="{ colorScheme: themeStore.isDarkApplied ? 'dark' : 'light' }" @submit.prevent="onSubmit">
    <ol v-if="wizard" class="stepper" aria-label="Шаги создания командировки">
      <li v-for="(item, index) in steps" :key="item.id" class="stepper-item" :class="{ current: step === index, done: index < furthest && step !== index, invalid: stepHasError(item.id) }">
        <button type="button" class="step-button" :disabled="busy || index > furthest" :aria-current="step === index ? 'step' : undefined" @click="step = index">
          <span class="step-number"><i v-if="index < furthest && step !== index && !stepHasError(item.id)" class="fa-regular fa-check" aria-hidden="true"></i><template v-else>{{ index + 1 }}</template></span>
          <span>{{ item.label }}</span>
        </button>
      </li>
    </ol>

    <section v-if="selectEmployee && (!wizard || stepId === 'who')" class="form-section">
      <h2 v-if="wizard">Сотрудник</h2>
      <Autocomplete
        v-model="employeeId"
        :options="employeeOptions"
        label="Сотрудник"
        label-key="fullName"
        value-key="userId"
        placeholder="Найдите сотрудника по ФИО"
        empty-text="Сотрудники не найдены"
        required
        :is-show-button="false"
        :highlight-match="false"
        :disabled="busy || employeesLoading"
        :error="errors.userId"
        @select="errors.userId = ''"
        @clear="errors.userId = ''"
      />
      <p v-if="employeesLoading" class="muted" role="status">Загрузка сотрудников…</p>
      <p v-if="employeesError" class="field-error" role="alert">{{ employeesError }}</p>
    </section>

    <section v-if="!wizard || stepId === 'period'" class="form-section">
      <h2 v-if="wizard">Период командировки</h2>
      <div class="period-fields">
        <InputUi v-model="draft.startDate" label="Дата начала" type="date" min="1000-01-01" max="9999-12-31" required :disabled="busy" :error="errors.startDate" @input="errors.startDate = ''" />
        <InputUi v-model="draft.endDate" label="Дата окончания" type="date" :min="draft.startDate || '1000-01-01'" max="9999-12-31" required :disabled="busy" :error="errors.endDate" @input="errors.endDate = ''" />
      </div>
      <p class="period-summary" role="status"><template v-if="periodDays !== null">Продолжительность: <strong>{{ periodDays }} календ. дн.</strong></template><template v-else>Выберите даты начала и окончания командировки</template></p>
    </section>

    <section v-if="!wizard || stepId === 'details'" class="form-section">
      <h2 v-if="wizard">Цель и комментарий</h2>
      <InputUi v-model="draft.destination" label="Место назначения" placeholder="Например, Москва, ООО «Партнёр»" required :disabled="busy" :error="errors.destination" @input="errors.destination = ''" />
      <label><span>Цель командировки <span class="required">*</span></span><textarea v-model="draft.purpose" placeholder="Например, переговоры с заказчиком и подписание договора" required rows="3" :disabled="busy" :aria-invalid="!!errors.purpose" @input="errors.purpose = ''"></textarea><span v-if="errors.purpose" class="field-error" role="alert">{{ errors.purpose }}</span></label>
      <label>Комментарий<textarea v-model="draft.comment" placeholder="Дополнительная информация о поездке (необязательно)" rows="3" :disabled="busy"></textarea></label>
    </section>

    <section v-if="wizard && stepId === 'review'" class="form-section">
      <h2>Проверка командировки</h2>
      <dl class="summary">
        <div class="summary-row"><dt>Сотрудник</dt><dd>{{ selectedEmployeeName }}</dd><button v-if="selectEmployee" type="button" class="summary-edit" :disabled="busy" @click="goTo('who')">Изменить</button></div>
        <div class="summary-row"><dt>Период</dt><dd>{{ formatDate(draft.startDate) }} — {{ formatDate(draft.endDate) }}<span v-if="periodDays !== null" class="summary-duration">{{ periodDays }} календ. дн.</span></dd><button type="button" class="summary-edit" :disabled="busy" @click="goTo('period')">Изменить</button></div>
        <div class="summary-row"><dt>Место назначения</dt><dd>{{ draft.destination }}</dd><button type="button" class="summary-edit" :disabled="busy" @click="goTo('details')">Изменить</button></div>
        <div class="summary-row"><dt>Цель командировки</dt><dd>{{ draft.purpose }}</dd><button type="button" class="summary-edit" :disabled="busy" @click="goTo('details')">Изменить</button></div>
        <div class="summary-row"><dt>Комментарий</dt><dd>{{ draft.comment || '—' }}</dd><button type="button" class="summary-edit" :disabled="busy" @click="goTo('details')">Изменить</button></div>
      </dl>
    </section>

    <div class="actions">
      <ButtonUI v-if="wizard && step > 0" type="muted" icon="fa-regular fa-arrow-left" :disabled="busy" @click.prevent="step--">Назад</ButtonUI>
      <ButtonUI type="muted" :disabled="busy" @click.prevent="$emit('cancel')">Отмена</ButtonUI>
      <ButtonUI v-if="wizard && stepId !== 'review'" class="submit-button" icon="fa-regular fa-arrow-right" :disabled="busy || (stepId === 'who' && employeeBlocked)" @click.prevent="next">Далее</ButtonUI>
      <ButtonUI v-else class="submit-button" :type="wizard ? 'success' : 'accent'" :icon="wizard ? 'fa-regular fa-check' : undefined" :disabled="busy || employeeBlocked" @click.prevent="submit">{{ busy ? 'Сохранение…' : wizard ? 'Создать командировку' : 'Сохранить изменения' }}</ButtonUI>
    </div>
  </form>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { useThemeStore } from '@/stores/themes'
import InputUi from '@/components/InputUi.vue'
import ButtonUI from '@/components/ButtonUI.vue'
import Autocomplete from '@/components/Autocomplete.vue'
const props = defineProps({
  trip: Object,
  busy: Boolean,
  selectEmployee: Boolean,
  employees: { type: Array, default: () => [] },
  initialEmployeeId: { type: String, default: '' },
  currentEmployeeName: { type: String, default: '' },
  currentUserId: { type: String, default: '' },
  canCreateOwn: Boolean,
  employeesLoading: Boolean,
  employeesError: { type: String, default: '' },
})
const emit = defineEmits(['save', 'cancel', 'dirty'])
const draft = reactive({ startDate: '', endDate: '', destination: '', purpose: '', comment: '' })
const errors = reactive({ userId: '', startDate: '', endDate: '', destination: '', purpose: '' })
const employeeId = ref('')
const employeeOptions = computed(() => {
  const options = props.employeesError ? [] : props.employees
  if (!props.canCreateOwn || !props.currentUserId || options.some((employee) => employee.userId === props.currentUserId)) return options
  return [{ userId: props.currentUserId, fullName: props.currentEmployeeName || 'Я' }, ...options]
})
const employeeBlocked = computed(() => props.selectEmployee && (props.employeesLoading || !!props.employeesError) && !(props.canCreateOwn && employeeId.value === props.currentUserId))
watch(() => props.initialEmployeeId, (id) => { employeeId.value = id }, { immediate: true })
const themeStore = useThemeStore()
const wizard = computed(() => !props.trip)
const steps = computed(() => [
  ...(props.selectEmployee ? [{ id: 'who', label: 'Сотрудник' }] : []),
  { id: 'period', label: 'Период' },
  { id: 'details', label: 'Цель и комментарий' },
  { id: 'review', label: 'Проверка' },
])
const step = ref(0)
const furthest = ref(0)
const stepId = computed(() => steps.value[step.value]?.id)
const selectedEmployeeName = computed(() => props.selectEmployee
  ? employeeOptions.value.find((employee) => employee.userId === employeeId.value)?.fullName || 'Сотрудник недоступен'
  : props.currentEmployeeName || 'Текущий сотрудник')
const formatDate = (value) => value ? value.split('-').reverse().join('.') : '—'
const periodDays = computed(() => {
  const { startDate, endDate } = draft
  if (!startDate || !endDate || startDate < '1000-01-01' || endDate > '9999-12-31' || startDate > endDate) return null
  const start = Date.parse(startDate)
  const end = Date.parse(endDate)
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null
  if (new Date(start).toISOString().slice(0, 10) !== startDate || new Date(end).toISOString().slice(0, 10) !== endDate) return null
  return Math.round((end - start) / 86400000) + 1
})
const dirty = computed(() => Object.values(draft).some(Boolean) || employeeId.value !== props.initialEmployeeId)
watch(dirty, (value) => emit('dirty', value), { immediate: true })
watch(() => props.trip, (trip) => {
  for (const key of Object.keys(draft)) draft[key] = trip?.[key] ?? ''
  draft.startDate = draft.startDate.slice(0, 10)
  draft.endDate = draft.endDate.slice(0, 10)
  for (const key of Object.keys(errors)) errors[key] = ''
  step.value = 0
  furthest.value = 0
}, { immediate: true })
function validateWho() {
  errors.userId = props.selectEmployee && !employeeOptions.value.some((employee) => employee.userId === employeeId.value) ? 'Выберите сотрудника из списка' : ''
  if (props.selectEmployee && employeeId.value === props.currentUserId && !props.canCreateOwn) errors.userId = 'Нет права на создание командировки за себя'
  return !errors.userId && !employeeBlocked.value
}
function validatePeriod() {
  errors.startDate = !draft.startDate || draft.startDate < '1000-01-01' ? 'Укажите корректную дату начала' : ''
  errors.endDate = !draft.endDate || periodDays.value === null ? 'Укажите корректную дату окончания, не раньше даты начала' : ''
  return !errors.startDate && !errors.endDate
}
function validateDetails() {
  errors.destination = !draft.destination.trim() || [...draft.destination.trim()].length > 500 ? 'Укажите место назначения (до 500 символов)' : ''
  errors.purpose = !draft.purpose.trim() ? 'Укажите цель командировки' : ''
  return !errors.destination && !errors.purpose
}
function stepHasError(id) {
  if (id === 'who') return !!errors.userId || (!!props.employeesError && employeeId.value !== props.currentUserId)
  if (id === 'period') return !!errors.startDate || !!errors.endDate
  if (id === 'details') return !!errors.destination || !!errors.purpose
  return false
}
function goTo(id) { step.value = steps.value.findIndex((item) => item.id === id) }
function next() {
  if (props.busy) return
  const valid = stepId.value === 'who' ? validateWho() : stepId.value === 'period' ? validatePeriod() : validateDetails()
  if (!valid) return
  step.value++
  furthest.value = Math.max(furthest.value, step.value)
}
function onSubmit() {
  if (wizard.value && stepId.value !== 'review') next()
  else submit()
}
function submit() {
  if (props.busy) return
  if (!validateWho()) { if (wizard.value) goTo('who'); return }
  if (!validatePeriod()) { if (wizard.value) goTo('period'); return }
  if (!validateDetails()) { if (wizard.value) goTo('details'); return }
  emit('save', { ...draft, ...(props.selectEmployee ? { userId: employeeId.value } : {}), destination: draft.destination.trim(), purpose: draft.purpose.trim(), comment: draft.comment.trim() })
}
</script>

<style scoped>
.trip-form, .form-section { display: flex; flex-direction: column; gap: 1rem; min-width: 0; }
h2 { margin: 0; font-size: 1.15rem; }
.stepper { display: flex; gap: .5rem; list-style: none; margin: 0 0 .5rem; padding: 0; }
.stepper-item { flex: 1; min-width: 0; }
.step-button { display: flex; align-items: center; gap: .5rem; width: 100%; height: 100%; padding: .6rem; border: 1px solid var(--border-color); border-radius: var(--border-radius); background: var(--foreground); color: var(--muted-text); font: inherit; font-size: .85rem; text-align: left; cursor: pointer; }
.step-button:disabled { opacity: .6; cursor: default; }
.step-button > span:last-child { overflow-wrap: anywhere; }
.step-number { display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; width: 1.7rem; height: 1.7rem; border-radius: 50%; background: var(--muted-foreground); font-weight: 700; }
.current .step-button { border-color: var(--accent); color: var(--text); }
.current .step-number { background: var(--accent); color: var(--on-accent); }
.done .step-number { background: var(--muted-success); color: var(--success); }
.invalid .step-button { border-color: var(--destructive); }
.invalid .step-number { background: var(--muted-destructive); color: var(--destructive); }
.period-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
.period-fields > * { min-width: 0; }
.trip-form :deep(input) { min-width: 0; box-sizing: border-box; }
.period-summary { padding: .75rem; background: var(--muted-foreground); border-radius: var(--border-radius); }
.period-summary, .muted { margin: 0; color: var(--muted-text); font-size: .85rem; }
label { display: flex; flex-direction: column; gap: .5rem; }
textarea { font: inherit; color: var(--text); background: var(--background); border: 1px solid var(--border-color); border-radius: var(--border-radius); padding: .75rem; resize: vertical; }
textarea::placeholder { color: var(--muted-text); }
.field-error, .required { color: var(--destructive); font-size: .85rem; }
.summary { display: flex; flex-direction: column; margin: 0; }
.summary-row { display: grid; grid-template-columns: minmax(7rem, 1fr) minmax(0, 2fr) auto; gap: .75rem; align-items: baseline; padding: .85rem 0; border-bottom: 1px solid var(--border-color); }
.summary-row:last-child { border-bottom: 0; }
.summary dt { color: var(--muted-text); font-size: .85rem; }
.summary dd { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.summary-duration { display: block; margin-top: .35rem; color: var(--muted-text); font-size: .85rem; }
.summary-edit { border: 0; padding: .25rem 0; background: none; color: var(--accent); font: inherit; font-size: .85rem; cursor: pointer; }
.summary-edit:disabled { opacity: .6; cursor: default; }
.step-button:focus-visible, .summary-edit:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.actions { display: flex; flex-wrap: wrap; gap: .5rem; }
.submit-button { margin-left: auto; }
@media (max-width: 600px) {
  .period-fields { grid-template-columns: minmax(0, 1fr); }
  .step-button { flex-direction: column; text-align: center; gap: .35rem; padding: .5rem .25rem; font-size: .75rem; }
  .summary-row { grid-template-columns: minmax(0, 1fr) auto; gap: .4rem; }
  .summary dt { grid-column: 1 / -1; }
  .actions > button { height: auto; min-height: 3rem; padding: .6rem; font-size: .85rem; }
}
</style>
