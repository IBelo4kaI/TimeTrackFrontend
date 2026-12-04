<template>
  <EntityFiles :entity-id="vacationId" entity-type="vacation" :upload-file="uploadVacationFile" :can-upload="canUpload" :can-delete="canDelete" empty-hint="Обычно прикладывают подписанное заявление и подтверждающие документы." @changed="$emit('changed')" />
</template>

<script setup>
import { computed } from 'vue'
import EntityFiles from './EntityFiles.vue'
import { uploadVacationFile } from '@/services/vacation.api'
import { useUserStore } from '@/stores/user'
const props = defineProps({ vacationId: { type: String, required: true }, vacation: Object })
defineEmits(['changed'])
const userStore = useUserStore()
const canUpload = computed(() => !!props.vacation && (
  userStore.hasPermission('vacation.all', 'edit') ||
  (String(props.vacation?.userId) === String(userStore.user?.id) && userStore.hasPermission('vacation', 'edit'))
))
const canDelete = computed(() => canUpload.value && userStore.hasPermission('files', 'delete'))
</script>
