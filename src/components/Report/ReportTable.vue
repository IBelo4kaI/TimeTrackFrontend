<template>
  <div class="print-title">
    Отчёт по сотрудникам{{ selectedWeekLabel ? ` (${selectedWeekLabel})` : '' }}
  </div>
  <div class="table-wrapper">
    <div class="table-toolbar">
      <span class="table-title">
        Статистика по сотрудникам
        <span v-if="selectedWeekLabel" class="table-period-badge">
          {{ selectedWeekLabel }}
        </span>
      </span>
      <ButtonUI
        icon="fa-regular fa-print"
        type="muted"
        @click="print"
      ></ButtonUI>
      <SelectUI
        v-if="departments.length"
        :model-value="modelValue"
        :options="departmentOptions"
        placeholder="Все отделы"
        @update:model-value="$emit('update:modelValue', $event)"
      />
      <SelectUI
        :model-value="status"
        :options="statusOptions"
        placeholder="Все статусы"
        @update:model-value="$emit('update:status', $event)"
      />
    </div>

    <div class="table-scroll">
      <table class="table">
        <thead>
          <tr>
            <th class="th align-left">Сотрудник</th>
            <th class="th align-center">Часы</th>
            <th class="th align-center">Дни</th>
            <template v-if="showLocations">
              <th class="th align-center">Офис</th>
              <th class="th align-center">Удалённо</th>
            </template>
            <th class="th align-center">Больничные</th>
            <th class="th align-center">Отгулы</th>
            <th class="th align-center">Отпуск</th>
            <th class="th align-center">Декрет</th>
            <th class="th align-left">Согласование</th>
            <th class="th align-left">
              {{ isWeekMode ? 'Подтверждение' : 'Последнее подтверждение' }}
            </th>
            <th class="th align-center"></th>
          </tr>
        </thead>

        <tbody>
          <tr v-if="isLoading">
            <td :colspan="colCount" class="state-cell">
              <LoaderTitle />
            </td>
          </tr>

          <template v-else>
            <template v-for="section in sections" :key="section.key">
              <tr v-if="section.department !== null" class="tr-department">
                <td :colspan="colCount" class="td-department">
                  {{ section.department }}
                </td>
              </tr>
              <tr v-for="row in section.rows" :key="row.id" class="tr">
                <td class="td align-left td-name">
                  <RouterLink
                    v-if="reportStore.canReadAll"
                    class="name-link"
                    :to="{ name: 'worker', params: { id: row.id } }"
                  >
                    {{ row.name }}
                  </RouterLink>
                  <span v-else>{{ row.name }}</span>
                </td>
                <template v-if="row.unavailable">
                  <td
                    v-for="n in statColCount"
                    :key="n"
                    class="td align-center td-muted"
                    title="Не указан пол — норму рассчитать нельзя"
                  >
                    —
                  </td>
                </template>
                <template v-else>
                  <td class="td align-center" :class="hoursVariant(row)">
                    {{ row.totalHours }} / {{ row.standardHours }}ч
                  </td>
                  <td class="td align-center" :class="daysVariant(row)">
                    {{ row.totalWorkDays }} / {{ row.standardWorkDays }}д
                  </td>
                  <template v-if="showLocations">
                    <td class="td align-center">{{ row.officeDays }}</td>
                    <td class="td align-center">{{ row.remoteDays }}</td>
                  </template>
                  <td
                    class="td align-center"
                    :class="row.medicalDays > 0 ? 'destructive' : ''"
                  >
                    {{ row.medicalDays }}
                  </td>
                  <td
                    class="td align-center"
                    :class="row.timeoffDays > 0 ? 'accent' : ''"
                  >
                    {{ row.timeoffDays }}
                  </td>
                  <td
                    class="td align-center"
                    :class="row.vacationDays > 0 ? 'warn' : ''"
                  >
                    {{ row.vacationDays }}
                  </td>
                  <td class="td align-center">{{ row.decreeDays }}</td>
                </template>

                <!-- Колонка «Согласование» -->
                <td class="td td-approval">
                  <template v-if="row.requiresApproval === false">
                    <Badge type="muted">Подтверждение не требуется</Badge>
                  </template>

                  <!-- Режим конкретной недели -->
                  <template v-else-if="isWeekMode && row.selectedWeek">
                    <div class="week-status-cell">
                      <Badge
                        :type="
                          WEEK_TIMESHEET_STATUSES[row.selectedWeek.status]
                            ?.type || 'muted'
                        "
                      >
                        {{
                          WEEK_TIMESHEET_STATUSES[row.selectedWeek.status]
                            ?.label || 'Неизвестный статус'
                        }}
                      </Badge>
                      <small
                        v-if="
                          row.selectedWeek.status !== 'approved' &&
                          !row.selectedWeek.approvable &&
                          row.selectedWeek.approvableAtText
                        "
                        class="week-opens-hint"
                      >
                        с {{ row.selectedWeek.approvableAtText }}
                      </small>
                    </div>
                  </template>

                  <!-- Режим всего месяца: сегменты Н1..Н5 + агрегированный статус -->
                  <template v-else>
                    <div class="month-weeks-cell">
                      <div
                        v-if="row.weeks.length"
                        class="week-segments"
                        role="group"
                        :aria-label="`Недели месяца: ${row.name}`"
                      >
                        <button
                          v-for="week in row.weeks"
                          :key="week.weekStart"
                          type="button"
                          class="week-segment"
                          :class="[
                            weekSegmentClass(week),
                            {
                              'week-segment--clickable':
                                canToggleWeekSegment(row, week),
                            },
                          ]"
                          :disabled="
                            !canToggleWeekSegment(row, week) ||
                            reportStore.isDeciding(row.id, week.weekStart) ||
                            isLoading
                          "
                          v-tooltip="weekSegmentTooltip(row, week)"
                          @click="onToggleWeekSegment(row, week)"
                        >
                          <i
                            v-if="reportStore.isDeciding(row.id, week.weekStart)"
                            class="fa-regular fa-spinner fa-spin"
                          ></i>
                          <span v-else>Н{{ week.index }}</span>
                        </button>
                      </div>
                      <span
                        class="month-weeks-summary"
                        :class="`month-weeks-summary--${row.status}`"
                      >
                        {{ monthStatusCaption(row) }}
                      </span>
                    </div>
                  </template>
                </td>

                <!-- Колонка «Последнее подтверждение» -->
                <td class="td td-confirmation">
                  <template v-if="row.approvedBy">
                    <span>{{ row.approvedByName }}</span>
                    <small>{{ formatApprovedAt(row.approvedAt) }}</small>
                  </template>
                  <span v-else class="td-muted">—</span>
                </td>

                <!-- Действия -->
                <td class="td align-center">
                  <div class="row-actions">
                    <RouterLink :to="calendarLinkFor(row)">
                      <ButtonUI v-tooltip="'Перейти к календарю'">
                        <i class="fa-regular fa-calendar"></i>
                      </ButtonUI>
                    </RouterLink>

                    <!-- Действие в режиме конкретной недели -->
                    <template
                      v-if="
                        isWeekMode &&
                        row.canApprove &&
                        row.requiresApproval !== false &&
                        row.selectedWeek
                      "
                    >
                      <ButtonUI
                        class="approval-action"
                        :type="
                          row.selectedWeek.status === 'approved'
                            ? 'muted'
                            : row.selectedWeek.approvable
                              ? 'success'
                              : 'muted'
                        "
                        :disabled="
                          reportStore.isDeciding(
                            row.id,
                            row.selectedWeek.weekStart
                          ) ||
                          isLoading ||
                          !Number.isSafeInteger(row.selectedWeek.revision) ||
                          (row.selectedWeek.status !== 'approved' &&
                            !row.selectedWeek.approvable &&
                            !row.canApproveEarly)
                        "
                        :title="
                          row.selectedWeek.status !== 'approved' &&
                          !row.selectedWeek.approvable
                            ? row.selectedWeek.approvableAtText
                              ? `Откроется ${row.selectedWeek.approvableAtText}`
                              : 'Неделя ещё не завершена'
                            : undefined
                        "
                        :aria-label="`${row.selectedWeek.status === 'approved' ? 'Снять подтверждение недели' : 'Подтвердить неделю'}: ${row.name}`"
                        @click="
                          reportStore.setWeekApproval(
                            row.id,
                            row.selectedWeek.weekStart,
                            row.selectedWeek.status !== 'approved'
                          )
                        "
                      >
                        {{
                          reportStore.isDeciding(
                            row.id,
                            row.selectedWeek.weekStart
                          )
                            ? 'Сохранение…'
                            : row.selectedWeek.status === 'approved'
                              ? 'Снять'
                              : row.selectedWeek.approvable
                                ? 'Подтвердить'
                                : 'Досрочно'
                        }}
                      </ButtonUI>
                    </template>

                    <!-- Действия в режиме всего месяца -->
                    <template
                      v-else-if="
                        !isWeekMode &&
                        row.canApprove &&
                        row.requiresApproval !== false &&
                        row.weeks.length
                      "
                    >
                      <ButtonUI
                        v-if="row.status === 'approved'"
                        class="approval-action"
                        type="muted"
                        :disabled="reportStore.isDeciding(row.id) || isLoading"
                        :aria-label="`Снять подтверждение со всех недель: ${row.name}`"
                        @click="reportStore.setApproval(row.id, false)"
                      >
                        {{
                          reportStore.isDeciding(row.id)
                            ? 'Сохранение…'
                            : 'Снять все'
                        }}
                      </ButtonUI>
                      <template v-else>
                        <ButtonUI
                          class="approval-action"
                          :type="
                            row.approvablePendingCount > 0 ? 'success' : 'muted'
                          "
                          :disabled="
                            reportStore.isDeciding(row.id) ||
                            isLoading ||
                            (row.approvablePendingCount === 0 &&
                              !row.canApproveEarly)
                          "
                          :title="batchApproveTitle(row)"
                          :aria-label="`Подтвердить недели: ${row.name}`"
                          @click="reportStore.setApproval(row.id, true)"
                        >
                          {{ batchApproveLabel(row) }}
                        </ButtonUI>
                        <ButtonUI
                          v-if="row.approvedWeeksCount > 0"
                          class="unapprove-all-icon"
                          type="muted"
                          :disabled="reportStore.isDeciding(row.id) || isLoading"
                          v-tooltip="'Снять подтверждение со всех недель'"
                          :aria-label="`Снять подтверждение со всех недель: ${row.name}`"
                          @click="reportStore.setApproval(row.id, false)"
                        >
                          <i class="fa-regular fa-xmark"></i>
                        </ButtonUI>
                      </template>
                    </template>
                  </div>
                </td>
              </tr>
            </template>
          </template>

          <tr v-if="!isLoading && !rows.length">
            <td :colspan="colCount" class="state-cell empty">Нет данных</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup>
import Badge from '@/components/Badge.vue'
import {
  TIMESHEET_STATUSES,
  WEEK_TIMESHEET_STATUSES,
} from '@/constants/timesheet.constants'
import ButtonUI from '@/components/ButtonUI.vue'
import LoaderTitle from '@/components/Loader/LoaderTitle.vue'
import SelectUI from '@/components/SelectUI.vue'
import { useReportStore } from '@/stores/report'
import { formatApprovedDateTime } from '@/utils/timesheetWeeks.utils'
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

const props = defineProps({
  rows: { type: Array, default: () => [] },
  isLoading: { type: Boolean, default: false },
  departments: { type: Array, default: () => [] },
  modelValue: { type: String, default: 'all' },
  status: { type: String, default: 'all' },
  selectedWeekStart: { type: String, default: null },
  selectedWeekLabel: { type: String, default: '' },
})

const reportStore = useReportStore()
const isWeekMode = computed(() => !!props.selectedWeekStart)

function calendarLinkFor(row) {
  return {
    name: 'calendar',
    query: {
      id: row.id,
      month: reportStore.currentDate.getMonth() + 1,
      year: reportStore.currentDate.getFullYear(),
    },
  }
}

defineEmits(['update:modelValue', 'update:status'])

const statusOptions = computed(() => {
  const source = isWeekMode.value ? WEEK_TIMESHEET_STATUSES : TIMESHEET_STATUSES
  return [
    { label: 'Все статусы', value: 'all' },
    ...Object.entries(source).map(([value, meta]) => ({
      label: meta.label,
      value,
    })),
  ]
})

const formatApprovedAt = (value) => formatApprovedDateTime(value)

const weekSegmentClass = (week) => {
  if (week.status === 'approved') return 'week-segment--approved'
  if (week.approvable) return 'week-segment--ready'
  return 'week-segment--future'
}

const canToggleWeekSegment = (row, week) => {
  if (!row.canApprove || row.requiresApproval === false) return false
  if (week.status === 'approved') return true
  return week.approvable === true || row.canApproveEarly === true
}

const weekSegmentTooltip = (row, week) => {
  const base = `Н${week.index} (${week.rangeShort})`
  if (week.status === 'approved') {
    const details = [
      week.approvedByName,
      week.approvedAt ? formatApprovedDateTime(week.approvedAt) : '',
    ]
      .filter(Boolean)
      .join(', ')
    const hint = row.canApprove ? ' · Клик: снять подтверждение' : ''
    return `${base} · Подтверждена${details ? ` (${details})` : ''}${hint}`
  }
  if (week.approvable) {
    const hint = row.canApprove ? ' · Клик: подтвердить' : ''
    return `${base} · Доступна к подтверждению${hint}`
  }
  const opens = week.approvableAtText
    ? `Откроется ${week.approvableAtText}`
    : 'Неделя ещё не завершена'
  const early =
    row.canApprove && row.canApproveEarly
      ? ' · Клик: подтвердить досрочно'
      : ''
  return `${base} · ${opens}${early}`
}

const onToggleWeekSegment = (row, week) => {
  if (!canToggleWeekSegment(row, week)) return
  void reportStore.setWeekApproval(
    row.id,
    week.weekStart,
    week.status !== 'approved'
  )
}

const monthStatusCaption = (row) => {
  if (row.status === 'approved') return 'Подтверждён'
  if (row.status === 'partial') {
    return `${row.approvedWeeksCount} из ${row.totalWeeksCount} нед.`
  }
  return 'Ожидает подтверждения'
}

const batchApproveLabel = (row) => {
  if (reportStore.isDeciding(row.id)) return 'Сохранение…'
  if (row.approvablePendingCount > 0) {
    const remaining = row.totalWeeksCount - row.approvedWeeksCount
    if (row.approvablePendingCount === remaining && row.approvedWeeksCount === 0) {
      return 'Подтвердить все'
    }
    return `Подтвердить (${row.approvablePendingCount})`
  }
  if (row.incompletePendingCount > 0 && row.canApproveEarly) {
    return 'Досрочно'
  }
  return 'Подтвердить'
}

const batchApproveTitle = (row) => {
  if (row.approvablePendingCount > 0) {
    return `Подтвердить все доступные недели (${row.approvablePendingCount})`
  }
  const next = row.weeks.find((w) => w.status !== 'approved' && !w.approvable)
  if (next?.approvableAtText) {
    return row.canApproveEarly
      ? `Незавершённые недели откроются ${next.approvableAtText} (доступно досрочное подтверждение)`
      : `Ближайшая неделя откроется ${next.approvableAtText}`
  }
  return undefined
}

// Офис/удалёнка показываются, только если кто-то работал удалённо
const showLocations = computed(() =>
  props.rows.some((row) => row.remoteDays > 0)
)
const statColCount = computed(() => (showLocations.value ? 8 : 6))
const colCount = computed(() => statColCount.value + 4)

const departmentOptions = computed(() => [
  { label: 'Все отделы', value: 'all' },
  ...props.departments.map((d) => ({ label: d, value: d })),
])

const sections = computed(() => {
  if (props.modelValue !== 'all' || !props.departments.length) {
    return [{ key: 'all', department: null, rows: props.rows }]
  }

  const map = new Map()
  for (const row of props.rows) {
    const dept = row.department || ''
    if (!map.has(dept)) map.set(dept, [])
    map.get(dept).push(row)
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b, 'ru'))
    .map(([department, rows]) => ({
      key: department || '__none',
      department: department || 'Без отдела',
      rows,
    }))
})

const variant = (total, standard) => {
  if (!standard) return ''
  return total >= standard ? 'success' : 'warn'
}

const hoursVariant = (row) => variant(row.totalHours, row.standardHours)
const daysVariant = (row) => variant(row.totalWorkDays, row.standardWorkDays)

function print() {
  window.print()
}
</script>

<style scoped>
.table-wrapper {
  width: 100%;
  min-width: 0;
  max-width: 100%;
  background: var(--foreground);
  border-radius: var(--border-radius);
  border: 1px solid var(--border-color);
}

.table-toolbar {
  padding: var(--padding-secondary) var(--padding-primary);
  border-bottom: 1px solid var(--border-color);
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--gap-primary);
  border-radius: var(--border-radius) var(--border-radius) 0 0;
}

.table-toolbar > * {
  min-width: 0;
  max-width: 100%;
}
.table-toolbar :deep(.select-value) {
  min-width: 0;
}

.table-title {
  display: inline-flex;
  align-items: center;
  gap: 0.6rem;
  font-size: 1rem;
  font-weight: 600;
  color: var(--text);
  flex: 1;
}

.table-period-badge {
  padding: 0.18rem 0.55rem;
  border-radius: 999px;
  background: var(--muted-accent);
  color: var(--accent);
  font-size: 0.78rem;
  font-weight: 600;
}

.table-scroll {
  width: 100%;
  min-width: 0;
  max-width: 100%;
  overflow-x: auto;
  border-radius: 0 0 var(--border-radius) var(--border-radius);
}

.table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.875rem;
  color: var(--text);
}

.th {
  padding: var(--padding-secondary) var(--padding-primary);
  background: var(--muted-foreground);
  border-bottom: 1px solid var(--border-color);
  font-weight: 600;
  font-size: 0.8rem;
  color: var(--muted-text);
  white-space: nowrap;
  letter-spacing: 0.02em;
}

.tr {
  border-bottom: 1px solid var(--border-color);
  transition: border-color 0.12s;
}

.tr:last-child {
  border-bottom-color: transparent;
}

.tr:hover {
  border-color: var(--accent);
}

.tr-department {
  border-top: 1px solid var(--border-color);
}

.td-department {
  padding: 0.4rem 0.75rem;
  font-size: 0.85rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--muted-text);
  background: var(--muted-foreground);
  border-bottom: 1px solid var(--border-color);
}

.td {
  padding: var(--padding-secondary) var(--padding-primary);
  vertical-align: middle;
}

.td-name {
  font-weight: 600;
}

.name-link {
  color: var(--text);
  font: inherit;
  font-weight: inherit;
  text-decoration: none;
  transition: color 0.15s ease;
}

.name-link:hover {
  color: var(--accent);
}

.align-left {
  text-align: left;
}
.align-center {
  text-align: center;
}

.state-cell {
  padding: 3rem var(--padding-primary);
  text-align: center;
  color: var(--muted-text);
  font-size: 0.875rem;
}

.td-muted {
  color: var(--muted-text);
}

.td-approval {
  white-space: nowrap;
}

.week-status-cell {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.25rem;
}

.week-opens-hint {
  font-size: 0.74rem;
  color: var(--muted-text);
}

.month-weeks-cell {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.3rem;
}

.week-segments {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}

.week-segment {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 2.1rem;
  height: 1.65rem;
  padding: 0 0.35rem;
  border-radius: 0.4rem;
  border: 1px solid var(--border-color);
  font-size: 0.72rem;
  font-weight: 700;
  background: var(--background);
  color: var(--muted-text);
  transition: all 0.18s ease;
}

.week-segment--clickable {
  cursor: pointer;
}

.week-segment:disabled:not(.week-segment--clickable) {
  cursor: default;
}

.week-segment--approved {
  background: var(--muted-success);
  border-color: var(--success);
  color: var(--success);
}

.week-segment--approved.week-segment--clickable:hover:not(:disabled) {
  filter: brightness(0.94);
}

.week-segment--ready {
  background: var(--muted-warn);
  border-color: var(--warn);
  color: var(--warn);
}

.week-segment--ready.week-segment--clickable:hover:not(:disabled) {
  background: var(--muted-success);
  border-color: var(--success);
  color: var(--success);
}

.week-segment--future {
  background: var(--muted-foreground);
  border-style: dashed;
  color: var(--muted-text);
  opacity: 0.75;
}

.week-segment--future.week-segment--clickable:hover:not(:disabled) {
  opacity: 1;
  background: var(--muted-accent);
  border-color: var(--accent);
  border-style: solid;
  color: var(--accent);
}

.month-weeks-summary {
  font-size: 0.75rem;
  font-weight: 500;
  color: var(--muted-text);
}

.month-weeks-summary--approved {
  color: var(--success);
  font-weight: 600;
}

.month-weeks-summary--partial {
  color: var(--warn);
  font-weight: 600;
}

.td-confirmation {
  min-width: 13rem;
  max-width: 20rem;
  overflow-wrap: anywhere;
}
.td-confirmation span,
.td-confirmation small {
  display: block;
}
.td-confirmation small {
  margin-top: 0.3rem;
  color: var(--muted-text);
  font-size: 0.8rem;
}
.row-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
}
.approval-action {
  white-space: nowrap;
  font-size: 0.85rem;
}
.approval-action:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}
.unapprove-all-icon {
  padding-inline: 0.65rem;
}
@media print {
  .approval-action,
  .unapprove-all-icon {
    display: none !important;
  }
  .table,
  .th,
  .td {
    font-size: 8pt;
  }
  .th,
  .td {
    padding: 0.3rem;
    white-space: normal;
  }
  .td-confirmation {
    min-width: 0;
    max-width: 10rem;
  }
  .td-confirmation small {
    font-size: 7pt;
  }
  .td-approval :deep(.badge) {
    font-size: 7pt;
    white-space: normal;
    text-wrap: wrap;
  }
}
</style>
<style>
.print-title {
  display: none;
}
@media print {
  .print-title {
    display: block;
    font-size: 1.5rem;
    font-weight: 700;
    padding: 1rem;
    color: #000;
    margin-bottom: 1rem;
  }

  .table-toolbar {
    display: none !important;
  }

  .table-wrapper,
  .table-wrapper * {
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
    overflow: hidden;
  }
}
</style>
