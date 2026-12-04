import { defineStore } from 'pinia'
import { ref } from 'vue'
import { getAllBusinessTrips, getBusinessTrips } from '@/services/businessTrip.api'
import { useUserStore } from './user'

export const useBusinessTripStore = defineStore('businessTrip', () => {
  const selectedYear = ref(new Date().getFullYear())
  const target = ref('my')
  const selectedEmployee = ref('')
  const employees = ref([])
  const employeesLoaded = ref(false)
  const trips = ref([])
  const loading = ref(false)
  const error = ref('')
  let sequence = 0
  async function fetchTrips() {
    const current = ++sequence
    loading.value = true
    error.value = ''
    trips.value = []
    const userStore = useUserStore()
    const all = target.value === 'all'
    if (all) employeesLoaded.value = false
    try {
      if (all && !userStore.hasPermission('business_trip.all', 'read')) throw new Error('Недостаточно прав для просмотра всех командировок')
      const result = all
        ? await getAllBusinessTrips(selectedYear.value, selectedEmployee.value)
        : await getBusinessTrips(userStore.user.id, selectedYear.value)
      if (current !== sequence) return
      if (all) {
        if (!userStore.hasPermission('business_trip.all', 'read')) throw new Error('Недостаточно прав для просмотра всех командировок')
        trips.value = result.trips ?? []
        employeesLoaded.value = result.employeesLoaded === true
        employees.value = employeesLoaded.value ? result.employees ?? [] : []
      } else trips.value = result ?? []
    } catch (err) {
      if (current === sequence) {
        trips.value = []
        if (all) { employees.value = []; employeesLoaded.value = false }
        error.value = err.message || 'Не удалось загрузить командировки'
      }
    } finally { if (current === sequence) loading.value = false }
  }
  return { selectedYear, target, selectedEmployee, employees, employeesLoaded, trips, loading, error, fetchTrips }
})
