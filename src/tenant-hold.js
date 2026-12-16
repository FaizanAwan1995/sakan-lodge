import { isActive } from './ledger.js';

export function holdStatus(person, today) {
  if (!person?.hold_from || !person.hold_until || person.hold_until <= today ||
      person.hold_from >= person.hold_until || !isActive(person, today)) return null;
  return person.hold_from > today ? 'Scheduled' : 'On hold';
}

export function onHold(person, today) {
  return holdStatus(person, today) === 'On hold';
}

// Keep linked residents and shared addresses out of group rent reminders.
export function reminderExclusions(people, today) {
  const accounts = new Set(people.filter(p => onHold(p, today)).map(p => p.id));
  const excluded = people.filter(p => accounts.has(p.id) || accounts.has(p.billing_account_id));
  return new Set(excluded.map(p => p.email?.trim().toLowerCase()).filter(Boolean));
}
