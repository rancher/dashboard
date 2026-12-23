import day from 'dayjs';
import { TABLE_ROW_ACTION_ID } from '@shell/core/types';
import NormanModel from '@shell/plugins/steve/norman-class';

export default class extends NormanModel {
  get _availableActions() {
    return super._availableActions.filter((a) => a.action === 'promptRemove' || a.id === TABLE_ROW_ACTION_ID.VIEW_IN_API);
  }

  get state() {
    return this.isExpired ? 'expired' : 'active';
  }

  get isExpired() {
    // Keep this updated, don't trust `expired`
    const expiry = day(this.expiresAt);

    return expiry.isBefore(day());
  }
}
