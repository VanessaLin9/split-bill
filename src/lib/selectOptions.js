import { SUPPORTED_CURRENCIES } from '../config/currencies'
import { toDisplay } from './money'

export function currencyOptions(t, trip, { disableUnavailable = false } = {}) {
  return SUPPORTED_CURRENCIES.map(code => ({
    value: code,
    label: t('currency' + code),
    hint: code,
    triggerLabel: code,
    matchLabel: code,
    disabled: disableUnavailable && trip ? toDisplay(0, code, trip) === null : false,
  }))
}

export function payerOptions(members) {
  return (members || []).map(member => ({
    value: member.id,
    label: member.name,
    avatar: member.name,
    matchLabel: member.name,
  }))
}
