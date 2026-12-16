<template>
  <div v-if="!calendarStore.selectedUserId" class="user-no-select">
    Пользователь не выбран
  </div>
  <div
    v-else
    :key="`${calendarStore.currentYear}-${calendarStore.currentMonth}`"
    class="calendar"
    :style="{ '--calendar-weeks': weekCount }"
    @mousedown="selectingHelper.onMouseDown"
    @mouseup="selectingHelper.onMouseUp"
    @mouseleave="selectingHelper.onMouseLeave"
  >
    <HeaderCalendar />
    <DayCalendarIsntCurrentMonth
      v-if="!calendarStore.isLoading"
      v-for="(_, idx) in prevMonthDays"
      :key="`prev-${idx}`"
      @click="selectingStore.clearSelection"
    />
    <DayCalendar
      v-if="!calendarStore.isLoading"
      v-for="day in calendarDays"
      :key="day.date"
      :day="day"
      :is-selected="selectingStore.isItemSelected(day)"
      @mousedown="selectingHelper.onDayMouseDown(day, $event)"
      @mouseenter="selectingHelper.onDayMouseEnter(day)"
      @contextmenu.prevent="(e) => openCalendarMenu(e, day)"
    />
    <DayCalendarIsntCurrentMonth
      v-else
      v-for="n in 35"
      :key="`skel-${n}`"
      :animate="true"
    />
    <DayCalendarIsntCurrentMonth
      v-if="!calendarStore.isLoading"
      v-for="(_, idx) in nextMonthDays"
      :key="`next-${idx}`"
      @click="selectingStore.clearSelection"
    />
    <ContextMenu />
  </div>
</template>

<script setup>
import HeaderCalendar from '@/components/Calendar/HeaderCalendar.vue'
import ContextMenu from '@/components/ContextMenu/ContextMenu.vue'
import { SelectingHelper } from '@/helpers/selecting.helpers'
import { useAddReportModalStore } from '@/stores/addReportModal'
import { computed, onUnmounted } from 'vue'
import { applyDayAction } from '@/helpers/usertimeentry.helpers'
import { useCalendarStore } from '@/stores/calendar'
import { useContextMenuStore } from '@/stores/contexMenu'
import { useDayTypesStore } from '@/stores/dayTypes'
import { useNotificationStore } from '@/stores/notification'
import { useSelectingStore } from '@/stores/selecting'
import { parseDate } from '@/utils/date.utils'
import { storeToRefs } from 'pinia'
import DayCalendar from './DayCalendar.vue'
import DayCalendarIsntCurrentMonth from './DayCalendarIsntCurrentMonth.vue'

const contextMenuStore = useContextMenuStore()
const selectingStore = useSelectingStore()
const notificationStore = useNotificationStore()

const calendarStore = useCalendarStore()
const { calendarDays, prevMonthDays, nextMonthDays } =
  storeToRefs(calendarStore)

const weekCount = computed(() =>
  calendarStore.isLoading
    ? 5
    : Math.max(
        1,
        Math.ceil(
          (prevMonthDays.value.length +
            calendarDays.value.length +
            nextMonthDays.value.length) /
            7
        )
      )
)

const dayTypesStore = useDayTypesStore()

const selectingHelper = new SelectingHelper(selectingStore)

// Определяем пункты меню
const legacyMenuItems = [
  { action: 'edit', label: 'Редактировать выбранные дни', icon: 'work' },
  { action: 'medical', label: 'Больничный', icon: 'medical' },
  { action: 'decree', label: 'Декрет', icon: 'decree' },
  { action: 'time-off', label: 'Отгул', icon: 'time-off' },
  { action: 'standardWork', label: 'Рабочий день', icon: 'work' },
  { action: 'separator2', type: 'separator' },
  { action: 'clear', label: 'Очистить', icon: 'delete', danger: true },
]

const menuItems = computed(() =>
  calendarStore.isManagerCalendar
    ? [
        { action: 'edit', label: 'Изменить рабочее время', icon: 'work' },
        {
          action: 'clear',
          label: 'Удалить рабочую запись',
          icon: 'delete',
          danger: true,
        },
      ]
    : legacyMenuItems
)

// Обработчик действий меню
const handleContextAction = async (action) => {
  try {
    const days = Array.from(selectingStore.selectedItems)
    const lockAction = action === 'clear' ? 'delete' : 'edit'
    const locked = calendarStore.daysLockError(days, lockAction)
    if (locked) {
      notificationStore.addNotification(locked, 'warning')
      return
    }
    const managerAction =
      action === 'clear'
        ? calendarStore.managerOperation('delete')
        : days.some((day) =>
            calendarStore.managerOperation(day.userTimeId ? 'edit' : 'create')
          )
    if (action === 'edit' || managerAction) {
      useAddReportModalStore().open()
      return
    }
    await applyDayAction(
      action,
      Array.from(selectingStore.selectedItems),
      calendarStore,
      dayTypesStore
    )
    selectingStore.clearSelection()
  } catch (error) {
    console.error('Ошибка при выполнении действия:', error)
    throw error
  }
}

// Функция открытия меню
const openCalendarMenu = (event, day) => {
  const targetDays = selectingStore.isItemSelected(day)
    ? Array.from(selectingStore.selectedItems)
    : [day]
  const locked = calendarStore.daysLockError(targetDays, 'edit')
  if (locked) {
    contextMenuStore.contextClose()
    notificationStore.addNotification(locked, 'warning')
    return
  }

  // Проверка перед открытием
  const beforeOpen = (data) => {
    if (!selectingStore.isItemSelected(data.day)) {
      selectingStore.clearSelection()
      selectingStore.startSelection(data.day)
      selectingStore.endSelection()
    }

    return true
  }

  contextMenuStore.openMenu(event, {
    items: menuItems.value,
    data: { day },
    onAction: handleContextAction,
    beforeOpen,
  })
}

// Настраиваем store для работы с днями календаря
selectingStore.configure({
  // Функция для получения всех доступных дней
  itemsGetter: () => calendarDays.value,

  // Проверка, можно ли выбрать день (только дни текущего месяца)
  itemValidator: (day) => day,

  // Сравнение дней по дате
  itemComparator: (day1, day2) => {
    if (!day1?.date || !day2?.date) return false
    return parseDate(day1.date).getTime() === parseDate(day2.date).getTime()
  },

  // Выбор диапазона дней
  rangeSelector: (startDay, endDay) => {
    if (!startDay?.date || !endDay?.date) return []

    const startDate = parseDate(startDay.date)
    const endDate = parseDate(endDay.date)

    const start = new Date(Math.min(startDate.getTime(), endDate.getTime()))
    const end = new Date(Math.max(startDate.getTime(), endDate.getTime()))

    const selectedDays = []
    for (let i = start.getDate(); i <= end.getDate(); i++) {
      const day = calendarDays.value.find((d) => {
        return parseDate(d.date).getDate() === i
      })
      if (day) {
        selectedDays.push(day)
      }
    }

    return selectedDays
  },
})

const clearKeyboard = (e) => {
  if (e.key == 'Escape') {
    selectingStore.clearSelection()
    contextMenuStore.contextClose()
  }
}

document.addEventListener('keydown', clearKeyboard)

onUnmounted(() => {
  selectingStore.clearSelection()
  document.removeEventListener('keydown', clearKeyboard)
})
</script>

<style scoped>
.calendar {
  flex: 1;
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  grid-template-rows: 3rem;
  grid-auto-rows: 1fr;
  gap: calc(var(--padding-secondary) / 2);
  height: 100%;
  border-radius: var(--border-radius);
}

.user-no-select {
  width: 100%;
  text-align: center;
  font-size: 2.5rem;
  font-weight: 700;
}
@media screen and (min-width: 769px) {
  .calendar {
    min-width: 0;
    height: auto;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    grid-template-rows: 3rem repeat(
        var(--calendar-weeks),
        minmax(min-content, 1fr)
      );
  }
  .calendar :deep(.day) {
    min-height: 6.5rem;
    min-width: 0;
  }
  .calendar :deep(.calendar-header) {
    position: sticky;
    top: 0;
    z-index: 2;
  }
}
</style>
