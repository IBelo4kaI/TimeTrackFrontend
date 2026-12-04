import { defineStore } from 'pinia'
import { ref } from 'vue'
import { getBusinessTrips } from '@/services/businessTrip.api'
import { useUserStore } from './user'

export const useBusinessTripStore = defineStore('businessTrip', () => {
  const selectedYear = ref(new Date().getFullYear())
  const trips = ref([])
  const loading = ref(false)
  const error = ref('')
  let sequence = 0
  async function fetchTrips() {
    const current = ++sequence
    loading.value = true
    error.value = ''
    try {
      const result = await getBusinessTrips(useUserStore().user.id, selectedYear.value)
      if (current === sequence) trips.value = result ?? []
    } catch (err) {
      if (current === sequence) { trips.value = []; error.value = err.message || 'Не удалось загрузить командировки' }
    } finally { if (current === sequence) loading.value = false }
  }
  return { selectedYear, trips, loading, error, fetchTrips }
})
