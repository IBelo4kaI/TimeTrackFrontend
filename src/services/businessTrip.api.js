import { referenceApi, timeTrackApi } from './api'

export const getBusinessTrips = async (userId, year) => (await timeTrackApi.get(`/business-trip/${userId}/${year}`)).data
export const getAllBusinessTrips = async (year, userId) => (await timeTrackApi.get(`/business-trip/all/${year}`, {
  params: userId ? { userId } : undefined,
})).data
export const getBusinessTrip = async (id) => (await timeTrackApi.get(`/business-trip/${id}`)).data
export const createBusinessTrip = async (data) => (await timeTrackApi.post('/business-trip/create', data)).data
export const updateBusinessTrip = async (id, data) => (await timeTrackApi.put(`/business-trip/${id}`, data)).data
export const deleteBusinessTrip = async (id) => (await timeTrackApi.delete(`/business-trip/${id}`)).data
export const uploadBusinessTripFile = async (id, file) => {
  const data = new FormData()
  data.append('file', file)
  return (await timeTrackApi.post(`/business-trip/${id}/file`, data)).data
}

export const getBusinessTripEmployees = async () => {
  const { data } = await referenceApi.get('/ref/employees/internal')
  if (!Array.isArray(data)) throw new Error('Справочник сотрудников вернул некорректные данные')
  return data.flatMap((item) => Array.isArray(item.employees) ? item.employees : [item])
    .filter((employee) => employee.user_id || employee.id)
    .map((employee) => ({ userId: String(employee.user_id ?? employee.id), fullName: employee.full_name || 'Сотрудник недоступен' }))
    .sort((a, b) => a.fullName.localeCompare(b.fullName, 'ru'))
}
