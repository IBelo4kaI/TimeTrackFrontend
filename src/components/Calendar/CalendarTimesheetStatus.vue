<template>
  <div class="timesheet-status">
    <component
      :is="canToggleWeeks ? 'button' : 'div'"
      :type="canToggleWeeks ? 'button' : undefined"
      class="status-header"
      :class="{
        'status-header--toggle': canToggleWeeks,
        'status-header--collapsed': !hasExpandedContent,
      }"
      :aria-expanded="canToggleWeeks ? isWeeksExpanded : undefined"
      v-tooltip="
        canToggleWeeks
          ? {
              content: isWeeksExpanded ? 'Скрыть список недель' : 'Показать недели',
              position: 'left',
            }
          : undefined
      "
      @click="canToggleWeeks && toggleWeeks()"
    >
      <div class="status-header__top">
        <span
          :class="['status-value', meta?.type, { unavailable: !meta }]"
          role="status"
        >
          {{ loading ? 'Загрузка…' : headerLabel }}
        </span>
        <i
          v-if="canToggleWeeks"
          class="fa-regular fa-chevron-down status-chevron"
          :class="{ 'status-chevron--open': isWeeksExpanded }"
          aria-hidden="true"
        ></i>
      </div>
      <div
        v-if="!loading && requiresApproval && weeks.length"
        class="weeks-progress"
        :aria-label="`Подтверждено ${approvedCount} из ${weeks.length} недель`"
      >
        <div
          class="weeks-progress__bar"
          :style="{ width: `${(approvedCount / weeks.length) * 100}%` }"
        ></div>
      </div>
    </component>

    <template v-if="isWeeksExpanded">
    <div
      v-if="!loading && requiresApproval && weeks.length"
      class="weeks-list"
      role="list"
      aria-label="Недели месяца"
    >
      <div
        v-for="(week, idx) in weeks"
        :key="week.weekStart"
        class="week-row"
        :class="{
          'week-row--approved': week.status === 'approved',
          'week-row--ready': week.status !== 'approved' && week.approvable,
          'week-row--future': week.status !== 'approved' && !week.approvable,
        }"
        role="listitem"
      >
        <div
          class="week-row__info"
          v-tooltip="{ content: weekDetailsTooltip(idx + 1, week), position: 'left' }"
        >
          <i class="week-row__icon" :class="weekIcon(week)"></i>
          <div class="week-row__text">
            <span class="week-row__range">
              {{ formatWeekRangeShort(week.weekStart, week.weekEnd) }}
            </span>
            <span class="week-row__sub">{{ weekSubLabel(week) }}</span>
          </div>
        </div>

        <div v-if="calendar.canApprove" class="week-row__action">
          <button
            v-if="week.status === 'approved'"
            type="button"
            class="week-btn week-btn--muted"
            :disabled="isWeekBusy(week)"
            @click="calendar.setWeekApproval(week.weekStart, false)"
          >
            {{ calendar.isWeekPending(week.weekStart) ? '…' : 'Снять' }}
          </button>
          <button
            v-else-if="week.approvable"
            type="button"
            class="week-btn week-btn--success"
            :disabled="isWeekBusy(week)"
            @click="calendar.setWeekApproval(week.weekStart, true)"
          >
            {{ calendar.isWeekPending(week.weekStart) ? '…' : 'Подтвердить' }}
          </button>
          <button
            v-else-if="calendar.canApproveEarly"
            type="button"
            class="week-btn week-btn--early"
            :disabled="isWeekBusy(week)"
            v-tooltip="{
              content: `Досрочное подтверждение (${opensLabel(week)})`,
              position: 'left',
            }"
            @click="calendar.setWeekApproval(week.weekStart, true)"
          >
            {{ calendar.isWeekPending(week.weekStart) ? '…' : 'Досрочно' }}
          </button>
          <span
            v-else
            class="week-locked-pill"
            v-tooltip="{ content: opensLabel(week), position: 'left' }"
          >
            <i class="fa-regular fa-clock"></i>
          </span>
        </div>
      </div>
    </div>

    <div
      v-if="!loading && meta && requiresApproval && calendar.canApprove && weeks.length"
      class="batch-actions"
    >
      <ButtonUI
        v-if="approvablePendingCount > 0"
        class="approval-action"
        type="success"
        :disabled="batchBusy"
        @click="calendar.setApproval(true)"
      >
        {{
          calendar.approvalPending
            ? 'Сохранение…'
            : approvablePendingCount === weeks.length - approvedCount
              ? 'Подтвердить все доступные'
              : `Подтвердить доступные (${approvablePendingCount})`
        }}
      </ButtonUI>
      <ButtonUI
        v-else-if="incompletePendingCount > 0 && calendar.canApproveEarly"
        class="approval-action"
        type="muted"
        :disabled="batchBusy"
        @click="calendar.setApproval(true)"
      >
        {{
          calendar.approvalPending
            ? 'Сохранение…'
            : `Подтвердить досрочно (${incompletePendingCount})`
        }}
      </ButtonUI>

      <ButtonUI
        v-if="approvedCount > 0"
        class="approval-action approval-action--secondary"
        type="muted"
        :disabled="batchBusy"
        @click="calendar.setApproval(false)"
      >
        {{
          calendar.approvalPending
            ? 'Сохранение…'
            : 'Снять со всех недель'
        }}
      </ButtonUI>
    </div>

    <p
      v-if="
        !loading &&
        meta &&
        calendar.canApprove &&
        requiresApproval &&
        approvablePendingCount === 0 &&
        incompletePendingCount > 0 &&
        !calendar.canApproveEarly
      "
      class="approval-note"
    >
      Ближайшая неделя откроется для подтверждения {{ nextOpensText }}.
    </p>

    <p v-if="!loading && calendar.hasAnyLockedWeek" class="approval-note">
      {{
        calendar.allWeeksLocked
          ? 'Все недели месяца подтверждены. Для правок обратитесь к руководителю или администратору.'
          : 'Подтверждённые недели закрыты для редактирования. Открытые недели можно изменять свободно.'
      }}
    </p>
    </template>

    <ButtonUI
      v-if="!loading && (!meta || calendar.historyError)"
      class="retry"
      :disabled="calendar.mutationPending || calendar.approvalPending"
      @click="calendar.initialFetch()"
    >
      Повторить
    </ButtonUI>
    <span
      v-if="!loading && calendar.historyError"
      class="history-error"
      role="status"
    >
      {{ calendar.historyError }}
    </span>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import ButtonUI from '@/components/ButtonUI.vue'
import { TIMESHEET_STATUSES } from '@/constants/timesheet.constants'
import {
  formatApprovableAt,
  formatApprovedDateTime,
  formatWeekRangeShort,
} from '@/utils/timesheetWeeks.utils'

const STORAGE_KEY = 'calendar_timesheet_weeks_expanded'
const readStoredExpanded = () => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved === null ? true : saved === 'true'
  } catch {
    return true
  }
}

const props = defineProps({ calendar: { type: Object, required: true } })
const isWeeksExpanded = ref(readStoredExpanded())

const toggleWeeks = () => {
  isWeeksExpanded.value = !isWeeksExpanded.value
  try {
    localStorage.setItem(STORAGE_KEY, String(isWeeksExpanded.value))
  } catch {
    // ignore storage errors
  }
}

const staleState = computed(() => {
  const state = props.calendar.monthState
  const date = props.calendar.currentDate
  return (
    state &&
    (state.userId !== props.calendar.selectedUserId ||
      state.year !== date.getFullYear() ||
      state.month !== date.getMonth() + 1)
  )
})

const loading = computed(() => props.calendar.isLoading || !!staleState.value)
const requiresApproval = computed(
  () => props.calendar.monthState?.requiresApproval !== false
)
const weeks = computed(() => props.calendar.monthWeeks || [])
const canToggleWeeks = computed(
  () => !loading.value && requiresApproval.value && weeks.value.length > 0
)
const hasExpandedContent = computed(() => {
  if (!loading.value && (!meta.value || props.calendar.historyError)) return true
  if (!isWeeksExpanded.value) return false
  return canToggleWeeks.value || (!loading.value && props.calendar.hasAnyLockedWeek)
})
const approvedCount = computed(
  () => weeks.value.filter((w) => w.status === 'approved').length
)
const approvablePendingCount = computed(
  () => weeks.value.filter((w) => w.status !== 'approved' && w.approvable).length
)
const incompletePendingCount = computed(
  () => weeks.value.filter((w) => w.status !== 'approved' && !w.approvable).length
)

const nextOpensText = computed(() => {
  const next = weeks.value.find((w) => w.status !== 'approved' && !w.approvable)
  return next?.approvableAt ? formatApprovableAt(next.approvableAt) : 'позже'
})

const meta = computed(() => {
  if (loading.value) return null
  if (!props.calendar.monthState) return null
  if (!requiresApproval.value) {
    return { label: 'Подтверждение не требуется', type: 'muted' }
  }
  return TIMESHEET_STATUSES[props.calendar.monthState.status] || null
})

const headerLabel = computed(() => {
  if (!meta.value) return 'Статус недоступен'
  if (!requiresApproval.value) return meta.value.label
  if (props.calendar.monthState?.status === 'partial' && weeks.value.length) {
    return `Подтверждено ${approvedCount.value} из ${weeks.value.length} нед.`
  }
  return meta.value.label
})

const batchBusy = computed(
  () =>
    props.calendar.approvalPending ||
    props.calendar.mutationPending ||
    loading.value ||
    props.calendar.pendingWeeks.size > 0
)

const isWeekBusy = (week) =>
  props.calendar.isWeekPending(week.weekStart) ||
  props.calendar.mutationPending ||
  loading.value

const weekIcon = (week) => {
  if (week.status === 'approved') return 'fa-regular fa-circle-check'
  if (week.approvable) return 'fa-regular fa-circle-exclamation'
  return 'fa-regular fa-clock'
}

const opensLabel = (week) => {
  const formatted = formatApprovableAt(week.approvableAt)
  return formatted ? `Откроется ${formatted}` : 'Неделя ещё не завершена'
}

const weekSubLabel = (week) => {
  if (week.status === 'approved') return 'Подтверждена'
  if (week.approvable) {
    return props.calendar.canApprove
      ? 'Можно подтвердить'
      : 'Ожидает подтверждения'
  }
  const formatted = formatApprovableAt(week.approvableAt)
  return formatted ? `с ${formatted}` : 'Ожидает завершения'
}

const weekDetailsTooltip = (index, week) => {
  const range = formatWeekRangeShort(week.weekStart, week.weekEnd)
  if (week.status === 'approved') {
    const who = props.calendar.approverName(week.approvedBy)
    const when = week.approvedAt ? formatApprovedDateTime(week.approvedAt) : ''
    const extra = [who, when].filter(Boolean).join(', ')
    return `Н${index} (${range}) · Подтверждена${extra ? ` · ${extra}` : ''}`
  }
  if (week.approvable) {
    return `Н${index} (${range}) · Доступна к подтверждению`
  }
  return `Н${index} (${range}) · ${opensLabel(week)}`
}
</script>

<style scoped>
.timesheet-status {
  display: flex;
  flex-direction: column;
  min-width: 0;
  width: 100%;
  background: var(--foreground);
  border: 0.07rem solid var(--border-color);
  border-radius: var(--border-radius);
  overflow: hidden;
  transition: border-color 0.2s ease;
}

.timesheet-status:has(.status-header--toggle:hover) {
  border-color: var(--accent);
}

.status-header {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  width: 100%;
  padding: 0.71rem;
  border-bottom: 0.07rem solid var(--border-color);
  text-align: left;
  transition: background 0.15s ease;
}

.status-header--collapsed {
  border-bottom: none;
}

.status-header--toggle {
  cursor: pointer;
}

.status-header__top {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  position: relative;
}

.status-value {
  text-align: center;
  font-weight: 700;
  font-size: 0.95rem;
  overflow-wrap: anywhere;
}

.status-header--toggle .status-value {
  padding-inline: 1.25rem;
}

.status-chevron {
  position: absolute;
  right: 0;
  font-size: 0.8rem;
  color: var(--muted-text);
  transition: transform 0.2s ease;
}

.status-chevron--open {
  transform: rotate(180deg);
}

.status-value.muted,
.unavailable {
  color: var(--muted-text);
}

.status-value.success {
  color: var(--success);
}

.status-value.warn {
  color: var(--warn);
}

.weeks-progress {
  width: 100%;
  height: 0.32rem;
  border-radius: 999px;
  background: var(--background);
  overflow: hidden;
}

.weeks-progress__bar {
  height: 100%;
  background: var(--success);
  border-radius: 999px;
  transition: width 0.25s ease;
}

.weeks-list {
  display: flex;
  flex-direction: column;
}

.week-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.48rem 0.71rem;
  border-bottom: 0.07rem solid var(--border-color);
  font-size: 0.84rem;
}

.week-row:last-child {
  border-bottom: none;
}

.week-row__info {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-width: 0;
  flex: 1;
}

.week-row__icon {
  font-size: 0.95rem;
  flex-shrink: 0;
  color: var(--muted-text);
}

.week-row--approved .week-row__icon {
  color: var(--success);
}

.week-row--ready .week-row__icon {
  color: var(--warn);
}

.week-row__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.25;
}

.week-row__range {
  font-weight: 600;
  color: var(--text);
  white-space: nowrap;
}

.week-row__sub {
  font-size: 0.72rem;
  font-weight: 400;
  color: var(--muted-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.week-row__action {
  flex-shrink: 0;
}

.week-btn {
  padding: 0.28rem 0.55rem;
  border-radius: calc(var(--border-radius) * 0.7);
  font-size: 0.76rem;
  font-weight: 600;
  cursor: pointer;
  border: 0.07rem solid var(--border-color);
  transition: all 0.2s ease;
  white-space: nowrap;
}

.week-btn:disabled {
  opacity: 0.55;
  cursor: wait;
}

.week-btn--success {
  background: var(--success);
  border-color: var(--success);
  color: #fff;
}

.week-btn--success:hover:not(:disabled) {
  background: var(--muted-success);
  color: var(--text);
}

.week-btn--muted {
  background: var(--background);
  color: var(--muted-text);
}

.week-btn--muted:hover:not(:disabled) {
  color: var(--text);
  border-color: var(--muted-text);
}

.week-btn--early {
  background: var(--muted-accent);
  border-color: var(--accent);
  color: var(--accent);
}

.week-btn--early:hover:not(:disabled) {
  background: var(--accent);
  color: var(--on-accent);
}

.week-locked-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.75rem;
  height: 1.75rem;
  border-radius: 50%;
  background: var(--background);
  color: var(--muted-text);
  font-size: 0.8rem;
}

.batch-actions {
  display: flex;
  flex-direction: column;
  border-top: 0.07rem solid var(--border-color);
}

.approval-action {
  justify-content: center;
  height: auto;
  padding: 0.58rem 0.75rem;
  font-size: 0.85rem;
  font-weight: 600;
  border: none;
  border-radius: 0;
}

.approval-action--secondary {
  border-top: 0.07rem solid var(--border-color);
  font-weight: 500;
  color: var(--muted-text);
}

.approval-action:disabled {
  opacity: 0.6;
  cursor: wait;
}

.retry {
  font: inherit;
  font-size: 0.85rem;
  font-weight: 400;
  border: none;
  border-top: 0.07rem solid var(--border-color);
  border-radius: 0;
}

.retry:disabled {
  opacity: 0.6;
  cursor: wait;
}

.approval-note {
  contain: inline-size;
  white-space: normal;
  overflow-wrap: anywhere;
  margin: 0;
  padding: 0.5rem 0.71rem;
  border-top: 0.07rem solid var(--border-color);
  font-size: 0.78rem;
  font-weight: 400;
  line-height: 1.35;
  color: var(--muted-text);
}

.history-error {
  padding: 0.5rem 0.71rem;
  font-weight: 400;
  color: var(--muted-text);
  font-size: 0.8rem;
  line-height: 1.3;
}

@media (max-width: 768px) {
  .retry {
    align-self: flex-start;
  }
}

@media print {
  .timesheet-status {
    display: none !important;
  }
}
</style>
