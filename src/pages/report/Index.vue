<template>
  <div class="container">
    <div class="report-controls">
      <ControlsCalendar
        :store="reportStore"
        :is-show-selecting-user="false"
        page="report"
      />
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
      aria-label="Сводка подтверждения табелей"
    >
      <div class="summary-item">
        <span>Сотрудников</span>
        <strong>{{ departmentRows.length }}</strong>
      </div>
      <div
        v-for="(meta, status) in TIMESHEET_STATUSES"
        :key="status"
        class="summary-item"
      >
        <span>{{ meta.label }}</span>
        <strong>{{ statusCounts[status] }}</strong>
      </div>
      <div class="approval-progress">
        <span>
          Подтверждено {{ statusCounts.approved }} из
          {{ requiredRows.length }} требующих подтверждения
        </span>
        <progress
          :value="statusCounts.approved"
          :max="requiredRows.length || 1"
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
    />
  </div>
</template>

<script setup>
import ButtonUI from '@/components/ButtonUI.vue'
import ControlsCalendar from '@/components/ControlsCalendar.vue'
import ReportTable from '@/components/Report/ReportTable.vue'
import { TIMESHEET_STATUSES } from '@/constants/timesheet.constants'
import { useHeaderTitleStore } from '@/stores/headerTitle'
import { useReportStore } from '@/stores/report'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

useHeaderTitleStore().setTitle('Табель', 'Сводная статистика по сотрудникам')
const reportStore = useReportStore()
const selectedDepartment = ref('all')
const selectedStatus = ref('all')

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
    : requiredRows.value.filter((row) => row.status === selectedStatus.value)
)
const statusCounts = computed(() => {
  const counts = { pending: 0, approved: 0, needs_review: 0 }
  requiredRows.value.forEach((row) => {
    if (row.status in counts) counts[row.status]++
  })
  return counts
})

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
const route = useRoute()
const router = useRouter()
let periodInitialized = false
watch(() => [route.query.year, route.query.month], ([year, month]) => {
  const valid = typeof year === 'string' && /^\d{1,4}$/.test(year) && Number(year) >= 1
    && typeof month === 'string' && /^\d{1,2}$/.test(month) && Number(month) >= 1 && Number(month) <= 12
  const changed = valid && (reportStore.currentDate.getFullYear() !== Number(year)
    || reportStore.currentDate.getMonth() + 1 !== Number(month))
  if (changed) {
    const date = new Date()
    date.setFullYear(Number(year), Number(month) - 1, 1)
    date.setHours(0, 0, 0, 0)
    reportStore.currentDate = date
  }
  if (!periodInitialized || changed) void reportStore.fetchAllStatistics()
  periodInitialized = true
}, { immediate: true })
watch(() => reportStore.currentDate, (date) => {
  const year = String(date.getFullYear()), month = String(date.getMonth() + 1)
  if (route.query.year !== year || route.query.month !== month) {
    void router.replace({ query: { ...route.query, year, month } })
  }
})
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
.approval-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--gap-primary);
  padding: var(--padding-primary);
  background: var(--foreground);
  border: 1px solid var(--border-color);
  border-radius: var(--border-radius);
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
  .approval-summary {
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
