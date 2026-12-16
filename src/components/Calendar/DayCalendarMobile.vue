<template>
  <div
    ref="dayElement"
    :class="[
      'day',
      { 'day-selected': isSelected },
      { 'day-weekend': day.isWeekend },
      { 'day-week-approved': isWeekApproved },
      { 'day-locked': isDayLocked },
    ]"
    @touchstart="handleMouseDown"
    @touchmove="handleMouseEnter"
    @click="selectingStore.isSelecting ? selectDay(day) : openEditor($event)"
  >
    <span class="day-number">
      {{ dayDate.getDate() }}
    </span>
    <i
      v-if="isDayLocked"
      class="fa-regular fa-lock day-lock"
      title="Неделя подтверждена"
    ></i>
    <span class="day-hours" v-if="day.hours > 0">
      {{ day.hours }}
    </span>
    <i v-if="locationIcon" class="day-location" :class="locationIcon.icon"></i>
    <DayTimeHistoryButton :date="day.date" />
    <BusinessTripMarks :trips="day.businessTrips" compact />
  </div>
</template>

<script setup>
import BusinessTripMarks from '@/components/BusinessTrip/BusinessTripMarks.vue'
import { useDayEditorStore } from '@/stores/dayEditor'
import DayTimeHistoryButton from './DayTimeHistoryButton.vue'
import { WORK_LOCATIONS } from '@/constants/workLocation.constants'
import { useCalendarStore } from '@/stores/calendar'
import { useDayTypesStore } from '@/stores/dayTypes'
import { useSelectingStore } from '@/stores/selecting'
import { getContrastColor } from '@/utils/color.utils'
import { parseDate } from '@/utils/date.utils'
import { computed, onMounted, useTemplateRef } from 'vue'

const { day, isSelected } = defineProps({
  day: Object,
  isSelected: Boolean,
})
const dayElement = useTemplateRef('dayElement')
const emit = defineEmits(['day-mouse-down', 'day-mouse-enter', 'day-click'])

const dayEditor = useDayEditorStore()
const openEditor = (event) => {
  if (event.target.closest('button, a, input, select, textarea, [role="button"]')) return
  void dayEditor.open(day)
}

const dayTypesStore = useDayTypesStore()

const selectingStore = useSelectingStore()

const calendarStore = useCalendarStore()
const dayDate = computed(() => parseDate(day.date))
const locationIcon = computed(() => WORK_LOCATIONS[day.workLocation])
const isWeekApproved = computed(() => calendarStore.isDayApproved(day.date))
const isDayLocked = computed(() => calendarStore.isDayLocked(day.date))
const handleMouseDown = (event) => {
  // if (!day.isCurrentMonth) return;
  emit('day-mouse-down', day, event)
}

const handleMouseEnter = (event) => {
  // if (!day.isCurrentMonth) return;
  emit('day-mouse-enter', day, event)
}

const selectDay = (day) => {
  if (isSelected) {
    selectingStore.removeItem(day)
  } else {
    selectingStore.addItem(day)
  }
}

onMounted(() => {
  if (day.calendarEventTypeId && day.userTimeTypeId) {
    const uColor = dayTypesStore.getColorById(day.userTimeTypeId)
    const cColor = dayTypesStore.getColorById(day.calendarEventTypeId)

    dayElement.value.style.setProperty('--border-color', uColor)
    dayElement.value.style.setProperty('--background-number', cColor)
    dayElement.value.style.setProperty(
      '--text-number',
      getContrastColor(cColor)
    )
  } else if (day.userTimeTypeId) {
    const color = dayTypesStore.getColorById(day.userTimeTypeId)
    dayElement.value.style.setProperty('--background-number', color)
    dayElement.value.style.setProperty('--text-number', getContrastColor(color))
  } else if (day.calendarEventTypeId) {
    const color = dayTypesStore.getColorById(day.calendarEventTypeId)
    dayElement.value.style.setProperty('--background-number', color)
    dayElement.value.style.setProperty('--text-number', getContrastColor(color))
  }
})
</script>

<style scoped>
.day {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  min-height: 2rem;
  min-width: 2rem;
  padding: 0.5rem;
  user-select: none;
  color: var(--text);
  background: var(--foreground);
  border: 0.07rem solid var(--border-color);
  border-radius: var(--border-radius);
  transition: all 0.3s ease;
}


.day-number {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0.25rem;
  border-radius: 50%;
  min-width: 2rem;
  min-height: 2rem;
  max-width: 2rem;
  max-height: 2rem;
  font-size: 1rem;
  font-weight: 600;
  background: var(--background-number, inherit);
  color: var(--text-number, var(--text));
}

.day-location {
  font-size: 0.7rem;
  opacity: 0.7;
}

.day-weekend {
  background: var(--calendar-weekend);
}

.day-selected {
  /* background: var(--muted-accent); */
  --border-color: var(--accent) !important;
}

.day-week-approved .day-number {
  color: var(--success);
}

.day-lock {
  font-size: 0.65rem;
  color: var(--success);
  margin-top: 0.1rem;
}

.day-selected .day-number {
  /* background: var(--accent);
  color: var(--on-accent); */
}
</style>
