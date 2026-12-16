import {
  computed, defineComponent, nextTick, onMounted, ref
} from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { useField, useForm } from 'vee-validate';
import RcContentGroup from '@components/Layout/RcContentGroup/RcContentGroup.vue';
import RcSection from './RcSection.vue';
import { useReportInvalidToSection, useSectionShowErrors } from './useSectionValidity';

describe('component: RcSection', () => {
  const defaultProps = {
    type:       'primary' as const,
    mode:       'with-header' as const,
    background: 'primary' as const,
    expandable: false,
    title:      'Test title',
  };

  describe('type prop', () => {
    it('should apply type-primary class when type is "primary"', () => {
      const wrapper = mount(RcSection, { props: { ...defaultProps, type: 'primary' } });

      expect(wrapper.find('.rc-section').classes()).toContain('type-primary');
    });

    it('should apply type-secondary class when type is "secondary"', () => {
      const wrapper = mount(RcSection, { props: { ...defaultProps, type: 'secondary' } });

      expect(wrapper.find('.rc-section').classes()).toContain('type-secondary');
    });
  });

  describe('background prop', () => {
    it('should apply bg-primary class when background is "primary"', () => {
      const wrapper = mount(RcSection, { props: { ...defaultProps, background: 'primary' } });

      expect(wrapper.find('.rc-section').classes()).toContain('bg-primary');
    });

    it('should apply bg-secondary class when background is "secondary"', () => {
      const wrapper = mount(RcSection, { props: { ...defaultProps, background: 'secondary' } });

      expect(wrapper.find('.rc-section').classes()).toContain('bg-secondary');
    });

    it('should default to "primary" background when no background prop and no parent', () => {
      const { background: _, ...propsWithoutBg } = defaultProps;
      const wrapper = mount(RcSection, { props: propsWithoutBg });

      expect(wrapper.find('.rc-section').classes()).toContain('bg-primary');
    });

    it('should alternate background from parent via provide/inject', () => {
      const wrapper = mount(RcSection, {
        props: {
          ...defaultProps, background: 'primary', expanded: true
        },
        global: { components: { RcSection } },
        slots:  { default: '<RcSection type="secondary" mode="with-header" :expandable="false" title="Child" />' },
      });

      const childSection = wrapper.findAll('.rc-section')[1];

      expect(childSection.classes()).toContain('bg-secondary');
    });

    it('should allow explicit background to override the injected alternation', () => {
      const wrapper = mount(RcSection, {
        props: {
          ...defaultProps, background: 'primary', expanded: true
        },
        global: { components: { RcSection } },
        slots:  { default: '<RcSection type="secondary" mode="with-header" :expandable="false" background="primary" title="Child" />' },
      });

      const childSection = wrapper.findAll('.rc-section')[1];

      expect(childSection.classes()).toContain('bg-primary');
    });
  });

  describe('mode prop', () => {
    it('should render section-header when mode is "with-header"', () => {
      const wrapper = mount(RcSection, { props: { ...defaultProps, mode: 'with-header' } });

      expect(wrapper.find('.section-header').exists()).toBe(true);
    });

    it('should not render section-header when mode is "no-header"', () => {
      const wrapper = mount(RcSection, { props: { ...defaultProps, mode: 'no-header' } });

      expect(wrapper.find('.section-header').exists()).toBe(false);
    });

    it('should apply no-header class to content when mode is "no-header"', () => {
      const wrapper = mount(RcSection, { props: { ...defaultProps, mode: 'no-header' } });

      expect(wrapper.find('.section-content').classes()).toContain('no-header');
    });
  });

  describe('title prop', () => {
    it('should render the title text', () => {
      const wrapper = mount(RcSection, { props: { ...defaultProps, title: 'My Section' } });

      expect(wrapper.find('.title').text()).toBe('My Section');
    });

    it('should render the title slot when provided', () => {
      const wrapper = mount(RcSection, {
        props: { ...defaultProps },
        slots: { title: '<span class="custom-title">Custom</span>' },
      });

      expect(wrapper.find('.custom-title').exists()).toBe(true);
      expect(wrapper.find('.custom-title').text()).toBe('Custom');
    });
  });

  describe('headingLevel prop', () => {
    it('should render the title as plain text without it', () => {
      const wrapper = mount(RcSection, { props: defaultProps });

      expect(wrapper.find('.title').findAll('h2, h3, h4, h5, h6')).toHaveLength(0);
      expect(wrapper.find('.title').text()).toBe('Test title');
    });

    it.each([2, 3, 4, 5, 6] as const)('should render the title as an h%s heading', (headingLevel) => {
      const wrapper = mount(RcSection, { props: { ...defaultProps, headingLevel } });
      const heading = wrapper.find(`.title h${ headingLevel }`);

      expect(heading.exists()).toBe(true);
      expect(heading.classes()).toContain('title-heading');
      expect(heading.text()).toBe('Test title');
    });

    it('should leave a title slot as it is', () => {
      const wrapper = mount(RcSection, {
        props: { ...defaultProps, headingLevel: 2 },
        slots: { title: '<span class="custom">Custom</span>' },
      });

      expect(wrapper.find('.title h2').exists()).toBe(false);
      expect(wrapper.find('.title .custom').text()).toBe('Custom');
    });
  });

  describe('expandable behavior', () => {
    it('should render toggle button when expandable is true', () => {
      const wrapper = mount(RcSection, { props: { ...defaultProps, expandable: true } });

      expect(wrapper.find('.toggle-button').exists()).toBe(true);
    });

    it('should not render toggle button when expandable is false', () => {
      const wrapper = mount(RcSection, { props: { ...defaultProps, expandable: false } });

      expect(wrapper.find('.toggle-button').exists()).toBe(false);
    });

    it('should set aria-expanded on toggle button when expandable', () => {
      const wrapper = mount(RcSection, {
        props: {
          ...defaultProps, expandable: true, expanded: true
        }
      });

      expect(wrapper.find('.toggle-button').attributes('aria-expanded')).toBe('true');
    });

    it('should set aria-expanded="false" on toggle button when collapsed', () => {
      const wrapper = mount(RcSection, {
        props: {
          ...defaultProps, expandable: true, expanded: false
        }
      });

      expect(wrapper.find('.toggle-button').attributes('aria-expanded')).toBe('false');
    });

    it('should set aria-label to "Collapse section" on toggle button when expanded', () => {
      const wrapper = mount(RcSection, {
        props: {
          ...defaultProps, expandable: true, expanded: true
        }
      });

      expect(wrapper.find('.toggle-button').attributes('aria-label')).toBe('Collapse section');
    });

    it('should set aria-label to "Expand section" on toggle button when collapsed', () => {
      const wrapper = mount(RcSection, {
        props: {
          ...defaultProps, expandable: true, expanded: false
        }
      });

      expect(wrapper.find('.toggle-button').attributes('aria-label')).toBe('Expand section');
    });

    it('should emit update:expanded with false when clicking an expanded header', async() => {
      const wrapper = mount(RcSection, {
        props: {
          ...defaultProps, expandable: true, expanded: true
        }
      });

      await wrapper.find('.section-header').trigger('click');

      const emitted = wrapper.emitted('update:expanded') as [boolean][];

      expect(emitted).toHaveLength(1);
      expect(emitted[0]).toStrictEqual([false]);
    });

    it('should emit update:expanded with true when clicking a collapsed header', async() => {
      const wrapper = mount(RcSection, {
        props: {
          ...defaultProps, expandable: true, expanded: false
        }
      });

      await wrapper.find('.section-header').trigger('click');

      const emitted = wrapper.emitted('update:expanded') as [boolean][];

      expect(emitted).toHaveLength(1);
      expect(emitted[0]).toStrictEqual([true]);
    });

    it('should not emit update:expanded when clicking a non-expandable header', async() => {
      const wrapper = mount(RcSection, { props: { ...defaultProps, expandable: false } });

      await wrapper.find('.section-header').trigger('click');

      expect(wrapper.emitted('update:expanded')).toBeUndefined();
    });

    it('should emit update:expanded when toggle button is clicked', async() => {
      const wrapper = mount(RcSection, {
        props: {
          ...defaultProps, expandable: true, expanded: true
        }
      });

      await wrapper.find('.toggle-button').trigger('click');

      const emitted = wrapper.emitted('update:expanded') as [boolean][];

      expect(emitted).toHaveLength(1);
      expect(emitted[0]).toStrictEqual([false]);
    });
  });

  describe('expanded prop', () => {
    it('should default expanded to true', () => {
      const wrapper = mount(RcSection, { props: { ...defaultProps, expandable: true } });

      expect(wrapper.find('.section-content').exists()).toBe(true);
    });

    it('should render content when expanded is true', () => {
      const wrapper = mount(RcSection, {
        props: { ...defaultProps, expanded: true },
        slots: { default: '<p>Content</p>' },
      });

      expect(wrapper.find('.section-content').exists()).toBe(true);
      expect(wrapper.find('p').text()).toBe('Content');
    });

    it('should hide content when expanded is false', () => {
      const wrapper = mount(RcSection, {
        props: { ...defaultProps, expanded: false },
        slots: { default: '<p>Content</p>' },
      });

      expect(wrapper.find('.section-content').isVisible()).toBe(false);
    });

    it('should keep the content in the DOM when expanded is false', () => {
      const wrapper = mount(RcSection, {
        props: { ...defaultProps, expanded: false },
        slots: { default: '<p>Content</p>' },
      });

      expect(wrapper.find('.section-content').exists()).toBe(true);
    });

    it('should apply expandable-content class when expandable is true', () => {
      const wrapper = mount(RcSection, {
        props: {
          ...defaultProps, expandable: true, expanded: true
        }
      });

      expect(wrapper.find('.section-content').classes()).toContain('expandable-content');
    });

    it('should not apply expandable-content class when expandable is false', () => {
      const wrapper = mount(RcSection, {
        props: {
          ...defaultProps, expandable: false, expanded: true
        }
      });

      expect(wrapper.find('.section-content').classes()).not.toContain('expandable-content');
    });

    it('should add collapsed class to header when not expanded', () => {
      const wrapper = mount(RcSection, {
        props: {
          ...defaultProps, expandable: true, expanded: false
        }
      });

      expect(wrapper.find('.section-header').classes()).toContain('collapsed');
    });
  });

  describe('slots', () => {
    it('should render badges slot inside right-wrapper', () => {
      const wrapper = mount(RcSection, {
        props: { ...defaultProps },
        slots: { badges: '<span class="test-badge">Badge</span>' },
      });

      expect(wrapper.find('.right-wrapper .status-badges .test-badge').exists()).toBe(true);
    });

    it('should render actions slot inside right-wrapper', () => {
      const wrapper = mount(RcSection, {
        props: { ...defaultProps },
        slots: { actions: '<button class="test-action">Act</button>' },
      });

      expect(wrapper.find('.right-wrapper .actions .test-action').exists()).toBe(true);
    });

    it('should not render right-wrapper when no badges or actions slots', () => {
      const wrapper = mount(RcSection, { props: { ...defaultProps } });

      expect(wrapper.find('.right-wrapper').exists()).toBe(false);
    });

    it('should render counter slot', () => {
      const wrapper = mount(RcSection, {
        props: { ...defaultProps },
        slots: { counter: '<span class="test-counter">5</span>' },
      });

      expect(wrapper.find('.test-counter').exists()).toBe(true);
    });

    it('should render errors slot', () => {
      const wrapper = mount(RcSection, {
        props: { ...defaultProps },
        slots: { errors: '<span class="test-error">!</span>' },
      });

      expect(wrapper.find('.test-error').exists()).toBe(true);
    });

    it('should render the default slot straight into the section content', () => {
      const wrapper = mount(RcSection, {
        props: { ...defaultProps, expanded: true },
        slots: { default: '<p class="test-content">Content</p>' },
      });

      expect(wrapper.find('.section-content > .test-content').exists()).toBe(true);
      expect(wrapper.find('.rc-content-group').exists()).toBe(false);
    });

    it('should not show the default slot content when collapsed', () => {
      const wrapper = mount(RcSection, {
        props: {
          ...defaultProps, expandable: true, expanded: false
        },
        slots: { default: '<p class="test-content">Content</p>' },
      });

      expect(wrapper.find('.test-content').isVisible()).toBe(false);
    });

    it('should keep several content groups as siblings the section can space apart', () => {
      const wrapper = mount(RcSection, {
        props:  { ...defaultProps, expanded: true },
        global: { components: { RcContentGroup } },
        slots:  { default: '<RcContentGroup><p class="one" /></RcContentGroup><RcContentGroup><p class="two" /></RcContentGroup>' },
      });

      expect(wrapper.findAll('.section-content > .rc-content-group')).toHaveLength(2);
    });
  });

  describe('counter badge colour', () => {
    it('should give the counter slot its own element', () => {
      const wrapper = mount(RcSection, {
        props: { ...defaultProps, background: 'secondary' },
        slots: { counter: '<span class="test-counter">5</span>' },
      });

      expect(wrapper.find('.section-header .counter > .test-counter').exists()).toBe(true);
    });

    it('should not render the counter element when no counter slot is given', () => {
      const wrapper = mount(RcSection, { props: { ...defaultProps, background: 'secondary' } });

      expect(wrapper.find('.counter').exists()).toBe(false);
    });
  });

  describe('table of contents navigation', () => {
    // jsdom doesn't implement scrollIntoView
    const scrollIntoView = jest.fn();

    beforeEach(() => {
      scrollIntoView.mockReset();
      Element.prototype.scrollIntoView = scrollIntoView;
    });

    const navigateTo = async(wrapper: ReturnType<typeof mount>) => {
      (wrapper.vm as unknown as { summary: { scrollTo: () => void } }).summary.scrollTo();
      await nextTick();
    };

    it('should expand a collapsed expandable section', async() => {
      const wrapper = mount(RcSection, {
        props: {
          ...defaultProps, expandable: true, expanded: false
        }
      });

      await navigateTo(wrapper);

      expect(wrapper.emitted('update:expanded')).toStrictEqual([[true]]);
    });

    it('should render the content of a collapsed expandable section after navigating to it', async() => {
      const wrapper = mount(RcSection, {
        props: {
          ...defaultProps, expandable: true, expanded: false
        },
        slots: { default: '<p class="slot-content">Content</p>' },
      });

      await navigateTo(wrapper);

      expect(wrapper.find('.slot-content').isVisible()).toBe(true);
    });

    it('should not change the expanded state of a non-expandable section', async() => {
      const wrapper = mount(RcSection, {
        props: {
          ...defaultProps, expandable: false, expanded: false
        }
      });

      await navigateTo(wrapper);

      expect(wrapper.emitted('update:expanded')).toBeUndefined();
    });

    it('should scroll the section to the top of the view', async() => {
      const wrapper = mount(RcSection, {
        props: {
          ...defaultProps, expandable: true, expanded: false
        }
      });

      await navigateTo(wrapper);

      expect(scrollIntoView).toHaveBeenCalledWith(true);
    });
  });

  describe('collapsed content validation (#18850)', () => {
    const REQUIRED = 'Required';

    // A field that registers with the surrounding vee-validate form on mount
    // and unregisters on unmount, like the fields of a real form.
    let mountCount = 0;

    const RequiredField = defineComponent({
      name: 'RequiredField',
      setup() {
        onMounted(() => {
          mountCount++;
        });
        const { value } = useField<string>('name', (v: unknown) => (v ? true : REQUIRED));

        return { value };
      },
      template: '<input class="required-field" v-model="value" />',
    });

    const mountForm = (expanded: boolean) => {
      let form!: ReturnType<typeof useForm>;

      const Host = defineComponent({
        components: { RcSection, RequiredField },
        setup() {
          form = useForm();
          const sectionExpanded = ref(expanded);

          return { sectionExpanded };
        },
        template: `
          <RcSection
            v-model:expanded="sectionExpanded"
            type="primary"
            mode="with-header"
            title="Network"
            expandable
          >
            <RequiredField />
          </RcSection>
        `,
      });

      const wrapper = mount(Host);

      return { wrapper, form: () => form };
    };

    it('should keep a field inside a collapsed section registered with the form', async() => {
      const { form } = mountForm(false);

      await flushPromises();

      expect(Object.keys(form().values)).toStrictEqual(['name']);
    });

    it('should report the form as invalid when an invalid field is inside a collapsed section', async() => {
      const { form } = mountForm(false);

      const result = await form().validate();

      expect(result.valid).toBe(false);
    });

    it('should report the form as invalid after collapsing a section holding an invalid field', async() => {
      const { wrapper, form } = mountForm(true);

      await wrapper.find('.section-header').trigger('click');
      await flushPromises();

      const result = await form().validate();

      expect({ collapsed: !wrapper.find('.section-content').isVisible(), errors: result.errors }).toStrictEqual({ collapsed: true, errors: { name: REQUIRED } });
    });

    it('should not remount the content when the section is collapsed and expanded again', async() => {
      mountCount = 0;
      const { wrapper } = mountForm(true);

      await wrapper.find('.section-header').trigger('click');
      await wrapper.find('.section-header').trigger('click');

      expect(mountCount).toStrictEqual(1);
    });
  });

  describe('unmountOnHide prop', () => {
    it('should default unmountOnHide to false', () => {
      const wrapper = mount(RcSection, { props: defaultProps });

      expect(wrapper.props('unmountOnHide')).toBe(false);
    });

    it('should remove the content from the DOM when collapsed', () => {
      const wrapper = mount(RcSection, {
        props: {
          ...defaultProps, expandable: true, expanded: false, unmountOnHide: true
        },
        slots: { default: '<p class="slot-content">Content</p>' },
      });

      expect(wrapper.find('.section-content').exists()).toBe(false);
    });

    it('should render the content when expanded', () => {
      const wrapper = mount(RcSection, {
        props: {
          ...defaultProps, expandable: true, expanded: true, unmountOnHide: true
        },
        slots: { default: '<p class="slot-content">Content</p>' },
      });

      expect(wrapper.find('.slot-content').isVisible()).toBe(true);
    });

    it('should render the content after navigating to a collapsed section', async() => {
      Element.prototype.scrollIntoView = jest.fn();
      const wrapper = mount(RcSection, {
        props: {
          ...defaultProps, expandable: true, expanded: false, unmountOnHide: true
        },
        slots: { default: '<p class="slot-content">Content</p>' },
      });

      (wrapper.vm as unknown as { summary: { scrollTo: () => void } }).summary.scrollTo();
      await nextTick();

      expect(wrapper.find('.slot-content').isVisible()).toBe(true);
    });

    it('should remount the content when the section is collapsed and expanded again', async() => {
      let mountCount = 0;

      const Counted = defineComponent({
        setup() {
          onMounted(() => {
            mountCount++;
          });
        },
        template: '<p class="slot-content">Content</p>',
      });

      const Host = defineComponent({
        components: { RcSection, Counted },
        setup() {
          return { sectionExpanded: ref(true) };
        },
        template: `
          <RcSection
            v-model:expanded="sectionExpanded"
            type="primary"
            mode="with-header"
            title="Network"
            expandable
            unmount-on-hide
          >
            <Counted />
          </RcSection>
        `,
      });

      const wrapper = mount(Host);

      await wrapper.find('.section-header').trigger('click');
      await wrapper.find('.section-header').trigger('click');

      expect(mountCount).toStrictEqual(2);
    });
  });

  describe('invalid fields indicator', () => {
    const ICON = '[data-testid="rc-section-invalid-fields"]';

    // A field that reports `invalid` to the section it is in, like LabeledInput does
    const Field = defineComponent({
      props: { invalid: { type: Boolean, default: false } },
      setup(props) {
        useReportInvalidToSection(computed(() => props.invalid));
      },
      template: '<input class="field" />',
    });

    // Fields report while the section renders, so the header updates on the next tick
    const mountSection = async({
      expanded = false, invalid = true, expandable = true, showField = true, attach = false
    } = {}) => {
      const Host = defineComponent({
        components: { RcSection, Field },
        setup() {
          return {
            sectionExpanded: ref(expanded), fieldInvalid: ref(invalid), fieldShown: ref(showField), expandable
          };
        },
        template: `
          <RcSection
            v-model:expanded="sectionExpanded"
            type="primary"
            mode="with-header"
            title="Network"
            :expandable="expandable"
          >
            <Field v-if="fieldShown" :invalid="fieldInvalid" />
          </RcSection>
        `,
      });

      const wrapper = mount(Host, { attachTo: attach ? document.body : undefined });

      await nextTick();

      return wrapper;
    };

    it('should show an error icon when a collapsed section has an invalid field', async() => {
      const wrapper = await mountSection();

      expect(wrapper.find(ICON).exists()).toBe(true);
    });

    it('should use the error icon the #errors slot is documented with', async() => {
      const wrapper = await mountSection();
      const icon = wrapper.findAllComponents({ name: 'RcIcon' }).find((c) => c.attributes('data-testid') === 'rc-section-invalid-fields');

      expect({
        type: icon?.props('type'), size: icon?.props('size'), status: icon?.props('status')
      }).toStrictEqual({
        type: 'error', size: 'large', status: 'error'
      });
    });

    it.each([
      [{}, true],
      [{ expanded: true }, true],
      [{ invalid: false }, false],
      [{ expandable: false }, true],
    ])('should mark the table of contents entry invalid only when the header shows the icon (%o)', async(options, expected) => {
      const wrapper = await mountSection(options);
      const section = wrapper.findComponent(RcSection).vm as unknown as { summary: { invalid: { value: boolean } } };

      expect({ toc: section.summary.invalid.value, header: wrapper.find(ICON).exists() }).toStrictEqual({ toc: expected, header: expected });
    });

    it('should explain the icon in its tooltip', async() => {
      const wrapper = await mountSection({ attach: true });
      const describedBy = wrapper.find(ICON).attributes('aria-describedby');

      expect(document.getElementById(describedBy as string)?.textContent).toStrictEqual('%component.rcSection.invalidFields%');
      wrapper.unmount();
    });

    it('should let the #errors slot replace the icon', async() => {
      const Host = defineComponent({
        components: { RcSection, Field },
        template:   `
          <RcSection type="primary" mode="with-header" title="Network" expandable :expanded="false">
            <template #errors="{ invalid }">
              <span class="custom-error">{{ invalid }}</span>
            </template>
            <Field invalid />
          </RcSection>
        `,
      });

      const wrapper = mount(Host);

      await nextTick();

      expect(wrapper.find(ICON).exists()).toBe(false);
      expect(wrapper.find('.custom-error').text()).toStrictEqual('true');
    });

    it('should show the icon when the section is expanded', async() => {
      const wrapper = await mountSection({ expanded: true });

      expect(wrapper.find(ICON).exists()).toBe(true);
    });

    it('should not show the icon when every field is valid', async() => {
      const wrapper = await mountSection({ invalid: false });

      expect(wrapper.find(ICON).exists()).toBe(false);
    });

    it('should show the icon when the section is not expandable', async() => {
      const wrapper = await mountSection({ expandable: false, expanded: false });

      expect(wrapper.find(ICON).exists()).toBe(true);
    });

    it('should keep showing the icon across collapse and expand', async() => {
      const wrapper = await mountSection({ expanded: true });

      await wrapper.find('.section-header').trigger('click');
      expect(wrapper.find(ICON).exists()).toBe(true);

      await wrapper.find('.section-header').trigger('click');
      expect(wrapper.find(ICON).exists()).toBe(true);
    });

    it('should hide the icon once the field becomes valid', async() => {
      const wrapper = await mountSection();

      (wrapper.vm as unknown as { fieldInvalid: boolean }).fieldInvalid = false;
      await nextTick();

      expect(wrapper.find(ICON).exists()).toBe(false);
    });

    it('should hide the icon once the invalid field is removed', async() => {
      const wrapper = await mountSection();

      (wrapper.vm as unknown as { fieldShown: boolean }).fieldShown = false;
      await nextTick();

      expect(wrapper.find(ICON).exists()).toBe(false);
    });

    it('should show the icon on a collapsed parent of a section with an invalid field', async() => {
      const Host = defineComponent({
        components: { RcSection, Field },
        template:   `
          <RcSection type="primary" mode="with-header" title="Outer" expandable :expanded="false" class="outer">
            <RcSection type="secondary" mode="with-header" title="Inner" expandable>
              <Field invalid />
            </RcSection>
          </RcSection>
        `,
      });

      const wrapper = mount(Host);

      await nextTick();

      expect(wrapper.find(`.outer > .section-header ${ ICON }`).exists()).toBe(true);
    });

    it('should show the icon on an expanded parent of a collapsed section with an invalid field', async() => {
      const Host = defineComponent({
        components: { RcSection, Field },
        template:   `
          <RcSection type="primary" mode="with-header" title="Outer" expandable class="outer">
            <RcSection type="secondary" mode="with-header" title="Inner" expandable :expanded="false" class="inner">
              <Field invalid />
            </RcSection>
          </RcSection>
        `,
      });

      const wrapper = mount(Host);

      await nextTick();

      expect(wrapper.find(`.outer > .section-header ${ ICON }`).exists()).toBe(true);
      expect(wrapper.find(`.inner > .section-header ${ ICON }`).exists()).toBe(true);
    });

    it('should show the icon for a real vee-validate field that fails validation', async() => {
      const Required = defineComponent({
        setup() {
          const { errorMessage } = useField<string>('name', (v: unknown) => (v ? true : 'Required'), { validateOnMount: true });

          useReportInvalidToSection(computed(() => !!errorMessage.value));
        },
        template: '<input />',
      });

      const Host = defineComponent({
        components: { RcSection, Required },
        setup() {
          useForm();
        },
        template: `
          <RcSection type="primary" mode="with-header" title="Network" expandable :expanded="false">
            <Required />
          </RcSection>
        `,
      });

      const wrapper = mount(Host);

      await flushPromises();

      expect(wrapper.find(ICON).exists()).toBe(true);
    });
  });

  describe('validating on collapse', () => {
    // Exposes whether the section has told its fields to show their errors
    const Probe = defineComponent({
      setup() {
        return { showErrors: useSectionShowErrors() };
      },
      template: '<span class="probe">{{ showErrors }}</span>',
    });

    const mountNested = (outerExpanded = true) => mount(defineComponent({
      components: { RcSection, Probe },
      setup() {
        return { outerExpanded: ref(outerExpanded) };
      },
      template: `
        <RcSection v-model:expanded="outerExpanded" type="primary" mode="with-header" title="Outer" expandable class="outer">
          <Probe class="outer-probe" />
          <RcSection type="secondary" mode="with-header" title="Inner" expandable class="inner">
            <Probe class="inner-probe" />
          </RcSection>
        </RcSection>
      `,
    }));

    const probes = (wrapper: ReturnType<typeof mountNested>) => ({ outer: wrapper.find('.outer-probe').text(), inner: wrapper.find('.inner-probe').text() });

    it('should not tell fields to show their errors before the section is collapsed', () => {
      const wrapper = mountNested();

      expect(probes(wrapper)).toStrictEqual({ outer: 'false', inner: 'false' });
    });

    it('should not tell fields to show their errors when the section starts collapsed', () => {
      const wrapper = mountNested(false);

      expect(probes(wrapper)).toStrictEqual({ outer: 'false', inner: 'false' });
    });

    it('should tell fields, including ones in nested sections, to show their errors once collapsed', async() => {
      const wrapper = mountNested();

      await wrapper.find('.outer > .section-header').trigger('click');

      expect(probes(wrapper)).toStrictEqual({ outer: 'true', inner: 'true' });
    });

    it('should keep telling fields to show their errors after expanding again', async() => {
      const wrapper = mountNested();

      await wrapper.find('.outer > .section-header').trigger('click');
      await wrapper.find('.outer > .section-header').trigger('click');

      expect(probes(wrapper)).toStrictEqual({ outer: 'true', inner: 'true' });
    });

    it('should not tell fields of the parent section to show their errors when a nested section is collapsed', async() => {
      const wrapper = mountNested();

      await wrapper.find('.inner > .section-header').trigger('click');

      expect(probes(wrapper)).toStrictEqual({ outer: 'false', inner: 'true' });
    });

    it('should not tell fields outside a section to show their errors', () => {
      const wrapper = mount(Probe);

      expect(wrapper.text()).toStrictEqual('false');
    });

    // e.g. enabling S3 backups adds the S3 fields to a section that was collapsed before
    it('should not tell fields added after the section was collapsed to show their errors until it is collapsed again', async() => {
      const wrapper = mount(defineComponent({
        components: { RcSection, Probe },
        setup() {
          return { added: ref(false) };
        },
        template: `
          <RcSection type="primary" mode="with-header" title="Backups" expandable>
            <Probe class="existing-probe" />
            <Probe v-if="added" class="added-probe" />
          </RcSection>
        `,
      }));
      const header = wrapper.find('.section-header');

      await header.trigger('click');
      await header.trigger('click');
      (wrapper.vm as unknown as { added: boolean }).added = true;
      await nextTick();

      expect({ existing: wrapper.find('.existing-probe').text(), added: wrapper.find('.added-probe').text() }).toStrictEqual({ existing: 'true', added: 'false' });

      await header.trigger('click');

      expect(wrapper.find('.added-probe').text()).toStrictEqual('true');
    });
  });
});
