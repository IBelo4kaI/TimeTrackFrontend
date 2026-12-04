<template>
  <div v-if="trips?.length" class="trip-marks" :class="{ compact }" @mousedown.stop @touchstart.stop @touchmove.stop @dblclick.stop @click.stop>
    <template v-for="trip in trips" :key="trip.id">
      <RouterLink v-if="canRead(trip)" class="trip-mark" :to="{ name: 'business-trip', params: { id: trip.id } }" title="Командировка" aria-label="Открыть командировку">
        <i class="fa-regular fa-suitcase" aria-hidden="true"></i><span>Командировка</span>
      </RouterLink>
      <span v-else class="trip-mark" title="Командировка"><i class="fa-regular fa-suitcase" aria-hidden="true"></i><span>Командировка</span></span>
    </template>
  </div>
</template>

<script setup>
import { RouterLink } from 'vue-router'
import { useUserStore } from '@/stores/user'
defineProps({ trips: Array, compact: Boolean })
const userStore = useUserStore()
const canRead = (trip) => userStore.hasPermission('business_trip', 'read') && (
  trip.userId === userStore.user?.id || userStore.hasPermission('business_trip.all', 'read')
)
</script>

<style scoped>
.trip-marks { display: flex; flex-wrap: wrap; gap: .2rem; padding: 0 .4rem .4rem; flex-shrink: 0; }
.trip-mark { display: inline-flex; align-items: center; gap: .25rem; padding: .2rem .35rem; max-width: 100%; color: var(--accent); background: var(--muted-accent); border-radius: var(--border-radius); font-size: .7rem; text-decoration: none; }
.trip-mark span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.compact { padding: .2rem 0 0; justify-content: center; }
.compact .trip-mark { font-size: .65rem; padding: .2rem; }
.compact .trip-mark span { display: none; }
</style>
