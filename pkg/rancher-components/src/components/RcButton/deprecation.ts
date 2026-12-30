const reported = new Set<string>();

/**
 * Reports a message once. Lives outside the component because
 * `<script setup>` runs its body per instance, so state declared there would
 * reset for every button.
 */
export const warnOnce = (message: string) => {
  if (reported.has(message)) {
    return;
  }

  reported.add(message);
  console.warn(message); // eslint-disable-line no-console
};

/**
 * Shared warning for the deprecated props and variant values, so the console
 * gets one line covering the migration rather than one per deprecated name.
 */
export const DEPRECATED_API_WARNING =
  '[RcButton] Deprecated props or variants are in use. Use variant="solid" or variant="outline" with color="primary" in place of primary and secondary, and RcLink in place of link for navigation. See https://github.com/rancher/dashboard/issues/19913 and https://github.com/rancher/dashboard/issues/20235.';
