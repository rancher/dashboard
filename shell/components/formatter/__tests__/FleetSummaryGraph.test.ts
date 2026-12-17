import { mount, shallowMount } from '@vue/test-utils';
import FleetSummaryGraph from '@shell/components/formatter/FleetSummaryGraph.vue';
import { FLEET } from '@shell/config/types';

function makeRow({
  type = FLEET.GIT_REPO,
  resourceCounts = {},
  targetClusters = [],
  statusResourceCountsForCluster = undefined,
}: {
  type?: string;
  resourceCounts?: Record<string, number>;
  targetClusters?: any[];
  statusResourceCountsForCluster?: any;
} = {}) {
  const row: Record<string, any> = {
    id:     'test-ns/test-row',
    type,
    status: { resourceCounts },
    targetClusters,
  };

  if (statusResourceCountsForCluster !== undefined) {
    row.statusResourceCountsForCluster = statusResourceCountsForCluster;
  }

  return row;
}

describe('component: FleetSummaryGraph', () => {
  describe('summary', () => {
    it('returns status.resourceCounts for GitRepo rows', () => {
      const resourceCounts = {
        desiredReady: 7,
        ready:        7,
      };
      const wrapper = shallowMount(FleetSummaryGraph, {
        props: {
          row: makeRow({
            resourceCounts,
            targetClusters: [{ id: 'cluster-1' }],
          }),
        },
      });

      expect((wrapper.vm as any).summary).toStrictEqual(resourceCounts);
    });

    it('returns status.resourceCounts for HelmOp rows', () => {
      const resourceCounts = {
        desiredReady: 3,
        ready:        2,
        modified:     1,
      };
      const wrapper = shallowMount(FleetSummaryGraph, {
        props: {
          row: makeRow({
            type:           FLEET.HELM_OP,
            resourceCounts,
            targetClusters: [{ id: 'cluster-1' }],
          }),
        },
      });

      expect((wrapper.vm as any).summary).toStrictEqual(resourceCounts);
    });

    it('does not return function when row has statusResourceCountsForCluster as a method', () => {
      const resourceCounts = {
        desiredReady: 5,
        ready:        5,
      };
      const wrapper = shallowMount(FleetSummaryGraph, {
        props: {
          row: makeRow({
            resourceCounts,
            targetClusters:                 [{ id: 'cluster-1' }],
            // Simulate a class method — the bug was that a truthy function
            // caused summary to return the function itself instead of resourceCounts
            statusResourceCountsForCluster: (clusterId: string) => ({ desiredReady: 0 }),
          }),
        },
      });

      const summary = (wrapper.vm as any).summary;

      expect(typeof summary).not.toBe('function');
      expect(summary).toStrictEqual(resourceCounts);
    });

    it('calls statusResourceCountsForCluster with clusterId when clusterId prop is set', () => {
      const perClusterData = {
        desiredReady: 2,
        ready:        1,
      };
      const mockFn = jest.fn().mockReturnValue(perClusterData);

      const wrapper = shallowMount(FleetSummaryGraph, {
        props: {
          row:       makeRow({ statusResourceCountsForCluster: mockFn }),
          clusterId: 'cluster-1',
        },
      });

      expect((wrapper.vm as any).summary).toStrictEqual(perClusterData);
      expect(mockFn).toHaveBeenCalledWith('cluster-1');
    });

    it('returns empty object when status.resourceCounts is undefined', () => {
      const wrapper = shallowMount(FleetSummaryGraph, { props: { row: makeRow() } });

      expect((wrapper.vm as any).summary).toStrictEqual({});
    });
  });

  describe('show', () => {
    it('returns true when stateParts exist and row has targetClusters', () => {
      const wrapper = shallowMount(FleetSummaryGraph, {
        props: {
          row: makeRow({
            resourceCounts: {
              desiredReady: 5,
              ready:        5,
            },
            targetClusters: [{ id: 'cluster-1' }],
          }),
        },
      });

      expect((wrapper.vm as any).show).toBeTruthy();
    });

    it('returns false when stateParts exist but targetClusters is empty', () => {
      const wrapper = shallowMount(FleetSummaryGraph, {
        props: {
          row: makeRow({
            resourceCounts: {
              desiredReady: 5,
              ready:        5,
            },
            targetClusters: [],
          }),
        },
      });

      expect((wrapper.vm as any).show).toBeFalsy();
    });

    it('returns true for FLEET.CLUSTER type even without targetClusters', () => {
      const wrapper = shallowMount(FleetSummaryGraph, {
        props: {
          row: makeRow({
            type:           FLEET.CLUSTER,
            resourceCounts: {
              desiredReady: 3,
              ready:        3,
            },
          }),
        },
      });

      expect((wrapper.vm as any).show).toBeTruthy();
    });

    it('returns false when resourceCounts is empty', () => {
      const wrapper = shallowMount(FleetSummaryGraph, { props: { row: makeRow({ targetClusters: [{ id: 'cluster-1' }] }) } });

      expect((wrapper.vm as any).show).toBeFalsy();
    });
  });

  describe('stateParts', () => {
    it('filters out keys starting with "desired"', () => {
      const wrapper = shallowMount(FleetSummaryGraph, {
        props: {
          row: makeRow({
            resourceCounts: {
              desiredReady: 5,
              ready:        5,
            },
            targetClusters: [{ id: 'cluster-1' }],
          }),
        },
      });

      const parts = (wrapper.vm as any).stateParts;

      expect(parts.every((p: any) => !p.label.startsWith('Desired'))).toBe(true);
    });

    it('filters out entries with value 0', () => {
      const wrapper = shallowMount(FleetSummaryGraph, {
        props: {
          row: makeRow({
            resourceCounts: {
              desiredReady: 5,
              ready:        5,
              notReady:     0,
            },
            targetClusters: [{ id: 'cluster-1' }],
          }),
        },
      });

      const parts = (wrapper.vm as any).stateParts;
      const labels = parts.map((p: any) => p.label);

      expect(labels).toContain('Ready');
      expect(labels).not.toContain('NotReady');
    });
  });

  describe('keyboard', () => {
    const show = jest.fn();
    const hide = jest.fn();
    const TRIGGER = '[data-testid="fleet-summary-graph-trigger"]';

    const dropdownStub = {
      name:     'v-dropdown',
      template: '<div><slot /><slot name="popper" /></div>',
      methods:  { show, hide },
    };

    const mountGraph = (options = {}) => mount(FleetSummaryGraph, {
      props: {
        row: makeRow({
          resourceCounts: {
            desiredReady: 2,
            ready:        1,
            modified:     1,
          },
          targetClusters: [{ id: 'cluster-1' }],
        }),
      },
      global: { stubs: { ProgressBarMulti: true, 'v-dropdown': dropdownStub } },
      ...options,
    });

    beforeEach(() => {
      show.mockClear();
      hide.mockClear();
    });

    it('renders the summary as a focusable button', () => {
      const trigger = mountGraph().find(TRIGGER);

      expect(trigger.attributes('role')).toStrictEqual('button');
      expect(trigger.attributes('tabindex')).toStrictEqual('0');
    });

    it('keeps focus on the summary when the popover opens', () => {
      const dropdown = mountGraph().findComponent(dropdownStub);

      expect(dropdown.attributes('no-auto-focus')).toStrictEqual('');
    });

    it('reflects whether the popover is open', async() => {
      const wrapper = mountGraph();
      const trigger = wrapper.find(TRIGGER);

      expect(trigger.attributes('aria-expanded')).toStrictEqual('false');

      await wrapper.findComponent(dropdownStub).vm.$emit('update:shown', true);

      expect(trigger.attributes('aria-expanded')).toStrictEqual('true');
    });

    it.each(['enter', 'space'])('opens the popover on %p', async(key) => {
      await mountGraph().find(TRIGGER).trigger(`keyup.${ key }`);

      expect(show).toHaveBeenCalledWith();
      expect(hide).not.toHaveBeenCalled();
    });

    it.each(['enter', 'space'])('closes an open popover on %p', async(key) => {
      const wrapper = mountGraph();

      await wrapper.findComponent(dropdownStub).vm.$emit('update:shown', true);
      await wrapper.find(TRIGGER).trigger(`keyup.${ key }`);

      expect(hide).toHaveBeenCalledWith();
      expect(show).not.toHaveBeenCalled();
    });

    it.each([
      ['escape', 'keyup.esc'],
      ['focus leaving', 'blur'],
    ])('closes the popover on %p', async(_, event) => {
      await mountGraph().find(TRIGGER).trigger(event);

      expect(hide).toHaveBeenCalledWith();
      expect(show).not.toHaveBeenCalled();
    });

    it('keeps the popover open when focus moves into it', async() => {
      const wrapper = mountGraph();
      const popover = wrapper.find('table').element.parentElement;

      await wrapper.find(TRIGGER).trigger('blur', { relatedTarget: popover });

      expect(hide).not.toHaveBeenCalled();
    });

    it('closes the popover when focus moves to another control', async() => {
      await mountGraph().find(TRIGGER).trigger('blur', { relatedTarget: document.createElement('button') });

      expect(hide).toHaveBeenCalledWith();
    });

    it('does not pass enter on to the table around it', async() => {
      const table = document.createElement('div');
      const onKeyup = jest.fn();

      table.addEventListener('keyup', onKeyup);
      document.body.appendChild(table);

      const wrapper = mountGraph({ attachTo: table });

      try {
        await wrapper.find(TRIGGER).trigger('keyup.enter');

        expect(show).toHaveBeenCalledWith();
        expect(onKeyup).not.toHaveBeenCalled();
      } finally {
        wrapper.unmount();
        table.remove();
      }
    });

    it('does not scroll the page when space is pressed', () => {
      const event = new KeyboardEvent('keydown', { key: ' ', cancelable: true });

      mountGraph().find(TRIGGER).element.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
    });
  });
});
