import { computed, type Ref } from 'vue';

/**
 * Where an api view has been: the urls it has shown, oldest first, and which of them it shows now
 */
export interface ApiHistory {
  history: string[],
  at: number,
  /** The url each reworded url was asked for as (e.g. before the default page size was added), by the reworded url */
  asked?: Record<string, string>,
}

export const HISTORY_LIMIT = 50;

/**
 * Moving through an api view's history, the same for the page's tabs and the slide-in panel
 *
 * @param target the history moved through: a tab, or the panel's own
 * @returns the url shown, whether a url is it (`shows`), and what moves through the history (navigate, replace, back,
 * forward, goTo)
 */
export function useApiHistory(target: Readonly<Ref<ApiHistory>>) {
  const url = computed(() => target.value.history[target.value.at]);

  /**
   * Whether the url is the one shown, as it was asked for or as the page reworded it
   *
   * @param to an api url
   */
  const shows = (to: string) => to === url.value || to === target.value.asked?.[url.value];

  /**
   * Somewhere new: anything gone forward to is dropped, the oldest past HISTORY_LIMIT too. The url shown already adds
   * nothing. The url shown as it was asked for adds nothing either, but takes the entry's place, so the view shows it
   * again from the start (reworded afresh, e.g. without paths no longer excluded)
   *
   * @param to the api url
   * @returns whether the history changed
   */
  function navigate(to: string): boolean {
    if (to === url.value) {
      return false;
    }

    if (shows(to)) {
      const { [url.value]: _, ...asked } = target.value.asked || {};

      target.value.asked = asked;
      target.value.history[target.value.at] = to;

      return true;
    }

    const history = [...target.value.history.slice(0, target.value.at + 1), to].slice(-HISTORY_LIMIT);

    target.value.history = history;
    target.value.at = history.length - 1;
    // Only the urls still in the history keep what they were asked for as
    target.value.asked = Object.fromEntries(Object.entries(target.value.asked || {}).filter(([reworded]) => history.includes(reworded)));

    return true;
  }

  /**
   * The url shown, reworded (e.g. the default page size added), with no history entry. What it was asked for as is
   * kept, so that url still counts as the one shown
   *
   * @param to the reworded api url
   */
  function replace(to: string) {
    const was = url.value;

    target.value.asked = { ...target.value.asked, [to]: target.value.asked?.[was] ?? was };
    target.value.history[target.value.at] = to;
  }

  const canGoBack = computed(() => target.value.at > 0);
  const canGoForward = computed(() => target.value.at < target.value.history.length - 1);

  function back() {
    if (canGoBack.value) {
      target.value.at--;
    }
  }

  function forward() {
    if (canGoForward.value) {
      target.value.at++;
    }
  }

  /**
   * Straight to an entry, which stays where it is
   *
   * @param index the entry's place in the history
   */
  function goTo(index: number) {
    if (Number.isInteger(index) && index >= 0 && index < target.value.history.length) {
      target.value.at = index;
    }
  }

  return {
    url, shows, navigate, replace, canGoBack, canGoForward, back, forward, goTo
  };
}
