import type { Preview } from "@storybook/vue3";
import { setup } from '@storybook/vue3';
import RancherTheme from './theme-rancher';
import '../src/assets/style.scss';

import vSelect from 'vue-select';
import FloatingVue from 'floating-vue';
import { floatingVueOptions } from '@shell/plugins/floating-vue';
import cleanTooltipDirective  from '@shell/directives/clean-tooltip';
import ShortKey from '@shell/plugins/shortkey';
import cleanHtmlDirective from '@shell/directives/clean-html';
import trimWhitespaceDirective from '@shell/directives/trim-whitespace';
import htmlStrippedAriaLabelDirective from '@shell/directives/strip-html-aria-label';
import store from './store'
import { withThemeByClassName } from '@storybook/addon-themes';
import 'floating-vue/dist/style.css';

// i18n
import i18n from '@shell/plugins/i18n';

// Backstop for the first load only: docs pages with no stories never run the withThemeByClassName decorator below,
// and an unclassed body matches both `BODY, .theme-light` and `BODY, .theme-dark` in shell's theme styles, ending up dark.
// The decorator replaces this class once any story renders, so story-less pages must not rely on the body theme class
document.body.classList.add('theme-light');

setup((vueApp) => {
  vueApp.use(store);
  vueApp.use(i18n, { store });
  vueApp.use(FloatingVue, floatingVueOptions);
  vueApp.directive('clean-html', cleanHtmlDirective);
  vueApp.directive('clean-tooltip', cleanTooltipDirective);
  vueApp.directive('trim-whitespace', trimWhitespaceDirective);
  vueApp.directive('stripped-aria-label', htmlStrippedAriaLabelDirective);

  vueApp.component('v-select', vSelect);
  vueApp.use(ShortKey, { prevent: ['input', 'textarea', 'select'] });
  const RouterLinkStub = {
    props:    ['to'],
    template: '<a :href="typeof to === \'string\' ? to : \'#\'"><slot /></a>',
  };
  vueApp.component('router-link', RouterLinkStub);
  vueApp.component('RouterLink', RouterLinkStub);
  vueApp.config.globalProperties.$store = store
})

const preview: Preview = {
  parameters: {
    // This disables the background selector control, it conflicts with the theme selector
    backgrounds: {
      disable: true,
    },
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    docs: {
      theme: RancherTheme,
      toc: true, // 👈 Enables the table of contents
    },
  },
  tags: ['autodocs'],
  decorators: [
    // This adds the theme-light/theme-dark classes to the body of the document when the theme changes
    withThemeByClassName({
      themes: {
        light: 'theme-light',
        dark: 'theme-dark',
      },
      defaultTheme: 'light',
      parentSelector: 'body'
    }),
  ]
};

export default preview;
