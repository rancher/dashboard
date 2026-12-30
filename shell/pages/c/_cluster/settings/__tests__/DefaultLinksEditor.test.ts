import { mount, shallowMount } from '@vue/test-utils';
import { h } from 'vue';
import DefaultLinksEditor from '@shell/pages/c/_cluster/settings/DefaultLinksEditor.vue';
import { _EDIT, _VIEW } from '@shell/config/query-params';

interface DefaultLinkRow {
  key: string;
  label: string;
  value: string;
  enabled: boolean;
  readonly?: boolean;
}

const GET_STARTED_URL = 'https://ranchermanager.docs.rancher.com/v2.16/getting-started/overview';
const DOCS_URL = 'https://ranchermanager.docs.rancher.com/';

const makeRows = (): DefaultLinkRow[] => [
  {
    key:     'getStarted',
    label:   'Get Started',
    value:   GET_STARTED_URL,
    enabled: true
  },
  {
    key:     'docs',
    label:   'Docs',
    value:   DOCS_URL,
    enabled: false
  }
];

describe('DefaultLinksEditor', () => {
  it('renders each link label and the full URL value, exposing the full URL via the title attribute', () => {
    const wrapper = shallowMount(DefaultLinksEditor, {
      props: {
        value: makeRows(),
        mode:  _EDIT
      }
    });

    const keys = wrapper.findAll('.kv-item.key span');
    const values = wrapper.findAll('.kv-item.value span');

    expect(keys).toHaveLength(2);
    expect(keys[0].text()).toBe('Get Started');
    expect(keys[1].text()).toBe('Docs');
    expect(values[0].text()).toBe(GET_STARTED_URL);
    expect(values[1].text()).toBe(DOCS_URL);
    expect(values[0].attributes('title')).toBe(GET_STARTED_URL);
    expect(values[1].attributes('title')).toBe(DOCS_URL);
    expect(wrapper.find('.kv-item.value').classes()).not.toContain('link-hidden');
    expect(wrapper.findAll('.kv-item.value')[1].classes()).toContain('link-hidden');
  });

  it('emits update:value with the toggled enabled flag when the show/hide checkbox changes', async() => {
    const rows = makeRows();
    const onUpdateValue = jest.fn();
    const wrapper = mount({
      render: () => h(DefaultLinksEditor, {
        value:            rows,
        mode:             _EDIT,
        'onUpdate:value': onUpdateValue
      })
    }, { global: { stubs: { Checkbox: true, RcHeading: true } } });

    const checkboxes = wrapper.findAllComponents({ name: 'Checkbox' });

    expect(checkboxes).toHaveLength(2);

    checkboxes[0].vm.$emit('update:value', false);
    checkboxes[0].vm.$emit('input');
    await wrapper.vm.$nextTick();

    expect(onUpdateValue).toHaveBeenCalledTimes(1);
    expect(onUpdateValue).toHaveBeenCalledWith([
      {
        key:     'getStarted',
        label:   'Get Started',
        value:   GET_STARTED_URL,
        enabled: false
      },
      {
        key:     'docs',
        label:   'Docs',
        value:   DOCS_URL,
        enabled: false
      }
    ]);
    expect(rows).toStrictEqual([
      {
        key:     'getStarted',
        label:   'Get Started',
        value:   GET_STARTED_URL,
        enabled: false
      },
      {
        key:     'docs',
        label:   'Docs',
        value:   DOCS_URL,
        enabled: false
      }
    ]);
  });

  it('does not render a show/hide checkbox for a readonly row in edit mode', () => {
    const rows = makeRows();

    rows[0].readonly = true;
    const wrapper = shallowMount(DefaultLinksEditor, {
      props: {
        value: rows,
        mode:  _EDIT
      }
    });

    expect(wrapper.findAllComponents({ name: 'Checkbox' })).toHaveLength(1);
  });

  it('does not render show/hide checkboxes in view mode', () => {
    const wrapper = shallowMount(DefaultLinksEditor, {
      props: {
        value: makeRows(),
        mode:  _VIEW
      }
    });

    expect(wrapper.findAllComponents({ name: 'Checkbox' })).toHaveLength(0);
  });
});
