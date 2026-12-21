import type { ComponentPublicInstance } from 'vue';
import { flushPromises, shallowMount, VueWrapper } from '@vue/test-utils';
import AssignToDialog from '@shell/dialog/AssignToDialog.vue';
import { FLEET, NORMAN } from '@shell/config/types';

type Clone = { fleetWorkspaceName?: string, save: jest.Mock };

const workspaces = ['fleet-default', 'fleet-local', 'ws-b', 'ws-c'].map((name) => ({ metadata: { name } }));

const cluster = (name: string, workspace: string) => ({ metadata: { name, namespace: workspace }, norman: { id: name } });

const createWrapper = async(toAssign: unknown[]) => {
  const clones: Clone[] = [];
  const dispatch = jest.fn((action: string, { type }: { type?: string } = {}) => {
    if (action === 'rancher/clone') {
      const clone = { save: jest.fn().mockResolvedValue(undefined) };

      clones.push(clone);

      return Promise.resolve(clone);
    }

    if (action === 'management/findAll' && type === FLEET.WORKSPACE) {
      return Promise.resolve(workspaces);
    }

    if (action === 'rancher/findAll' && type === NORMAN.CLUSTER) {
      return Promise.resolve([]);
    }

    return Promise.resolve(undefined);
  });

  const wrapper = shallowMount(AssignToDialog, {
    props:  { toAssign },
    global: {
      stubs: { Card: { template: '<div><slot name="title" /><slot name="body" /><slot name="actions" /></div>' }, RcButton: false },
      mocks: {
        $store: {
          dispatch,
          // The header's pick for new resources, which says nothing about the clusters being moved
          getters: { 'i18n/t': (key: string) => key, workspace: 'fleet-default' },
        },
      },
    },
  });

  await (AssignToDialog as unknown as { fetch: () => Promise<void> }).fetch.call(wrapper.vm);
  await flushPromises();

  return { wrapper, clones };
};

type Wrapper = Awaited<ReturnType<typeof createWrapper>>['wrapper'];

const select = (wrapper: Wrapper) => wrapper.findComponent('[data-testid="workspace_options"]') as unknown as VueWrapper<ComponentPublicInstance<{ value?: string, options: string[] }>>;
const applyButton = (wrapper: Wrapper) => wrapper.findComponent('.apply-btn') as unknown as VueWrapper<ComponentPublicInstance<{ disabled: boolean }>>;

describe('component: AssignToDialog', () => {
  it('should start on the workspace the clusters are in, not the one picked for new resources', async() => {
    const { wrapper } = await createWrapper([cluster('c1', 'ws-b'), cluster('c2', 'ws-b')]);

    expect(select(wrapper).props('value')).toBe('ws-b');
    expect(applyButton(wrapper).props('disabled')).toBe(false);
  });

  it('should start on no workspace, with Apply disabled, when the clusters are in several', async() => {
    const { wrapper } = await createWrapper([cluster('c1', 'ws-b'), cluster('c2', 'ws-c')]);

    expect(select(wrapper).props('value')).toBeNull();
    expect(applyButton(wrapper).props('disabled')).toBe(true);
  });

  it('should leave the clusters where they are when applied without picking another workspace', async() => {
    const { wrapper, clones } = await createWrapper([cluster('c1', 'ws-b')]);

    applyButton(wrapper).vm.$emit('click', jest.fn());
    await flushPromises();

    expect(clones.map((clone) => clone.fleetWorkspaceName)).toStrictEqual(['ws-b']);
  });

  it('should move every cluster to the picked workspace', async() => {
    const { wrapper, clones } = await createWrapper([cluster('c1', 'ws-b'), cluster('c2', 'ws-c')]);

    select(wrapper).vm.$emit('update:value', 'fleet-default');
    await flushPromises();
    applyButton(wrapper).vm.$emit('click', jest.fn());
    await flushPromises();

    expect(clones.map((clone) => clone.fleetWorkspaceName)).toStrictEqual(['fleet-default', 'fleet-default']);
    expect(clones.every((clone) => clone.save.mock.calls.length === 1)).toBe(true);
  });

  it('should go back to the workspace the clusters are in when closed', async() => {
    const { wrapper } = await createWrapper([cluster('c1', 'ws-b')]);

    select(wrapper).vm.$emit('update:value', 'ws-c');
    await flushPromises();
    await wrapper.find('button.variant-secondary').trigger('click');

    expect(select(wrapper).props('value')).toBe('ws-b');
    expect(wrapper.emitted('close')).toHaveLength(1);
  });
});
