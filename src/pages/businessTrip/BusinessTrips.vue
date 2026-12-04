<template>
  <div class="trip-page">
    <header class="toolbar">
      <SelectUI class="year-select" v-model="store.selectedYear" :options="years" variant="line" align="center" aria-label="Год командировок" />
      <Autocomplete
        v-if="store.target === 'all' && canReadAll"
        class="employee-filter"
        v-model="store.selectedEmployee"
        :options="employeeOptions"
        :disabled="!store.employeesLoaded || store.loading"
        label-key="fullName"
        value-key="userId"
        :is-show-button="false"
        :highlight-match="false"
        :placeholder="store.loading ? 'Загрузка сотрудников…' : store.employeesLoaded ? 'Все сотрудники' : 'Справочник недоступен'"
        empty-text="Сотрудники не найдены"
        aria-label="Сотрудник"
      />
      <ButtonUI v-if="store.target === 'all' ? userStore.hasPermission('business_trip.all', 'create') : userStore.hasPermission('business_trip', 'create')" icon="fa-regular fa-plus" @click="router.push({ name: 'business-trip-create', query: store.target === 'all' ? { forEmployee: '1', ...(store.selectedEmployee && { userId: store.selectedEmployee }) } : {} })">Добавить командировку</ButtonUI>
    </header>
    <div v-if="store.loading" class="panel state" role="status">Загрузка командировок…</div>
    <div v-else-if="store.error" class="panel state" role="alert"><p>{{ store.error }}</p><ButtonUI @click="store.fetchTrips">Повторить</ButtonUI></div>
    <div v-else-if="!store.trips.length" class="panel state">{{ store.target === 'all' && store.selectedEmployee ? 'У выбранного сотрудника нет командировок за этот год.' : 'Командировок за выбранный год нет.' }}</div>
    <ul v-else class="trip-list">
      <li v-for="trip in store.trips" :key="trip.id">
        <RouterLink class="trip-card panel" :to="{ name: 'business-trip', params: { id: trip.id } }">
          <span class="trip-icon" aria-hidden="true"><i class="fa-regular fa-suitcase"></i></span>
          <div class="trip-content">
            <span v-if="store.target === 'all'" class="trip-employee"><i class="fa-regular fa-user" aria-hidden="true"></i>{{ trip.employee?.fullName || 'Сотрудник недоступен' }}</span>
            <strong class="trip-destination">{{ trip.destination }}</strong>
            <div class="trip-period"><span>{{ formatDate(trip.startDate) }} — {{ formatDate(trip.endDate) }}</span><span class="trip-duration">{{ duration(trip) }} календ. дн.</span></div>
            <p class="trip-purpose">{{ trip.purpose }}</p>
          </div>
          <i class="fa-regular fa-chevron-right trip-arrow" aria-hidden="true"></i>
        </RouterLink>
      </li>
    </ul>
  </div>
</template>

<script setup>
import { computed, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import SelectUI from '@/components/SelectUI.vue'
import ButtonUI from '@/components/ButtonUI.vue'
import Autocomplete from '@/components/Autocomplete.vue'
import { useBusinessTripStore } from '@/stores/businessTrip'
import { useUserStore } from '@/stores/user'
import { useHeaderTitleStore } from '@/stores/headerTitle'
import { useSubmenuStore } from '@/stores/submenu'
const router = useRouter()
const store = useBusinessTripStore()
const userStore = useUserStore()
const titleStore = useHeaderTitleStore()
const canReadAll = computed(() => userStore.hasPermission('business_trip.all', 'read'))
const submenuStore = useSubmenuStore()
const submenuItems = computed(() => [
  { id: 'my', label: 'Мои командировки' },
  ...(canReadAll.value ? [{ id: 'all', label: 'Все командировки' }] : []),
])
watch(submenuItems, (items) => {
  submenuStore.setItems(items)
  if (!items.some((item) => item.id === store.target)) store.target = 'my'
  submenuStore.setActiveTab(store.target)
}, { immediate: true, flush: 'sync' })
watch(() => submenuStore.activeTab, (tab) => {
  if (submenuItems.value.some((item) => item.id === tab)) store.target = tab
})
const employeeOptions = computed(() => [
  { userId: '', fullName: 'Все сотрудники' },
  ...store.employees.map((employee) => ({ ...employee, fullName: employee.fullName || 'Сотрудник недоступен' })).sort((a, b) => a.fullName.localeCompare(b.fullName, 'ru')),
])
const years = computed(() => [Number(store.selectedYear) - 1, Number(store.selectedYear), Number(store.selectedYear) + 1].filter((year) => year >= 1000 && year <= 9999))
const duration = (trip) => Math.round((Date.parse(trip.endDate.slice(0, 10)) - Date.parse(trip.startDate.slice(0, 10))) / 86400000) + 1
const formatDate = (value) => value.slice(0, 10).split('-').reverse().join('.')
watch([
  () => store.selectedYear,
  () => store.target,
  () => store.target === 'all' ? store.selectedEmployee : '',
  () => userStore.user?.id,
], ([year]) => {
  titleStore.setTitle('Командировки', store.target === 'all' ? 'Все командировки' : 'Мои командировки')
  if (Number.isInteger(Number(year)) && Number(year) >= 1000 && Number(year) <= 9999) store.fetchTrips()
}, { immediate: true })
</script>

<style scoped>
.trip-page { display: flex; flex-direction: column; gap: .75rem; min-width: 0; }
.toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: .75rem; padding: .75rem; background: var(--foreground); border: 1px solid var(--border-color); border-radius: var(--border-radius); }
.year-select { flex-shrink: 0; }
.employee-filter { flex: 1; min-width: 0; max-width: 24rem; }
.employee-filter :deep(.input-field) { box-sizing: border-box; }
.trip-employee { display: flex; align-items: baseline; gap: .4rem; color: var(--muted-text); font-size: .85rem; overflow-wrap: anywhere; }
.trip-employee i { flex-shrink: 0; }
.toolbar > button { margin-left: auto; }
.panel { padding: var(--padding-secondary); background: var(--foreground); border: 1px solid var(--border-color); border-radius: var(--border-radius); }
.state { text-align: center; color: var(--muted-text); }
.trip-list { list-style: none; padding: 0; margin: 0; display: grid; gap: .75rem; }
.trip-card { display: flex; align-items: center; gap: 1rem; color: var(--text); text-decoration: none; transition: border-color .2s, background-color .2s; }
.trip-card:hover { border-color: var(--accent); background: var(--muted-accent); }
.trip-card:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.trip-icon { display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; width: 3rem; height: 3rem; border-radius: var(--border-radius); background: var(--muted-accent); color: var(--accent); font-size: 1.25rem; }
.trip-content { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: .5rem; }
.trip-destination { font-size: 1.05rem; overflow-wrap: anywhere; }
.trip-period { display: flex; align-items: center; flex-wrap: wrap; gap: .4rem .75rem; color: var(--muted-text); font-size: .85rem; }
.trip-duration { padding: .15rem .5rem; border-radius: 1rem; background: var(--muted-foreground); color: var(--text); white-space: nowrap; }
.trip-purpose { margin: 0; color: var(--muted-text); font-size: .9rem; white-space: pre-wrap; overflow-wrap: anywhere; }
.trip-arrow { flex-shrink: 0; color: var(--muted-text); font-size: .8rem; }
.trip-card:hover .trip-arrow { color: var(--accent); }
@media (max-width: 600px) {
  .toolbar { gap: .5rem; padding: .5rem; }
  .employee-filter { order: 1; flex-basis: 100%; max-width: none; }
  .toolbar > button { height: auto; min-height: 3rem; padding: .6rem; font-size: .8rem; min-width: 0; text-align: left; }
  .trip-card { align-items: flex-start; gap: .65rem; padding: 1rem; }
  .trip-icon { width: 2.25rem; height: 2.25rem; font-size: 1rem; }
  .trip-arrow { margin-top: .5rem; }
  .trip-period { align-items: flex-start; flex-direction: column; }
}
</style>
