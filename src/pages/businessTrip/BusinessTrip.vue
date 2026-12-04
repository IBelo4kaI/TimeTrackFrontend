<template>
  <div class="trip-page">
    <header class="trip-header">
      <RouterLink class="back-link" :to="{ name: 'business-trips' }"><i class="fa-regular fa-arrow-left" aria-hidden="true"></i> К командировкам</RouterLink>
      <div class="trip-heading">
        <span v-if="trip && !creating" class="trip-icon" aria-hidden="true"><i class="fa-regular fa-suitcase"></i></span>
        <div class="trip-heading-content">
          <h1>{{ creating ? 'Новая командировка' : trip?.destination || 'Командировка' }}</h1>
          <div v-if="trip && !creating" class="trip-period"><span>{{ formatDate(trip.startDate) }} — {{ formatDate(trip.endDate) }}</span><span class="trip-duration">{{ duration }} календ. дн.</span></div>
        </div>
      </div>
    </header>
    <div v-if="loading" class="panel" role="status">Загрузка командировки…</div>
    <div v-else-if="loadError" class="panel" role="alert"><p>{{ loadError }}</p><ButtonUI @click="load">Повторить</ButtonUI></div>
    <template v-else>
      <section v-if="creating || editing" class="panel form-panel">
        <BusinessTripForm :trip="trip" :busy="busy" @save="save" @cancel="cancelEdit" />
        <p v-if="actionError" class="error" role="alert">{{ actionError }}</p>
      </section>
      <template v-else-if="trip">
        <div class="trip-columns">
          <main class="panel">
            <h2>Основная информация</h2>
            <dl class="facts">
              <div><dt>Сотрудник</dt><dd>{{ employeeName }}</dd></div>
              <div class="fact-wide"><dt>Цель командировки</dt><dd>{{ trip.purpose }}</dd></div>
              <div v-if="trip.comment" class="fact-wide"><dt>Комментарий</dt><dd>{{ trip.comment }}</dd></div>
            </dl>
            <dl class="metadata">
              <div><dt>Создана</dt><dd>{{ timestamp(trip.createdAt) }}</dd></div>
              <div v-if="trip.updatedAt && Date.parse(trip.updatedAt) !== Date.parse(trip.createdAt)"><dt>Изменена</dt><dd>{{ timestamp(trip.updatedAt) }}</dd></div>
            </dl>
            <div class="actions">
              <ButtonUI v-if="can('edit')" :disabled="busy" @click="editing = true">Редактировать</ButtonUI>
              <ButtonUI v-if="can('delete')" type="destructive" :disabled="busy || fileCount > 0" @click="remove">Удалить командировку</ButtonUI>
            </div>
            <p v-if="can('delete') && fileCount > 0" class="attachment-notice">Перед удалением командировки удалите её вложения.</p>
            <p v-if="actionError" class="error" role="alert">{{ actionError }}</p>
          </main>
          <EntityFiles class="trip-files" :key="trip.id" :entity-id="trip.id" entity-type="business_trip" :upload-file="uploadBusinessTripFile" :can-upload="can('edit')" :can-delete="can('edit') && userStore.hasPermission('files', 'delete')" @loaded="fileCount = $event">
            <template #upload-label="{ busy: uploading }">
              <span v-if="uploading">Загрузка…</span>
              <template v-else><span class="upload-label-desktop">Перетащите файлы или выберите</span><span class="upload-label-mobile">Выберите файлы</span></template>
            </template>
          </EntityFiles>
        </div>
      </template>
    </template>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import ButtonUI from '@/components/ButtonUI.vue'
import BusinessTripForm from '@/components/BusinessTrip/BusinessTripForm.vue'
import EntityFiles from '@/components/Document/EntityFiles.vue'
import { getBusinessTrip, createBusinessTrip, updateBusinessTrip, deleteBusinessTrip, uploadBusinessTripFile } from '@/services/businessTrip.api'
import { useUserStore } from '@/stores/user'
import { useNotificationStore } from '@/stores/notification'
import { useConfirmModal } from '@/stores/confirmModal'
import { useHeaderTitleStore } from '@/stores/headerTitle'
import { useSubmenuStore } from '@/stores/submenu'
const route = useRoute()
const router = useRouter()
const userStore = useUserStore()
const notifications = useNotificationStore()
const confirm = useConfirmModal()
const creating = computed(() => route.name === 'business-trip-create')
const trip = ref(null)
const loading = ref(false)
const busy = ref(false)
const editing = ref(false)
const loadError = ref('')
const actionError = ref('')
const fileCount = ref(0)
useSubmenuStore().reset()
const can = (action) => !!trip.value && userStore.hasPermission('business_trip', action) && (
  trip.value.userId === userStore.user?.id || userStore.hasPermission('business_trip.all', action)
)
const employeeName = computed(() => {
  const user = trip.value?.userId === userStore.user?.id ? userStore.user : userStore.usersAll.find((u) => u.id === trip.value?.userId)
  return user ? [user.surname, user.name, user.patronymic].filter(Boolean).join(' ') : `Сотрудник ${trip.value?.userId || ''}`
})
const formatDate = (value) => value.slice(0, 10).split('-').reverse().join('.')
const timestamp = (value) => new Date(value).toLocaleString('ru-RU')
const duration = computed(() => trip.value ? Math.round((Date.parse(trip.value.endDate.slice(0, 10)) - Date.parse(trip.value.startDate.slice(0, 10))) / 86400000) + 1 : 0)
let sequence = 0
async function load() {
  const current = ++sequence
  loading.value = true
  loadError.value = ''
  actionError.value = ''
  editing.value = false
  trip.value = null
  fileCount.value = 0
  useHeaderTitleStore().setTitle(creating.value ? 'Новая командировка' : 'Командировка', '')
  try {
    if (!creating.value) {
      const result = await getBusinessTrip(route.params.id)
      if (current === sequence) trip.value = result
    }
  } catch (err) { if (current === sequence) loadError.value = err.message || 'Не удалось загрузить командировку' }
  finally { if (current === sequence) loading.value = false }
}
watch(() => route.fullPath, load, { immediate: true })
async function save(data) {
  if (busy.value) return
  busy.value = true
  actionError.value = ''
  try {
    if (creating.value) {
      const created = await createBusinessTrip({ ...data, userId: userStore.user.id })
      await router.push({ name: 'business-trip', params: { id: created.id } })
    } else {
      trip.value = await updateBusinessTrip(trip.value.id, data)
      editing.value = false
    }
    notifications.addNotification('Командировка сохранена', 'success')
  } catch (err) { actionError.value = err.message || 'Не удалось сохранить командировку' }
  finally { busy.value = false }
}
function cancelEdit() {
  if (creating.value) router.push({ name: 'business-trips' })
  else { editing.value = false; actionError.value = '' }
}
function remove() {
  confirm.open(async () => {
    if (busy.value || !can('delete')) return
    busy.value = true
    actionError.value = ''
    try {
      await deleteBusinessTrip(trip.value.id)
      notifications.addNotification('Командировка удалена', 'success')
      await router.push({ name: 'business-trips' })
    } catch (err) { actionError.value = err.message || 'Не удалось удалить командировку'; notifications.addNotification(actionError.value, 'error') }
    finally { busy.value = false }
  }, 'Удалить командировку?')
}
</script>

<style scoped>
.trip-page { display: flex; flex-direction: column; gap: 1rem; min-width: 0; }
.trip-header { display: flex; flex-direction: column; gap: 1rem; }
.back-link { display: inline-flex; align-items: center; gap: .5rem; align-self: flex-start; color: var(--muted-text); text-decoration: none; font-size: .9rem; }
.back-link:hover { color: var(--accent); }
.trip-heading { display: flex; align-items: center; gap: .85rem; }
.trip-heading-content { min-width: 0; }
.trip-icon { display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; width: 3rem; height: 3rem; border-radius: var(--border-radius); color: var(--accent); background: var(--muted-accent); font-size: 1.25rem; }
h1 { margin: 0; font-size: 1.5rem; overflow-wrap: anywhere; }
h2 { font-size: 1.1rem; margin: 0 0 1rem; }
.trip-period { display: flex; align-items: center; flex-wrap: wrap; gap: .4rem .75rem; margin-top: .5rem; color: var(--muted-text); font-size: .9rem; }
.trip-duration { padding: .15rem .5rem; border-radius: 1rem; color: var(--accent); background: var(--muted-accent); white-space: nowrap; }
.trip-columns { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); align-items: start; gap: 1rem; }
.panel { min-width: 0; padding: var(--padding-secondary); background: var(--foreground); border: 1px solid var(--border-color); border-radius: var(--border-radius); }
.form-panel { align-self: flex-start; width: 100%; max-width: 800px; box-sizing: border-box; }
.upload-label-mobile { display: none; }
.facts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; margin: 0; }
.facts > div { min-width: 0; }
.fact-wide { grid-column: 1 / -1; }
dt { color: var(--muted-text); font-size: .85rem; }
dd { margin: .35rem 0 0; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.5; }
.metadata { display: flex; flex-wrap: wrap; gap: .5rem 1.5rem; margin: 1rem 0 0; padding-top: .85rem; border-top: 1px solid var(--border-color); }
.metadata > div { display: flex; align-items: baseline; flex-wrap: wrap; gap: .25rem .4rem; }
.metadata dt, .metadata dd { margin: 0; font-size: .75rem; color: var(--muted-text); }
.actions { display: flex; flex-wrap: wrap; gap: .5rem; margin-top: 1rem; }
.attachment-notice { margin: .75rem 0 0; padding: .65rem .75rem; border-radius: var(--border-radius); color: var(--warn); background: var(--muted-warn); font-size: .8rem; line-height: 1.5; }
.error { color: var(--destructive); }
.trip-files { min-width: 0; }
.trip-files :deep(.files-empty) { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .65rem; min-height: 7rem; }
.trip-files :deep(.files-empty i) { margin: 0; }
.trip-files :deep(.files-empty p) { margin: 0; }
@media (max-width: 900px) { .trip-columns { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 600px) {
  .upload-label-desktop { display: none; }
  .upload-label-mobile { display: inline; }
  .panel { padding: 1rem; }
  .trip-heading { align-items: flex-start; gap: .65rem; }
  h1 { font-size: 1.25rem; }
  .trip-icon { width: 2.5rem; height: 2.5rem; font-size: 1rem; }
  .trip-period { align-items: flex-start; flex-direction: column; font-size: .85rem; }
  .facts { grid-template-columns: minmax(0, 1fr); }
  .actions { flex-direction: column; align-items: stretch; }
  .actions > button { justify-content: center; height: auto; min-height: 3rem; }
  .trip-files :deep(.file-actions) { gap: .35rem; }
  .trip-files :deep(.file-actions button) { padding: .5rem; font-size: .8rem; height: auto; min-height: 2.5rem; }
}
</style>
