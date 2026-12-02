<template>
  <div class="reminder-card">
    <div class="reminder-card__title">{{ props.approval ? 'Напоминания о подтверждении табелей' : 'Напоминания о заполнении табеля' }}</div>
    <div v-if="props.approval" class="reminder-card__hint">
      С 1 по 3 число руководители получают напоминания, если табели сотрудников их отделов
      за прошлый месяц ещё требуют подтверждения. Непрочитанные уведомления не дублируются.
      Кнопка запускает проверку сейчас, независимо от дня месяца.
    </div>
    <div v-else class="reminder-card__hint">
      Автоматически проверяется раз в сутки в первые дни месяца: если за
      прошлый месяц остались незаполненные дни, сотруднику уходит одно
      напоминание на месяц. Кнопка ниже запускает ту же проверку прямо
      сейчас, не дожидаясь расписания.
    </div>
    <ButtonUI :disabled="isRunning" @click="onRun">
      <template v-if="isRunning"><LoaderTitle text="Проверка" /></template>
      <template v-else>Проверить сейчас</template>
    </ButtonUI>

    <AppTable v-if="hasRun" :headers="headers" :rows="rows" row-key="key">
      <template #cell-notified="{ value, row }">
        <Badge :type="row.error ? 'warn' : value ? 'success' : 'muted'" :title="row.error || undefined">
          {{ row.error ? 'Ошибка проверки' : value ? 'Отправлено' : !props.approval ? 'Уже отправлено' : row.gaps ? 'Повтор не требуется' : 'Не требуется' }}
        </Badge>
      </template>
    </AppTable>
  </div>
</template>

<script setup>
import AppTable from '@/components/AppTable.vue'
import Badge from '@/components/Badge.vue'
import ButtonUI from '@/components/ButtonUI.vue'
import LoaderTitle from '@/components/Loader/LoaderTitle.vue'
import { runTimesheetReminderCheck, runTimesheetApprovalReminderCheck } from '@/services/timesheetReminder.api'
import { useNotificationStore } from '@/stores/notification'
import { useUserStore } from '@/stores/user'
import { computed, ref } from 'vue'

const props = defineProps({ approval: { type: Boolean, default: false } })

const notificationStore = useNotificationStore()
const userStore = useUserStore()

const isRunning = ref(false)
const hasRun = ref(false)
const results = ref([])

const MONTH_NAMES = [
  'январь',
  'февраль',
  'март',
  'апрель',
  'май',
  'июнь',
  'июль',
  'август',
  'сентябрь',
  'октябрь',
  'ноябрь',
  'декабрь',
]

const headers = computed(() => [
  { valueKey: 'name', title: props.approval ? 'Руководитель' : 'Сотрудник' },
  { valueKey: 'period', title: 'Период' },
  { valueKey: 'gaps', title: props.approval ? 'Требуют подтверждения' : 'Пропусков', align: 'right' },
  { valueKey: 'notified', title: 'Статус' },
])

function userName(userId) {
  const user = userStore.usersAll.find((u) => u.id === userId)
  if (!user) return userId
  return [user.surname, user.name, user.patronymic].filter(Boolean).join(' ')
}

const rows = computed(() =>
  results.value.map((r) => ({
    key: `${r.userId}:${r.year}-${r.month}`,
    name: userName(r.userId),
    period: `${MONTH_NAMES[r.month - 1]} ${r.year}`,
    gaps: props.approval ? r.pending : r.gaps,
    error: r.error,
    notified: r.notified,
  }))
)

async function onRun() {
  if (isRunning.value) return
  isRunning.value = true
  if (props.approval) hasRun.value = false
  try {
    const result = await (props.approval ? runTimesheetApprovalReminderCheck() : runTimesheetReminderCheck())
    results.value = result?.results ?? []
    hasRun.value = true

    const sent = result?.sent ?? 0
    if (props.approval) {
      const failed = result?.failed ?? 0
      const pendingManagers = results.value.filter((row) => row.pending > 0 && !row.error).length
      notificationStore.addNotification(failed
        ? `Отправлено уведомлений — ${sent}, ошибок проверки — ${failed}`
        : pendingManagers ? `Руководителей с неподтверждёнными табелями — ${pendingManagers}, отправлено уведомлений — ${sent}`
          : 'Проверка выполнена: табелей, требующих подтверждения, не найдено', failed ? 'warning' : 'success')
      return
    }
    notificationStore.addNotification(
      results.value.length > 0
        ? `Проверка выполнена: незаполненных табелей — ${results.value.length}, отправлено уведомлений — ${sent}`
        : 'Проверка выполнена: незаполненных табелей не найдено',
      'success'
    )
  } catch (error) {
    notificationStore.addNotification(props.approval ? error.message || 'Не удалось проверить табели' : 'Не удалось запустить проверку', 'error')
  } finally {
    isRunning.value = false
  }
}
</script>

<style scoped>
.reminder-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.71rem;
  padding: var(--padding-secondary);
  background: var(--foreground);
  border-radius: var(--border-radius);
  border: 0.07rem solid var(--border-color);
}

.reminder-card > :deep(.table-wrapper) {
  width: 100%;
}

.reminder-card__title {
  font-size: 1rem;
  font-weight: 600;
  color: var(--text);
}

.reminder-card__hint {
  font-size: 0.86rem;
  color: var(--muted-text);
}
</style>
