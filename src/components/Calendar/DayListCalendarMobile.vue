<template>
  <div
    class="calendar"
    :class="{ 'calendar-selecting': selectingStore.isSelecting }"
  >
    <div class="calendar-action-selected">
      <ButtonUI type="muted" @click="changeModeSelecting">
        {{ selectingStore.isSelecting ? 'Отменить' : 'Выбрать' }}
      </ButtonUI>
      <ButtonUI
        v-if="selectingStore.selectedCount && !selectionLockError"
        type="muted"
        @click="editSelected"
      >
        Редактировать ({{ selectingStore.selectedCount }})
      </ButtonUI>
      <template v-if="selectingStore.isSelecting && !selectionLockError">
        <span
          class="calendar-action-item"
          v-for="value in menuItems"
          :key="value.action"
          :title="value.label"
          @click="handleContextAction(value.action)"
        >
          <i :class="value.icon"></i>
        </span>
      </template>
      <span v-if="selectionLockError" class="selection-lock-hint">
        {{ selectionLockError }}
      </span>
    </div>

    <div class="calendar-grid">
      <HeaderCalendar :mini="true" />

      <DayCalendarIsntCurrentMonth
        v-if="!calendarStore.isLoading"
        v-for="(_, idx) in prevMonthDays"
        :key="`prev-${idx}`"
        @click="selectingStore.clearSelection"
      />
      <DayCalendarMobile
        v-if="!calendarStore.isLoading"
        v-for="day in calendarDays"
        :key="day.date"
        :day="day"
        :is-selected="selectingStore.isItemSelected(day)"
      />
      <DayCalendarIsntCurrentMonth
        v-else
        v-for="n in 35"
        :key="`skel-${n}`"
        @click="selectingStore.clearSelection"
      />
      <DayCalendarIsntCurrentMonth
        v-if="!calendarStore.isLoading"
        v-for="(_, idx) in nextMonthDays"
        :key="`next-${idx}`"
        @click="selectingStore.clearSelection"
      />
    </div>
  </div>
</template>

<script setup>
import HeaderCalendar from '@/components/Calendar/HeaderCalendar.vue'
import { SelectingHelper } from '@/helpers/selecting.helpers'
import { useAddReportModalStore } from '@/stores/addReportModal'
import { computed, onUnmounted } from 'vue'
import { applyDayAction } from '@/helpers/usertimeentry.helpers'
import { useCalendarStore } from '@/stores/calendar'
import { useDayTypesStore } from '@/stores/dayTypes'
import { useNotificationStore } from '@/stores/notification'
import { useSelectingStore } from '@/stores/selecting'
import { parseDate } from '@/utils/date.utils'
import { storeToRefs } from 'pinia'
import DayCalendarIsntCurrentMonth from './DayCalendarIsntCurrentMonth.vue'

import ButtonUI from '@/components/ButtonUI.vue'
import DayCalendarMobile from './DayCalendarMobile.vue'

const selectingStore = useSelectingStore()
const notificationStore = useNotificationStore()

const calendarStore = useCalendarStore()
const { calendarDays, prevMonthDays, nextMonthDays } =
  storeToRefs(calendarStore)

const dayTypesStore = useDayTypesStore()
const selectionLockError = computed(() =>
  selectingStore.selectedCount > 0
    ? calendarStore.daysLockError(Array.from(selectingStore.selectedItems), 'edit')
    : ''
)

const editSelected = () => {
  if (selectionLockError.value) {
    notificationStore.addNotification(selectionLockError.value, 'warning')
    return
  }
  useAddReportModalStore().open()
}

// Определяем пункты меню
const legacyMenuItems = [
  { action: 'time-off', label: 'Отгул', icon: 'fa-regular fa-user-clock' },
  {
    action: 'standardWork',
    label: 'Рабочий день',
    icon: 'fa-regular fa-briefcase',
  },
  {
    action: 'clear',
    label: 'Очистить',
    icon: 'fa-regular fa-trash',
    danger: true,
  },
]

const menuItems = computed(() =>
  calendarStore.isManagerCalendar
    ? [
        {
          action: 'edit',
          label: 'Изменить рабочее время',
          icon: 'fa-regular fa-pen',
        },
        {
          action: 'clear',
          label: 'Удалить рабочую запись',
          icon: 'fa-regular fa-trash',
          danger: true,
        },
      ]
    : legacyMenuItems
)

// Обработчик действий меню
const handleContextAction = async (action) => {
  try {
    const days = Array.from(selectingStore.selectedItems)
    const locked = calendarStore.daysLockError(
      days,
      action === 'clear' ? 'delete' : 'edit'
    )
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

const selectingHelper = new SelectingHelper(selectingStore)

// Настраиваем store для работы с днями календаря
selectingStore.configure({
  itemsGetter: () => calendarDays.value,
  itemValidator: (day) => day,
  itemComparator: (day1, day2) => {
    if (!day1?.date || !day2?.date) return false
    return parseDate(day1.date).getTime() === parseDate(day2.date).getTime()
  },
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

const changeModeSelecting = () => {
  if (selectingStore.isSelecting) {
    selectingStore.clearSelection()
  }

  selectingStore.isSelecting = !selectingStore.isSelecting
}

onUnmounted(() => {
  selectingStore.clearSelection()
})
</script>

<style scoped>
.calendar {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: calc(var(--padding-secondary) / 2);
  border-radius: var(--border-radius);
  transition: all 0.2s ease;
}

.calendar-grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: calc(var(--padding-secondary) / 2);
  height: 100%;
}

.calendar-selecting {
  border: 0.07rem solid var(--accent);
  padding: 0.45rem;
}

.calendar-action-selected {
  flex-wrap: wrap;
  grid-column: 1/8;
  display: flex;
  align-items: center;
  gap: calc(var(--padding-secondary) / 2);
  transition: all 0.2s ease;
}

.selection-lock-hint {
  font-size: 0.8rem;
  color: var(--warn);
  line-height: 1.3;
}

.calendar-action-item {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.2rem;
  border: 0.07rem solid var(--border-color);
  border-radius: var(--border-radius);
  background: var(--foreground);
  padding: 0.41rem 0.71rem;
  height: 3rem;
  max-width: 3rem;
  min-width: 3rem;
}

.user-no-select {
  width: 100%;
  text-align: center;
  font-size: 2.5rem;
  font-weight: 700;
}
</style>
