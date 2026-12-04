import { MAX_OWNED_CLOUD_TRIPS } from '../config/limits'
import { isAdminUser } from '../config/admin'

// Input is the cloud membership list, never the local trip.
export const countOwnedCloudTrips = (trips, uid) => trips.filter(trip => trip.ownerUid === uid).length
export const tripLimitReached = (count, user) => !isAdminUser(user) && count >= MAX_OWNED_CLOUD_TRIPS
export const tripLimitMessage = (t, count) => t('cloudTripLimitReached')
  .replace('{count}', count).replaceAll('{limit}', MAX_OWNED_CLOUD_TRIPS)
export function tripLimitError(count) {
  return Object.assign(new Error('cloud/trip-limit'), { code: 'cloud/trip-limit', count })
}
