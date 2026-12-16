<template>
  <div class="container">
    <div class="report-controls">
      <ControlsCalendar
        :store="reportStore"
        :is-show-selecting-user="false"
        page="report"
      />
      <div
        class="period-switcher"
        role="tablist"
        aria-label="Период отображения табеля"
      >
        <button
          type="button"
          role="tab"
          class="period-tab"
          :class="{ active: !reportStore.selectedWeekStart }"
          :aria-selected="!reportStore.selectedWeekStart"
          @click="selectPeriod(null)"
        >
          Весь месяц
        </button>
        <button
          v-for="week in reportStore.monthWeeks"
          :key="week.weekStart"
          type="button"
          role="tab"
          class="period-tab"
          :class="{ active: reportStore.selectedWeekStart === week.weekStart }"
          :aria-selected="reportStore.selectedWeekStart === week.weekStart"
          @click="selectPeriod(week.weekStart)"
        >
          <span
            v-if="!reportStore.isLoadingAll && weekTabStatus(week.weekStart)"
            class="period-tab__dot"
            :class="`period-tab__dot--${weekTabStatus(week.weekStart)}`"
            aria-hidden="true"
          ></span>
          <span class="period-tab__index">Н{{ week.index }}</span>
          <span class="period-tab__range">
            {{ formatWeekRangeShort(week.weekStart, week.weekEnd) }}
          </span>
        </button>
      </div>
    </div>

    <div v-if="reportStore.loadError" class="report-error" role="alert">
      <span>{{ reportStore.loadError }}</span>
      <ButtonUI type="muted" @click="reportStore.fetchAllStatistics">
        Обновить
      </ButtonUI>
    </div>
    <div
      v-else-if="!reportStore.isLoadingAll"
      class="approval-summary"
      :class="{ 'approval-summary--week': isWeekMode }"
      aria-label="Сводка подтверждения табелей"
    >
      <div class="summary-item">
        <span>Сотрудников</span>
        <strong>{{ departmentRows.length }}</strong>
      </div>
      <div
        v-for="(meta, status) in activeSummaryStatuses"
        :key="status"
        class="summary-item"
      >
        <span>{{ meta.label }}</span>
        <strong>{{ statusCounts[status] ?? 0 }}</strong>
      </div>
      <div class="approval-progress">
        <span v-if="isWeekMode">
          За {{ selectedWeekLabel }}: подтверждено {{ statusCounts.approved }}
          из {{ requiredRows.length }} требующих подтверждения
        </span>
        <span v-else>
          Подтверждено полностью {{ statusCounts.approved }} из
          {{ requiredRows.length }}
          <template v-if="totalWeeksAggregate.total > 0">
            ({{ totalWeeksAggregate.approved }} из
            {{ totalWeeksAggregate.total }} нед.)
          </template>
        </span>
        <progress
          :value="progressValue"
          :max="progressMax"
          aria-label="Доля подтверждённых табелей"
        />
      </div>
    </div>

    <ReportTable
      v-model="selectedDepartment"
      v-model:status="selectedStatus"
      :rows="filteredRows"
      :is-loading="reportStore.isLoadingAll"
      :departments="reportStore.departments"
      :selected-week-start="reportStore.selectedWeekStart"
      :selected-week-label="selectedWeekLabel"
    />
  </div>
</template>

<script setup>
import ButtonUI from '@/components/ButtonUI.vue'
import ControlsCalendar from '@/components/ControlsCalendar.vue'
import ReportTable from '@/components/Report/ReportTable.vue'
import {
  TIMESHEET_STATUSES,
  WEEK_TIMESHEET_STATUSES,
} from '@/constants/timesheet.constants'
import { useHeaderTitleStore } from '@/stores/headerTitle'
import { useReportStore } from '@/stores/report'
import {
  formatWeekRangeShort,
  splitMonthIntoWeeks,
} from '@/utils/timesheetWeeks.utils'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

useHeaderTitleStore().setTitle('Табель', 'Сводная статистика по сотрудникам')
const reportStore = useReportStore()
const selectedDepartment = ref('all')
const selectedStatus = ref('all')

const isWeekMode = computed(() => !!reportStore.selectedWeekStart)
const selectedWeekLabel = computed(() => {
  const meta = reportStore.selectedWeekMeta
  return meta ? formatWeekRangeShort(meta.weekStart, meta.weekEnd) : ''
})

const activeSummaryStatuses = computed(() =>
  isWeekMode.value ? WEEK_TIMESHEET_STATUSES : TIMESHEET_STATUSES
)

const departmentRows = computed(() =>
  selectedDepartment.value === 'all'
    ? reportStore.allUsersStatistics
    : reportStore.allUsersStatistics.filter(
        (row) => row.department === selectedDepartment.value
      )
)
const requiredRows = computed(() =>
  departmentRows.value.filter((row) => row.requiresApproval !== false)
)
const filteredRows = computed(() =>
  selectedStatus.value === 'all'
    ? departmentRows.value
    : requiredRows.value.filter(
        (row) => row.effectiveStatus === selectedStatus.value
      )
)
const statusCounts = computed(() => {
  const counts = isWeekMode.value
    ? { pending: 0, approved: 0 }
    : { pending: 0, partial: 0, approved: 0 }
  requiredRows.value.forEach((row) => {
    if (row.effectiveStatus in counts) counts[row.effectiveStatus]++
  })
  return counts
})

const totalWeeksAggregate = computed(() => {
  let approved = 0
  let total = 0
  for (const row of requiredRows.value) {
    approved += row.approvedWeeksCount || 0
    total += row.totalWeeksCount || 0
  }
  return { approved, total }
})

const progressValue = computed(() =>
  isWeekMode.value
    ? statusCounts.value.approved
    : totalWeeksAggregate.value.total > 0
      ? totalWeeksAggregate.value.approved
      : statusCounts.value.approved
)
const progressMax = computed(() =>
  isWeekMode.value
    ? requiredRows.value.length || 1
    : totalWeeksAggregate.value.total || requiredRows.value.length || 1
)

// Индикаторная точка на табе недели: зелёная (все подтверждены), оранжевая (открыта и есть ожидающие), серая (ещё не открыта)
const weekTabStatus = (weekStart) => {
  const rows = requiredRows.value
  if (!rows.length) return ''
  let allApproved = true
  let anyApprovablePending = false
  for (const row of rows) {
    const w = row.weeks?.find((item) => item.weekStart === weekStart)
    if (!w) continue
    if (w.status !== 'approved') {
      allApproved = false
      if (w.approvable) anyApprovablePending = true
    }
  }
  if (allApproved) return 'approved'
  if (anyApprovablePending) return 'ready'
  return 'future'
}

const route = useRoute()
const router = useRouter()

const selectPeriod = async (weekStart) => {
  if (weekStart && selectedStatus.value === 'partial') {
    selectedStatus.value = 'all'
  }
  const year = String(reportStore.currentDate.getFullYear())
  const month = String(reportStore.currentDate.getMonth() + 1)
  const nextQuery = { ...route.query, year, month }
  if (weekStart) nextQuery.weekStart = weekStart
  else delete nextQuery.weekStart
  if (
    route.query.year !== year ||
    route.query.month !== month ||
    (route.query.weekStart || null) !== (weekStart || null)
  ) {
    await router.replace({ query: nextQuery })
  }
  await reportStore.setSelectedWeekStart(weekStart)
}

watch(
  () => reportStore.isLoadingAll,
  (loading) => {
    if (
      !loading &&
      selectedDepartment.value !== 'all' &&
      !reportStore.departments.includes(selectedDepartment.value)
    ) {
      selectedDepartment.value = 'all'
    }
  }
)

let periodInitialized = false
watch(
  () => [route.query.year, route.query.month, route.query.weekStart],
  ([year, month, weekStart]) => {
    const validYM =
      typeof year === 'string' &&
      /^\d{1,4}$/.test(year) &&
      Number(year) >= 1 &&
      typeof month === 'string' &&
      /^\d{1,2}$/.test(month) &&
      Number(month) >= 1 &&
      Number(month) <= 12

    let ymChanged = false
    if (validYM) {
      const targetYear = Number(year)
      const targetMonth = Number(month)
      ymChanged =
        reportStore.currentDate.getFullYear() !== targetYear ||
        reportStore.currentDate.getMonth() + 1 !== targetMonth
      if (ymChanged) {
        const date = new Date()
        date.setFullYear(targetYear, targetMonth - 1, 1)
        date.setHours(0, 0, 0, 0)
        reportStore.currentDate = date
      }
    }

    const activeYear = reportStore.currentDate.getFullYear()
    const activeMonth = reportStore.currentDate.getMonth() + 1
    const validWeeks = splitMonthIntoWeeks(activeYear, activeMonth)
    const normalizedWeek =
      typeof weekStart === 'string' &&
      validWeeks.some((w) => w.weekStart === weekStart)
        ? weekStart
        : null
    const weekChanged = reportStore.selectedWeekStart !== normalizedWeek
    if (weekChanged) {
      reportStore.selectedWeekStart = normalizedWeek
      if (normalizedWeek && selectedStatus.value === 'partial') {
        selectedStatus.value = 'all'
      }
    }

    if (!periodInitialized || ymChanged || weekChanged) {
      void reportStore.fetchAllStatistics()
    }
    periodInitialized = true
  },
  { immediate: true }
)

watch(
  () => reportStore.currentDate,
  (date) => {
    const year = String(date.getFullYear())
    const month = String(date.getMonth() + 1)
    const validWeeks = splitMonthIntoWeeks(date.getFullYear(), date.getMonth() + 1)
    const keepWeek =
      reportStore.selectedWeekStart &&
      validWeeks.some((w) => w.weekStart === reportStore.selectedWeekStart)
        ? reportStore.selectedWeekStart
        : null
    if (reportStore.selectedWeekStart !== keepWeek) {
      reportStore.selectedWeekStart = keepWeek
    }
    const nextQuery = { ...route.query, year, month }
    if (keepWeek) nextQuery.weekStart = keepWeek
    else delete nextQuery.weekStart
    if (
      route.query.year !== year ||
      route.query.month !== month ||
      (route.query.weekStart || null) !== keepWeek
    ) {
      void router.replace({ query: nextQuery })
    }
  }
)
</script>

<style scoped>
.container {
  display: flex;
  flex-direction: column;
  gap: calc(var(--padding-secondary) / 2);
  height: 100%;
  width: 100%;
  max-width: 100%;
  min-width: 0;
}
.report-controls {
  display: flex;
  flex-direction: column;
  gap: calc(var(--padding-secondary) / 2);
  min-width: 0;
}
.report-controls :deep(.controls) {
  min-width: 0;
  flex-wrap: wrap;
}
.report-controls :deep(.controls-calendar) {
  min-width: 0;
  flex-wrap: wrap;
}

.period-switcher {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.4rem;
  padding: 0.35rem;
  background: var(--foreground);
  border: 1px solid var(--border-color);
  border-radius: var(--border-radius);
}

.period-tab {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.45rem 0.8rem;
  border-radius: calc(var(--border-radius) * 0.75);
  border: 1px solid transparent;
  background: transparent;
  color: var(--muted-text);
  font-size: 0.85rem;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.18s ease;
}

.period-tab:hover:not(.active) {
  background: var(--background);
  color: var(--text);
}

.period-tab.active {
  background: var(--muted-accent);
  border-color: var(--accent);
  color: var(--accent);
  font-weight: 600;
}

.period-tab__index {
  font-weight: 700;
  font-size: 0.78rem;
  opacity: 0.85;
}

.period-tab__dot {
  width: 0.48rem;
  height: 0.48rem;
  border-radius: 50%;
  flex-shrink: 0;
}

.period-tab__dot--approved {
  background: var(--success);
}

.period-tab__dot--ready {
  background: var(--warn);
}

.period-tab__dot--future {
  background: var(--muted-text);
  opacity: 0.45;
}

.approval-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--gap-primary);
  padding: var(--padding-primary);
  background: var(--foreground);
  border: 1px solid var(--border-color);
  border-radius: var(--border-radius);
}
.approval-summary--week {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.summary-item {
  min-width: 0;
  overflow-wrap: anywhere;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.summary-item span,
.approval-progress {
  color: var(--muted-text);
  font-size: 0.9rem;
}
.summary-item strong {
  font-size: 1.5rem;
  color: var(--text);
}
.approval-progress {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  gap: var(--gap-primary);
}
progress {
  flex: 1;
  min-width: 0;
  height: 1rem;
  appearance: none;
  border: 0;
  border-radius: 999px;
  overflow: hidden;
  background: var(--background);
}
progress::-webkit-progress-bar {
  background: var(--background);
}
progress::-webkit-progress-value {
  background: var(--success);
}
progress::-moz-progress-bar {
  background: var(--success);
}
.report-error {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  padding: var(--padding-primary);
  color: var(--destructive);
}
@media (max-width: 768px) {
  .report-controls :deep(.controls) {
    grid-template-columns: minmax(0, 1fr);
  }
  .approval-progress {
    flex-wrap: wrap;
  }
  .approval-progress progress {
    flex-basis: 100%;
  }
  .approval-summary,
  .approval-summary--week {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media print {
  .report-controls,
  .report-error {
    display: none !important;
  }
}
</style>
