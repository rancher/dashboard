import { NotificationLevel } from '@shell/types/notifications';
import { isRancherPrime } from '@shell/config/version';
import { useI18n } from '@shell/composables/useI18n';
import { usePrimeExtensions } from '@shell/composables/usePrimeExtensions';
import { releaseWelcomeVersion } from '@shell/utils/release-welcome';
import { devMock } from '@shell/utils/prime-extensions-dev-mock';

/**
 * rancher/ux#589: one Announcement per minor release in the Notification Center, for every Prime user. It lists only
 * the Prime extensions that suit this environment and aren't installed (nor dismissed with "Not for us"), so it isn't
 * posted when there are none. "View extensions" opens the Extensions page, Prime Extensions tab. Marking it as read is
 * the dismissal; it stays in the list until it expires.
 */
export function notifyPrimeExtensions(store: any) {
  if (!isRancherPrime()) {
    return;
  }

  const { t } = useI18n(store);
  const { recommended, primeTabRoute } = usePrimeExtensions(store, t);
  const id = `prime-extensions-${ releaseWelcomeVersion() || 'dev' }`;

  // DEV-ONLY MOCK (design-pipeline rancher/ux#589): post it again on demand
  if (devMock()?.notify === 'on' && store.getters['notifications/item'](id)) {
    store.dispatch('notifications/remove', id);
  } else if (store.getters['notifications/item'](id)) {
    return;
  }

  if (!recommended.value.length) {
    return;
  }

  store.dispatch('notifications/add', {
    id,
    level:   NotificationLevel.Announcement,
    title:   t('primeExtensions.notification.title', {}, true),
    // At most 3 names, then "and N more" (QA F8); the Prime tab has the full list
    message: t('primeExtensions.notification.message', {
      names: recommended.value.slice(0, 3).map((i) => i.label).join(', '),
      more:  Math.max(recommended.value.length - 3, 0)
    }, true),
    primaryAction: {
      label: t('primeExtensions.notification.action', {}, true),
      route: primeTabRoute
    },
  });
}
