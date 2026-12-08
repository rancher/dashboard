import { shallowMount } from '@vue/test-utils';
import ButtonGroup from '@shell/components/ButtonGroup.vue';
import ViewSwitcher from '../ViewSwitcher.vue';
import { RESOURCE_VIEW, OfferedView, ResourceView } from '../../types/views';

jest.mock('vuex', () => ({ useStore: () => ({}) }));
jest.mock('@shell/composables/useI18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

describe('component: ViewSwitcher', () => {
  const views: OfferedView[] = [
    { view: RESOURCE_VIEW.RESOURCE, url: '/v1/pods/default/x' },
    { view: RESOURCE_VIEW.LIST, url: '/v1/pods' },
    { view: RESOURCE_VIEW.SCHEMA, url: '/v1/schemas/pod' },
  ];

  const mountComponent = (props: { views: OfferedView[], currentView?: ResourceView }) => shallowMount(ViewSwitcher, { props });

  it('should show a ButtonGroup with one option per view, labelled from internalApiUi.view.<view>', () => {
    const wrapper = mountComponent({ views, currentView: RESOURCE_VIEW.RESOURCE });
    const group = wrapper.findComponent(ButtonGroup);

    expect(group.attributes('data-testid')).toBe('api-ui-views');
    expect(group.props('options')).toStrictEqual([
      { label: 'internalApiUi.view.resource', value: 'resource' },
      { label: 'internalApiUi.view.list', value: 'list' },
      { label: 'internalApiUi.view.schema', value: 'schema' },
    ]);
  });

  it('should give the ButtonGroup currentView as its value', () => {
    const wrapper = mountComponent({ views, currentView: RESOURCE_VIEW.LIST });

    expect(wrapper.findComponent(ButtonGroup).props('value')).toBe('list');
  });

  it('should show no ButtonGroup without views', () => {
    const wrapper = mountComponent({ views: [], currentView: RESOURCE_VIEW.RESOURCE });

    expect(wrapper.findComponent(ButtonGroup).exists()).toBe(false);
  });

  it('should emit view with the api url of another view', () => {
    const wrapper = mountComponent({ views, currentView: RESOURCE_VIEW.RESOURCE });

    wrapper.findComponent(ButtonGroup).vm.$emit('update:value', RESOURCE_VIEW.LIST);

    expect(wrapper.emitted('view')).toStrictEqual([['/v1/pods']]);
  });

  it('should emit nothing for the view that is current', () => {
    const wrapper = mountComponent({ views, currentView: RESOURCE_VIEW.RESOURCE });

    wrapper.findComponent(ButtonGroup).vm.$emit('update:value', RESOURCE_VIEW.RESOURCE);

    expect(wrapper.emitted('view')).toBeUndefined();
  });

  it('should emit nothing for a view that is not offered', () => {
    const wrapper = mountComponent({ views, currentView: RESOURCE_VIEW.RESOURCE });

    wrapper.findComponent(ButtonGroup).vm.$emit('update:value', RESOURCE_VIEW.SCHEMA_DEFINITION);

    expect(wrapper.emitted('view')).toBeUndefined();
  });
});
