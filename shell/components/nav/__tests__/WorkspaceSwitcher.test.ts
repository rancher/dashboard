import { nextTick, reactive } from 'vue';
import { shallowMount } from '@vue/test-utils';
import WorkspaceSwitcher from '@shell/components/nav/WorkspaceSwitcher.vue';
import NamespaceFilter from '@shell/components/nav/NamespaceFilter.vue';
import { WORKSPACES } from '@shell/store/prefs';

describe('component: WorkspaceSwitcher', () => {
  const workspaces = [
    { label: 'fleet-default', value: 'fleet-default' },
    { label: 'fleet-local', value: 'fleet-local' },
    { label: 'all', value: 'all' },
  ];

  const mountSwitcher = ({
    selectedWorkspaces = null as string[] | null,
    fleetWorkspaceOptions = workspaces,
    activeNamespaceCache = {} as Record<string, boolean>,
    savedWorkspaces = undefined as string[] | undefined,
    disabled = false,
  } = {}) => {
    const dispatch = jest.fn();
    const commit = jest.fn();
    const getters = reactive({
      selectedWorkspaces, savedWorkspaces, fleetWorkspaceOptions, activeNamespaceCache
    });
    const wrapper = shallowMount(WorkspaceSwitcher, {
      props:  { disabled },
      global: {
        provide: {
          store: {
            getters, commit, dispatch
          }
        }
      }
    });

    return {
      wrapper, dispatch, commit, getters, filter: wrapper.findComponent(NamespaceFilter)
    };
  };

  describe('the filter it renders', () => {
    it('offers all workspaces, a divider and each workspace, keyed apart from the all option', () => {
      const { filter } = mountSwitcher();

      expect(filter.props('filterOptions')).toStrictEqual([
        {
          id: 'all', kind: 'special', label: 'workspaceFilter.all'
        },
        {
          kind: 'divider', label: 'Divider', disabled: true
        },
        {
          id: 'ns://fleet-default', kind: 'namespace', label: 'fleet-default'
        },
        {
          id: 'ns://fleet-local', kind: 'namespace', label: 'fleet-local'
        },
        {
          id: 'ns://all', kind: 'namespace', label: 'all'
        },
      ]);
    });

    it('offers a selected workspace that is not among the known ones, so it is shown rather than all workspaces', () => {
      const { filter } = mountSwitcher({ selectedWorkspaces: ['team-a'] });

      expect(filter.props('filterOptions')).toContainEqual({
        id: 'ns://team-a', kind: 'namespace', label: 'team-a'
      });
      expect(filter.props('selected')).toStrictEqual(['ns://team-a']);
    });

    it('shows the workspaces in view, without letting them be changed, when no workspace is known', () => {
      const { filter } = mountSwitcher({
        selectedWorkspaces: [], fleetWorkspaceOptions: [], activeNamespaceCache: { 'fleet-default': true }
      });

      expect(filter.props('filterOptions')).toStrictEqual([{
        id: 'ns://fleet-default', kind: 'namespace', label: 'fleet-default'
      }]);
      expect(filter.props('selected')).toStrictEqual(['ns://fleet-default']);
      expect(filter.props('disabled')).toBe(true);
    });

    it.each([
      ['the selected workspaces', ['fleet-local', 'all'], ['ns://fleet-local', 'ns://all']],
      ['nothing when all workspaces are selected', [], []],
      ['nothing before the selection is restored', null, []],
    ])('selects %s', (_, selectedWorkspaces, expected) => {
      const { filter } = mountSwitcher({ selectedWorkspaces });

      expect(filter.props('selected')).toStrictEqual(expected);
    });

    it('says it filters workspaces and opens with w', () => {
      const { filter } = mountSwitcher();

      expect(filter.attributes('data-testid')).toBe('workspace-switcher');
      expect(filter.props('shortcut')).toBe('w');
      expect(filter.props('labelKeys')).toStrictEqual({
        menu:        'workspaceFilter.label',
        all:         'workspaceFilter.all',
        input:       'workspaceFilter.input',
        clear:       'workspaceFilter.button.clear',
        clearFilter: 'workspaceFilter.button.clearFilter',
      });
    });

    it.each([true, false])('passes disabled=%p on', (disabled) => {
      const { filter } = mountSwitcher({ disabled });

      expect(filter.props('disabled')).toBe(disabled);
    });
  });

  describe('when the user picks workspaces', () => {
    it('selects and saves them by name', () => {
      const {
        filter, commit, dispatch, getters
      } = mountSwitcher({ selectedWorkspaces: ['fleet-default'] });

      dispatch.mockClear();
      filter.vm.$emit('update:selected', ['ns://fleet-local', 'ns://all']);

      expect(commit).toHaveBeenCalledWith('updateWorkspace', { value: ['fleet-local', 'all'], getters });
      expect(dispatch).toHaveBeenCalledWith('prefs/set', { key: WORKSPACES, value: ['fleet-local', 'all'] });
    });

    it('selects and saves all workspaces as an empty selection', () => {
      const {
        filter, commit, dispatch, getters
      } = mountSwitcher({ selectedWorkspaces: ['fleet-default'] });

      filter.vm.$emit('update:selected', []);

      expect(commit).toHaveBeenCalledWith('updateWorkspace', { value: [], getters });
      expect(dispatch).toHaveBeenCalledWith('prefs/set', { key: WORKSPACES, value: [] });
    });
  });

  describe('correcting the selection without saving it', () => {
    it.each([
      ['keeps workspaces that exist', { selectedWorkspaces: ['fleet-local', 'fleet-default'] }, ['fleet-local', 'fleet-default']],
      ['keeps all workspaces', { selectedWorkspaces: [] }, []],
      ['drops a workspace that no longer exists', { selectedWorkspaces: ['removed', 'fleet-local'] }, ['fleet-local']],
      ['falls back to the default workspace when none is left', { selectedWorkspaces: ['removed'] }, ['fleet-default']],
      ['restores the saved selection', { savedWorkspaces: ['fleet-local'] }, ['fleet-local']],
      ['starts on the default workspace when nothing was saved', {}, ['fleet-default']],
      ['keeps the saved selection while no workspace is known', { fleetWorkspaceOptions: [], savedWorkspaces: ['fleet-local'] }, ['fleet-local']],
    ])('%s', (_, options, value) => {
      const { dispatch } = mountSwitcher(options);

      expect(dispatch).toHaveBeenCalledWith('setWorkspace', { value });
      expect(dispatch).not.toHaveBeenCalledWith('prefs/set', expect.anything());
    });

    it('corrects it again when the workspaces change', async() => {
      const { dispatch, getters } = mountSwitcher({ selectedWorkspaces: ['fleet-local'] });

      dispatch.mockClear();
      getters.fleetWorkspaceOptions = [{ label: 'fleet-default', value: 'fleet-default' }];
      await nextTick();

      expect(dispatch).toHaveBeenCalledWith('setWorkspace', { value: ['fleet-default'] });
      expect(dispatch).not.toHaveBeenCalledWith('prefs/set', expect.anything());
    });
  });
});
