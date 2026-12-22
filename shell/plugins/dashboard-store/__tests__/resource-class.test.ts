import jsyaml from 'js-yaml';
import Resource from '@shell/plugins/dashboard-store/resource-class.js';
import { resourceClassJunkObject } from '@shell/plugins/dashboard-store/__tests__/utils/store-mocks';
import { EVENT } from '@shell/config/types';
import { ActionLocation, ExtensionPoint, TABLE_ROW_ACTION_ID } from '@shell/core/types';
import { getApplicableExtensionEnhancements } from '@shell/core/plugin-helpers';
import { DEV, VIEW_IN_API } from '@shell/store/prefs';

jest.mock('@shell/config/version', () => ({ getVersionData: () => ({ Version: 'v2.13.0' }) }));
jest.mock('@shell/config/uiplugins', () => ({ parseRancherVersion: (v: string) => v }));
jest.mock('@shell/core/plugin-helpers', () => ({ getApplicableExtensionEnhancements: jest.fn(() => []) }));

describe('class: Resource', () => {
  describe('given custom resource keys', () => {
    const customResource = resourceClassJunkObject;

    it('should keep internal keys', () => {
      const resource = new Resource(customResource, {
        getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
        dispatch:    jest.fn(),
        rootGetters: { 'i18n/t': jest.fn() },
      });

      expect({ ...resource }).toStrictEqual(customResource);
    });

    describe('method: save', () => {
      it('should remove all the internal keys', async() => {
        const dispatch = jest.fn();
        const resource = new Resource(customResource, {
          getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
          dispatch,
          rootGetters: { 'i18n/t': jest.fn() },
        });

        const expectation = { type: customResource.type };

        await resource.save();

        const opt = {
          data:    expectation,
          headers: {
            accept:         'application/json',
            'content-type': 'application/json',
          },
          method: 'post',
          url:    undefined,
        };

        // Data sent should have been cleaned
        expect(dispatch).toHaveBeenCalledWith('request', { opt, type: customResource.type });

        // Original workload model should remain unchanged
        expect({ ...resource }).toStrictEqual(customResource);
      });
    });
  });

  describe('method: _saveYaml', () => {
    let mockStore: any;
    let resourceInstance: any;

    beforeEach(() => {
      mockStore = {
        dispatch: jest.fn((action, payload) => {
          if (action.endsWith('/cleanForDiff')) {
            return Promise.resolve(payload);
          }

          return Promise.resolve();
        }),
        rootGetters: {
          currentStore:     jest.fn(() => 'testStore'),
          'testStore/byId': jest.fn((type, id) => {
            if (type === 'testType' && id === 'test-id-conflict-unresolved') {
              return {
                id:       'test-id-conflict-unresolved',
                type:     'testType',
                metadata: {
                  namespace: 'aaa', resourceVersion: 2, name: 'test-id-conflict-unresolved'
                },
                spec: { replicas: 5 },
              };
            }
            if (type === 'testType' && id === 'test-id-auto-resolve') {
              return {
                id:       'test-id-auto-resolve',
                type:     'testType',
                metadata: {
                  namespace: 'aaa', resourceVersion: 2, name: 'test-id-auto-resolve', owner: 'admin'
                },
                spec: { replicas: 3, labels: { env: 'dev' } },
              };
            }
            if (id) {
              return {
                id,
                type,
                metadata: {
                  namespace: 'aaa', resourceVersion: '5', name: id
                },
              };
            }

            return null;
          }),
        },
        getters: {
          'i18n/t':         jest.fn((key, params) => ` ${ key } - ${ JSON.stringify(params) }`),
          currentStore:     jest.fn(() => 'testStore'),
          'testStore/byId': jest.fn((type, id) => {
            if (id) {
              return {
                id,
                type,
              };
            }

            return null;
          }),
          schemaFor: jest.fn((type) => {
            if (type === 'testType' || type === 'namespaced-type') {
              return { attributes: { namespaced: true } };
            }

            return null;
          }),
        },
      };

      resourceInstance = new Resource({
        id:   'default-id',
        type: 'default-type',
      }, mockStore);

      jest.spyOn(resourceInstance, 'followLink').mockImplementation();
    });

    it('should successfully perform a PUT operation and dispatch load', async() => {
      const initialYaml = jsyaml.dump({
        metadata: {
          namespace: 'aaa', name: 'my-resource', resourceVersion: 1
        },
        spec: { replicas: 3 }
      });
      const updatedYaml = jsyaml.dump({
        metadata: {
          namespace: 'aaa', name: 'my-resource', resourceVersion: 1
        },
      });
      const expectedResponseData = {
        id:       'test-id',
        type:     'testType',
        metadata: {
          namespace: 'aaa', name: 'my-resource', resourceVersion: 3
        },
      };

      resourceInstance.followLink.mockResolvedValueOnce(expectedResponseData);

      await resourceInstance._saveYaml(updatedYaml, initialYaml);

      expect(resourceInstance.followLink).toHaveBeenCalledTimes(1);
      expect(resourceInstance.followLink).toHaveBeenCalledWith('update', {
        method:  'PUT',
        headers: {
          'content-type': 'application/yaml',
          accept:         'application/json',
        },
        data: updatedYaml
      });

      expect(mockStore.dispatch).toHaveBeenCalledWith('load', {
        data:     expectedResponseData,
        existing: undefined
      });
    });

    it('should restore metadata.resourceVersion on update when the edit YAML omits it', async() => {
      // While editing, server-managed metadata (incl. resourceVersion) is hidden from the YAML. It must
      // be restored before saving or a norman-managed resource rejects the update with a 500
      // ("metadata.resourceVersion is required for update"). uid/generation/etc. are NOT restored (the
      // server ignores/repopulates them).
      const instance = new Resource({
        id:       'default-id',
        type:     'default-type',
        metadata: {
          namespace: 'aaa', name: 'my-resource', resourceVersion: 42
        },
      }, mockStore);

      jest.spyOn(instance, 'followLink').mockResolvedValueOnce({ id: 'test-id', type: 'testType' });

      // The stripped edit YAML has NO resourceVersion (it was hidden while editing).
      const strippedYaml = jsyaml.dump({
        metadata: { namespace: 'aaa', name: 'my-resource' },
        spec:     { replicas: 3 },
      });

      await instance._saveYaml(strippedYaml);

      expect(instance.followLink).toHaveBeenCalledTimes(1);
      // The PUT payload must carry the restored resourceVersion (jsyaml.dump renders it as `resourceVersion: 42`).
      expect(instance.followLink).toHaveBeenCalledWith('update', expect.objectContaining({
        method: 'PUT',
        data:   expect.stringContaining('resourceVersion: 42'),
      }));
    });

    it('should resolve 409 conflict automatically and re-save if no actual conflicts', async() => {
      resourceInstance.id = 'test-id-auto-resolve';
      resourceInstance.type = 'testType';

      const initialYamlAutoResolve = jsyaml.dump({ metadata: { name: 'test-id-auto-resolve', resourceVersion: 1 } });
      const userYamlAutoResolve = jsyaml.dump({
        metadata: {
          namespace: 'aaa', name: 'test-id-auto-resolve', resourceVersion: 1
        },
      });

      resourceInstance.followLink.mockRejectedValueOnce({
        status:   409,
        response: { text: () => Promise.resolve('Conflict: Resource changed in background') }
      });

      const finalExpectedResponseAutoResolve = {
        id:       'test-id-auto-resolve',
        type:     'testType',
        metadata: {
          namespace: 'aaa', name: 'test-id-auto-resolve', resourceVersion: 'final-v3', owner: 'admin'
        },
      };

      resourceInstance.followLink.mockResolvedValueOnce(finalExpectedResponseAutoResolve);

      await resourceInstance._saveYaml(userYamlAutoResolve, initialYamlAutoResolve);

      expect(resourceInstance.followLink).toHaveBeenCalledTimes(2);

      expect(resourceInstance.followLink).toHaveBeenCalledWith('update', {
        method:  'PUT',
        headers: expect.any(Object),
        data:    userYamlAutoResolve
      });

      expect(mockStore.dispatch).toHaveBeenCalledWith('load', {
        data:     finalExpectedResponseAutoResolve,
        existing: undefined
      });
    });

    it('should throw error on 409 conflict if handleConflict returns errors', async() => {
      resourceInstance.id = 'test-id-conflict-unresolved';
      resourceInstance.type = 'testType';

      const initialYaml = jsyaml.dump({
        metadata: {
          namespace: 'aaa', name: 'test-id-conflict-unresolved', resourceVersion: 1
        },
      });
      const userYaml = jsyaml.dump({
        metadata: {
          namespace: 'aaa', name: 'test-id-conflict-unresolved', resourceVersion: 1
        },
        spec: { replicas: 4 }
      });

      resourceInstance.followLink.mockRejectedValueOnce({
        _status:  409,
        response: { text: () => Promise.resolve('Conflict: Replicas changed') }
      });

      await expect(resourceInstance._saveYaml(userYaml, initialYaml)).rejects.toBeDefined();

      expect(resourceInstance.followLink).toHaveBeenCalledTimes(1);
      expect(mockStore.dispatch).not.toHaveBeenCalledWith('load', expect.any(Object));
    });
  });

  describe('getter: resourceConditions', () => {
    it('should return empty array when status.conditions is undefined', () => {
      const resource = new Resource({ type: 'test' }, {
        getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
        dispatch:    jest.fn(),
        rootGetters: { 'i18n/t': jest.fn() },
      });

      expect(resource.resourceConditions).toStrictEqual([]);
    });

    it('should return empty array when status is undefined', () => {
      const resource = new Resource({ type: 'test', status: {} }, {
        getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
        dispatch:    jest.fn(),
        rootGetters: { 'i18n/t': jest.fn() },
      });

      expect(resource.resourceConditions).toStrictEqual([]);
    });

    it('should map conditions correctly', () => {
      const resource = new Resource({
        type:   'test',
        status: {
          conditions: [
            {
              type: 'Ready', status: 'True', message: 'Resource is ready', lastTransitionTime: '2024-01-01T00:00:00Z'
            },
          ]
        }
      }, {
        getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
        dispatch:    jest.fn(),
        rootGetters: { 'i18n/t': jest.fn() },
      });

      const conditions = resource.resourceConditions;

      expect(conditions).toHaveLength(1);
      expect(conditions[0].condition).toBe('Ready');
      expect(conditions[0].status).toBe('True');
      expect(conditions[0].message).toBe('Resource is ready');
      expect(conditions[0].stateSimpleColor).toBe('disabled');
      expect(conditions[0].time).toBe('2024-01-01T00:00:00Z');
    });

    it('should set error color when condition has error', () => {
      const resource = new Resource({
        type:   'test',
        status: {
          conditions: [
            {
              type: 'Ready', status: 'False', error: true, message: 'Something failed'
            },
          ]
        }
      }, {
        getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
        dispatch:    jest.fn(),
        rootGetters: { 'i18n/t': jest.fn() },
      });

      const conditions = resource.resourceConditions;

      expect(conditions[0].stateSimpleColor).toBe('error');
      expect(conditions[0].error).toBe(true);
    });

    it('should prepend reason to message when present', () => {
      const resource = new Resource({
        type:   'test',
        status: {
          conditions: [
            {
              type: 'Ready', status: 'False', reason: 'MinimumReplicasUnavailable', message: 'Deployment does not have minimum availability.'
            },
          ]
        }
      }, {
        getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
        dispatch:    jest.fn(),
        rootGetters: { 'i18n/t': jest.fn() },
      });

      const conditions = resource.resourceConditions;

      expect(conditions[0].message).toBe('[MinimumReplicasUnavailable] Deployment does not have minimum availability.');
    });

    it('should use Unknown for missing type and status', () => {
      const resource = new Resource({
        type:   'test',
        status: {
          conditions: [
            { message: 'Some message' },
          ]
        }
      }, {
        getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
        dispatch:    jest.fn(),
        rootGetters: { 'i18n/t': jest.fn() },
      });

      const conditions = resource.resourceConditions;

      expect(conditions[0].condition).toBe('Unknown');
      expect(conditions[0].status).toBe('Unknown');
    });

    it('should prioritize time fields correctly', () => {
      const resource = new Resource({
        type:   'test',
        status: {
          conditions: [
            {
              type: 'Test', lastProbeTime: 'probe-time', lastUpdateTime: 'update-time', lastTransitionTime: 'transition-time'
            },
          ]
        }
      }, {
        getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
        dispatch:    jest.fn(),
        rootGetters: { 'i18n/t': jest.fn() },
      });

      const conditions = resource.resourceConditions;

      expect(conditions[0].time).toBe('probe-time');
    });
  });

  describe('condition helpers', () => {
    const ctx = {
      getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
      dispatch:    jest.fn(),
      rootGetters: { 'i18n/t': jest.fn() },
    };

    function withConditions(conditions?: any[]) {
      return new Resource({ type: 'test', status: conditions ? { conditions } : {} }, ctx);
    }

    describe('method: condition', () => {
      it('should return the matching condition entry', () => {
        const ready = { type: 'Ready', status: 'True' };

        expect(withConditions([ready]).condition('Ready')).toStrictEqual(ready);
      });

      it('should return undefined when the condition is absent', () => {
        expect(withConditions([{ type: 'Ready', status: 'True' }]).condition('Missing')).toBeUndefined();
      });

      it('should return undefined when status.conditions is missing', () => {
        expect(withConditions().condition('Ready')).toBeUndefined();
      });
    });

    describe('method: hasCondition', () => {
      it('should be true when the condition exists regardless of status', () => {
        expect(withConditions([{ type: 'Ready', status: 'False' }]).hasCondition('Ready')).toBe(true);
      });

      it('should be false when the condition is absent', () => {
        expect(withConditions([{ type: 'Ready', status: 'True' }]).hasCondition('Missing')).toBe(false);
      });

      it('should be false when status.conditions is missing', () => {
        expect(withConditions().hasCondition('Ready')).toBe(false);
      });
    });

    describe('method: isCondition', () => {
      it('should default to matching a True status', () => {
        expect(withConditions([{ type: 'Ready', status: 'True' }]).isCondition('Ready')).toBe(true);
      });

      it('should be false when the status does not match', () => {
        expect(withConditions([{ type: 'Ready', status: 'False' }]).isCondition('Ready')).toBe(false);
      });

      it('should match a requested status case-insensitively', () => {
        expect(withConditions([{ type: 'Ready', status: 'True' }]).isCondition('Ready', 'true')).toBe(true);
      });

      it('should match an explicit non-True status', () => {
        expect(withConditions([{ type: 'Ready', status: 'False' }]).isCondition('Ready', 'False')).toBe(true);
      });

      it('should be false when the condition is absent', () => {
        expect(withConditions([{ type: 'Ready', status: 'True' }]).isCondition('Missing')).toBe(false);
      });

      it('should be false when status.conditions is missing', () => {
        expect(withConditions().isCondition('Ready')).toBe(false);
      });
    });
  });

  describe('getter: resourceEvents', () => {
    it('should return events from the store', () => {
      const mockEvents = [{ type: 'Normal', reason: 'Test' }];
      const resource = new Resource({ type: 'test' }, {
        getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
        dispatch:    jest.fn(),
        rootGetters: { 'i18n/t': jest.fn(), 'cluster/all': (type: string) => (type === EVENT ? mockEvents : []) },
      });

      expect(resource.resourceEvents).toStrictEqual(mockEvents);
    });
  });

  describe('getter: cards', () => {
    it('should return an array containing the insight card', () => {
      const resource = new Resource({ type: 'test' }, {
        getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
        dispatch:    jest.fn(),
        rootGetters: {
          'i18n/t':      (key: string) => key,
          'cluster/all': () => []
        },
      });

      const cards = resource.cards;

      expect(cards).toHaveLength(0);
    });

    it('should include the resources card when relationships exist', () => {
      const resource = new Resource({
        type:     'test',
        metadata: {
          relationships: [
            {
              rel: 'uses', toType: 'svc', toId: 'a'
            },
            {
              rel: 'uses', fromType: 'pod', fromId: 'b'
            },
          ]
        }
      }, {
        getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
        dispatch:    jest.fn(),
        rootGetters: {
          'i18n/t':      (key: string) => key,
          'cluster/all': () => []
        },
      });

      const cards = resource.cards;

      expect(cards).toHaveLength(1);
      expect(cards[0]?.props?.title).toBe('component.resource.detail.card.resourcesCard.title');
    });
  });

  describe('getter: resourcesCard', () => {
    it('should return null when there are no relationships', () => {
      const resource = new Resource({ type: 'test' }, {
        getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
        dispatch:    jest.fn(),
        rootGetters: { 'i18n/t': (key: string) => key },
      });

      expect(resource.resourcesCard).toBeNull();
    });

    it('should return rows for both referredToBy and refersTo when relationships exist in both directions', () => {
      const resource = new Resource({
        type:     'test',
        metadata: {
          relationships: [
            {
              rel: 'owner', fromType: 'rs', fromId: 'r-1'
            },
            {
              rel: 'uses', toType: 'svc', toId: 's-1'
            },
            {
              rel: 'uses', toType: 'svc', toId: 's-2'
            },
          ]
        }
      }, {
        getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
        dispatch:    jest.fn(),
        rootGetters: { 'i18n/t': (key: string) => key },
      });

      const rows = resource.resourcesCardRows;

      expect(rows).toHaveLength(2);
      expect(rows[0].label).toBe('component.resource.detail.card.resourcesCard.rows.referredToBy');
      expect(rows[0].counts?.[0].count).toBe(1);
      expect(rows[1].label).toBe('component.resource.detail.card.resourcesCard.rows.refersTo');
      expect(rows[1].counts?.[0].count).toBe(2);
    });

    it('should omit a direction with no relationships', () => {
      const resource = new Resource({
        type:     'test',
        metadata: {
          relationships: [
            {
              rel: 'uses', toType: 'svc', toId: 's-1'
            },
          ]
        }
      }, {
        getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
        dispatch:    jest.fn(),
        rootGetters: { 'i18n/t': (key: string) => key },
      });

      const rows = resource.resourcesCardRows;

      expect(rows).toHaveLength(1);
      expect(rows[0].label).toBe('component.resource.detail.card.resourcesCard.rows.refersTo');
    });
  });

  describe('getter: insightCardProps', () => {
    it('should return props with title and rows', () => {
      const resource = new Resource({
        type:   'test',
        status: {
          conditions: [
            { type: 'Ready', status: 'True' }
          ]
        }
      }, {
        getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
        dispatch:    jest.fn(),
        rootGetters: {
          'i18n/t':      (key: string) => key,
          'cluster/all': () => []
        },
      });

      const props = resource.insightCardProps;

      expect(props.title).toBe('component.resource.detail.card.insightsCard.title');
      expect(props.rows).toHaveLength(2);
      expect(props.rows[0].label).toBe('component.resource.detail.card.insightsCard.rows.conditions');
      expect(props.rows[1].label).toBe('component.resource.detail.card.insightsCard.rows.events');
    });
  });

  describe('getter: _glance', () => {
    it('should not throw when currentCluster or currentProduct is undefined', () => {
      const resource = new Resource({
        type:     'test',
        metadata: { creationTimestamp: '2024-01-01T00:00:00Z', namespace: 'default' }
      }, {
        getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
        dispatch:    jest.fn(),
        rootState:   { $extension: { getPlugins: () => ({}) } },
        rootGetters: {
          'i18n/t':            (key: string) => key,
          currentCluster:      undefined,
          currentProduct:      undefined,
          'type-map/labelFor': () => 'Test',
        },
      });

      expect(() => resource._glance).not.toThrow();

      const glance = resource._glance;
      const namespaceItem = glance.find((item: any) => item.name === 'namespace');

      expect(namespaceItem!.formatter).toBeUndefined();
      expect(namespaceItem!.formatterOpts!.to).toBeNull();
    });

    const glanceResource = (data: any, rootGetters: any = {}) => new Resource({
      type: 'test', metadata: { creationTimestamp: '2024-01-01T00:00:00Z', ...data.metadata }, ...data
    }, {
      getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
      dispatch:    jest.fn(),
      rootState:   { $extension: { getPlugins: () => ({}) } },
      rootGetters: {
        'i18n/t':            (key: string) => key,
        'type-map/labelFor': () => 'Test',
        productId:           'explorer',
        clusterId:           'local',
        currentStore:        () => 'cluster',
        'cluster/canList':   () => true,
        ...rootGetters,
      },
    });

    const glanceRow = (resource: any, name: string) => resource._glance.find((item: any) => item.name === name);

    describe('namespace row', () => {
      it('should show only the namespace, linked to its detail page', () => {
        const row = glanceRow(glanceResource({ metadata: { namespace: 'popover-demo', name: 'frontend' } }), 'namespace');

        expect({
          formatter: row.formatter, to: row.formatterOpts.to, content: row.content
        }).toStrictEqual({
          formatter: 'Link',
          to:        {
            name:   'c-cluster-product-resource-id',
            params: {
              cluster: 'local', product: 'explorer', resource: 'namespace', id: 'popover-demo'
            }
          },
          content: 'popover-demo'
        });
      });

      it('should link to the location the resource gives for its namespace', () => {
        const resource = glanceResource({ metadata: { namespace: 'fleet-default' } });

        Object.defineProperty(resource, 'namespaceLocation', { get: () => ({ name: 'custom' }) });

        expect(glanceRow(resource, 'namespace').formatterOpts.to).toStrictEqual({ name: 'custom' });
      });

      it('should not show the namespace row when the resource is not namespaced', () => {
        expect(glanceRow(glanceResource({ metadata: {} }), 'namespace')).toBeUndefined();
      });

      it.each([
        ['the user cannot list namespaces', { namespace: 'ns' }, { 'cluster/canList': () => false }],
        ['the product hides the namespace location', { namespace: 'ns' }, { currentProduct: { hideNamespaceLocation: true } }],
      ])('should not link the namespace when %s', (_: string, metadata: any, rootGetters: any) => {
        const row = glanceRow(glanceResource({ metadata }, rootGetters), 'namespace');

        expect([row.formatter, row.formatterOpts.to]).toStrictEqual([undefined, null]);
      });

      it('should not link the namespace when the resource says it is in a cluster the user cannot reach', () => {
        const resource = glanceResource({ metadata: { namespace: 'ns' } });

        Object.defineProperty(resource, 'namespaceLocation', { get: () => null });

        expect(glanceRow(resource, 'namespace').formatter).toBeUndefined();
      });
    });

    describe('state row', () => {
      // The base class has no state getter, the steve one reads it from metadata.state.name
      const stateRow = (state: any) => glanceRow(glanceResource({ state: state.name, metadata: { state } }), 'state').formatterOpts.row;

      // e.g. a pod whose container keeps exiting with an error
      it('should show an error state that steve marks as transitioning in the error colour', () => {
        expect(stateRow({
          name: 'error', error: false, transitioning: true
        })).toStrictEqual({ stateDisplay: 'Error', stateBackground: 'bg-error' });
      });

      it.each([
        ['a transitioning state that is not an error', { name: 'updating', transitioning: true }, 'Updating', 'bg-info'],
        ['a state that is not transitioning', { name: 'running' }, 'Running', 'bg-success'],
        ['an error state that steve marks as an error', { name: 'running', error: true }, 'Running', 'bg-error'],
      ])('should show %s in its usual colour', (_, state, stateDisplay, stateBackground) => {
        expect(stateRow(state)).toStrictEqual({ stateDisplay, stateBackground });
      });
    });
  });

  describe('getter: detailPageAdditionalActions', () => {
    it('should return undefined by default', () => {
      const resource = new Resource({ type: 'test-type' }, {
        getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
        dispatch:    jest.fn(),
        rootGetters: { 'i18n/t': jest.fn() },
      });

      expect(resource.detailPageAdditionalActions).toBeUndefined();
    });

    it('should allow subclasses to override and return button props array', () => {
      class CustomResource extends Resource {
        get detailPageAdditionalActions() {
          return [
            {
              label: 'Action 1', variant: 'secondary', onClick: () => {}
            },
            {
              label: 'Action 2', variant: 'primary', onClick: () => {}
            }
          ];
        }
      }

      const resource = new CustomResource({ type: 'test-type' }, {
        getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
        dispatch:    jest.fn(),
        rootGetters: { 'i18n/t': jest.fn() },
      });

      const actions = resource.detailPageAdditionalActions;

      expect(Array.isArray(actions)).toBe(true);
      expect(actions).toHaveLength(2);
      expect(actions[0].label).toBe('Action 1');
      expect(actions[0].variant).toBe('secondary');
      expect(actions[1].label).toBe('Action 2');
      expect(actions[1].variant).toBe('primary');
    });
  });

  describe('exporting', () => {
    const table = { headers: [{ name: 'name' }], rows: [{}] };

    const exportable = () => {
      const commit = jest.fn();
      const resource = new Resource({ type: 'test' }, {
        commit,
        getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
        rootGetters: { 'i18n/t': (key: string) => key, 'features/get': () => true },
      });

      return { resource, commit };
    };

    it.each([
      ['a resource', (resource: Resource) => resource.download(table), 1],
      ['a selection', (resource: Resource) => resource.downloadBulk([resource, resource], table), 2],
    ])('should open the export of %s with the table it was picked in', async(_, run, count) => {
      const { resource, commit } = exportable();

      await run(resource);

      const [mutation, { componentProps }] = commit.mock.calls[0];

      expect(mutation).toBe('modal/openModal');
      expect(componentProps).toStrictEqual({
        count, isSelection: true, table
      });
    });
  });

  describe('getter: _availableActions', () => {
    function createResource(links: Record<string, string>, overrides: Record<string, any> = {}) {
      const resource = new Resource({
        type: 'test-type',
        links,
        ...overrides,
      }, {
        getters: {
          schemaFor: () => ({
            linkFor:           jest.fn(),
            resourceMethods:   [],
            collectionMethods: [],
          }),
        },
        dispatch:    jest.fn(),
        rootState:   { $extension: { getPlugins: () => ({}) } },
        rootGetters: {
          'i18n/t':                 (key: string) => key,
          'type-map/hasCustomEdit': () => false,
          'type-map/optionsFor':    () => ({
            isEditable: false, isRemovable: true, isCreatable: false
          }),
          'prefs/get':    () => false,
          currentCluster: undefined,
          currentProduct: undefined,
          ...overrides.rootGetters,
        },
      });

      jest.spyOn(resource, 'currentRouter').mockReturnValue({ currentRoute: { value: {} } } as any);

      return resource;
    }

    function findAction(actions: any[], actionName: string) {
      return actions.find((a: any) => a.action === actionName);
    }

    it('should have the export ask for the table it is picked in', () => {
      const action = findAction(createResource({ view: '/api/v1/test' })._availableActions, 'download');

      expect([action.bulkAction, action.passTable]).toStrictEqual(['downloadBulk', true]);
    });

    it('should hide "View YAML" when "Show Configuration" is enabled and resource cannot edit YAML', () => {
      const resource = createResource({ view: '/api/v1/test' });

      const actions = resource._availableActions;
      const viewYaml = findAction(actions, 'goToViewYaml');
      const showConfig = findAction(actions, 'showConfiguration');

      expect(showConfig.enabled).toBe(true);
      expect(viewYaml.enabled).toBe(false);
    });

    it('should show "Edit YAML" even when "Show Configuration" is enabled', () => {
      const resource = createResource(
        { view: '/api/v1/test', update: '/api/v1/test' },
        {
          rootGetters: {
            'type-map/optionsFor': () => ({
              isEditable: true, isRemovable: true, isCreatable: false
            })
          }
        },
      );

      const actions = resource._availableActions;
      const editYaml = findAction(actions, 'goToEditYaml');
      const showConfig = findAction(actions, 'showConfiguration');

      expect(showConfig.enabled).toBe(true);
      expect(editYaml.enabled).toBe(true);
    });

    it('should show "View YAML" when "Show Configuration" is not enabled', () => {
      const resource = createResource(
        { view: '/api/v1/test' },
        { disableResourceDetailDrawer: true },
      );

      const actions = resource._availableActions;
      const viewYaml = findAction(actions, 'goToViewYaml');
      const showConfig = findAction(actions, 'showConfiguration');

      expect(showConfig.enabled).toBe(false);
      expect(viewYaml.enabled).toBe(true);
    });

    it('should hide "View Config" when "Show Configuration" is enabled and resource cannot be updated', () => {
      const resource = createResource(
        { view: '/api/v1/test' },
        { rootGetters: { 'type-map/hasCustomEdit': () => true } },
      );

      const actions = resource._availableActions;
      const viewConfig = findAction(actions, 'goToViewConfig');
      const showConfig = findAction(actions, 'showConfiguration');

      expect(showConfig.enabled).toBe(true);
      expect(viewConfig.enabled).toBe(false);
    });

    it('should show "Edit Config" even when "Show Configuration" is enabled', () => {
      const resource = createResource(
        { view: '/api/v1/test', update: '/api/v1/test' },
        {
          rootGetters: {
            'type-map/hasCustomEdit': () => true,
            'type-map/optionsFor':    () => ({
              isEditable: true, isRemovable: true, isCreatable: false
            }),
          },
        },
      );

      const actions = resource._availableActions;
      const editConfig = findAction(actions, 'goToEdit');
      const showConfig = findAction(actions, 'showConfiguration');

      expect(showConfig.enabled).toBe(true);
      expect(editConfig.enabled).toBe(true);
    });

    it('should show "View Config" when "Show Configuration" is not enabled', () => {
      const resource = createResource(
        { view: '/api/v1/test' },
        {
          disableResourceDetailDrawer: true,
          rootGetters:                 { 'type-map/hasCustomEdit': () => true },
        },
      );

      const actions = resource._availableActions;
      const viewConfig = findAction(actions, 'goToViewConfig');
      const showConfig = findAction(actions, 'showConfiguration');

      expect(showConfig.enabled).toBe(false);
      expect(viewConfig.enabled).toBe(true);
    });
  });

  describe('extension table actions', () => {
    const applicable = getApplicableExtensionEnhancements as jest.Mock;

    /** `prefs` answers the `prefs/get` getter: the value for a key, or a throw for one that isn't there */
    function createResource(prefs: (key: string) => unknown = () => false, links: Record<string, string> = { self: '/v1/test' }) {
      const route = { name: 'a-route' };
      const resource = new Resource({ type: 'test-type', links }, {
        getters: {
          schemaFor: () => ({
            linkFor: jest.fn(), resourceMethods: [], collectionMethods: []
          })
        },
        dispatch:    jest.fn(),
        rootState:   { $extension: { getPlugins: () => ({}) } },
        rootGetters: {
          'i18n/t':                 (key: string) => key,
          'type-map/hasCustomEdit': () => false,
          'type-map/optionsFor':    () => ({
            isEditable: false, isRemovable: true, isCreatable: false
          }),
          'prefs/get': prefs,
        },
      });

      jest.spyOn(resource, 'currentRouter').mockReturnValue({ currentRoute: { value: route } } as any);

      return { resource, route };
    }

    const viewInApiAction = (overrides: Record<string, unknown> = {}) => ({
      id: TABLE_ROW_ACTION_ID.VIEW_IN_API, label: 'View in API', invoke: jest.fn(), ...overrides
    });

    beforeEach(() => {
      applicable.mockReset();
      applicable.mockReturnValue([]);
    });

    it('should add nothing when no extension has an action for it', () => {
      expect(createResource().resource.extensionTableActions).toStrictEqual([]);
    });

    it('should put the extensions\' actions after a divider, as copies', () => {
      const action = { id: 'one', label: 'One' };

      applicable.mockReturnValue([action]);

      const actions = createResource().resource.extensionTableActions;

      expect(actions).toStrictEqual([{ divider: true }, {
        id: 'one', label: 'One', enabled: true
      }]);
      expect(actions[1]).not.toBe(action);
    });

    it('should ask for the actions of the table row, on the current route, for this resource', () => {
      const { resource, route } = createResource();

      resource.extensionTableActions; // eslint-disable-line no-unused-expressions

      expect(applicable).toHaveBeenCalledWith(resource.$rootState, ExtensionPoint.ACTION, ActionLocation.TABLE, route, resource);
    });

    it.each([
      ['not set', undefined, true],
      ['true', true, true],
      ['false', false, false],
    ])('should keep an `enabled` that is %s as %s', (_, enabled, expected) => {
      const action = { id: 'one', enabled };

      applicable.mockReturnValue([action]);

      expect(createResource().resource.extensionTableActions[1].enabled).toBe(expected);
      expect(action.enabled).toBe(enabled);
    });

    it('should ask an `enabled` function about this resource each time it is read, without changing the extension\'s action', () => {
      const enabled = jest.fn().mockReturnValueOnce(true).mockReturnValueOnce(false);
      const action = { id: 'one', enabled };
      const { resource } = createResource();

      applicable.mockReturnValue([action]);

      const copy = resource.extensionTableActions[1];

      expect(enabled).not.toHaveBeenCalled();
      expect([copy.enabled, copy.enabled]).toStrictEqual([true, false]);
      expect(enabled).toHaveBeenCalledWith(resource);
      expect(action.enabled).toBe(enabled);
    });

    it('should warn about, and drop, an `enabled` of any other type', () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      const action = { id: 'one', enabled: 'yes' };

      applicable.mockReturnValue([action]);

      const copy = createResource().resource.extensionTableActions[1];

      expect(warn).toHaveBeenCalledWith(expect.stringContaining('Unsupported \'enabled\' property type'));
      expect('enabled' in copy).toBe(false);
      expect(action.enabled).toBe('yes');
      warn.mockRestore();
    });

    it('should list no View in API action of its own, and end with the extensions\' actions after Delete', () => {
      applicable.mockReturnValue([{ id: 'one' }]);

      const actions = createResource().resource._availableActions;
      const removeAt = actions.findIndex((a: any) => a.action === 'promptRemove');

      expect(actions.some((a: any) => a.action === 'viewInApi')).toBe(false);
      expect(actions.slice(removeAt + 1)).toStrictEqual([{ divider: true }, { id: 'one', enabled: true }]);
    });

    describe('getter: canViewInApi', () => {
      const prefs = (view: unknown) => (key: string) => (key === VIEW_IN_API ? view : false);

      it.each([
        ['it is all there', true, { self: '/v1/test' }, [viewInApiAction()], true],
        ['the preference is off', false, { self: '/v1/test' }, [viewInApiAction()], false],
        ['there is no self link', true, {}, [viewInApiAction()], false],
        ['no extension provides the action', true, { self: '/v1/test' }, [{ id: 'other' }], false],
        ['no extension has an action at all', true, { self: '/v1/test' }, [], false],
      ])('should say whether it can when %s', (_, pref, links, actions, expected) => {
        applicable.mockReturnValue(actions);

        expect(createResource(prefs(pref), links).resource.canViewInApi).toBe(expected);
      });

      it.each([
        ['on', true],
        ['off', false],
      ])('should read the dev preference when the View in API one can\'t be read, and it is %s', (_, dev) => {
        applicable.mockReturnValue([viewInApiAction()]);

        const getPref = (key: string) => {
          if (key === VIEW_IN_API) {
            throw new Error('no such preference');
          }

          return key === DEV ? dev : undefined;
        };

        expect(createResource(getPref).resource.canViewInApi).toBe(dev);
      });

      it('should not read the action\'s `enabled`, which asks this', () => {
        const enabled = jest.fn();

        applicable.mockReturnValue([viewInApiAction({ enabled })]);

        expect(createResource(prefs(true)).resource.canViewInApi).toBe(true);
        expect(enabled).not.toHaveBeenCalled();
      });
    });

    describe('method: viewInApi', () => {
      let open: jest.SpyInstance;

      beforeEach(() => {
        open = jest.spyOn(window, 'open').mockImplementation(() => null);
      });

      afterEach(() => open.mockRestore());

      it('should run the extension\'s action with this resource, when it is enabled', () => {
        const action = viewInApiAction({ enabled: true });
        const { resource } = createResource();

        applicable.mockReturnValue([action]);
        resource.viewInApi();

        expect(action.invoke).toHaveBeenCalledWith({ action: expect.objectContaining({ id: TABLE_ROW_ACTION_ID.VIEW_IN_API }) }, [resource]);
        expect(open).not.toHaveBeenCalled();
      });

      it('should run nothing when the action is disabled', () => {
        const action = viewInApiAction({ enabled: () => false });

        applicable.mockReturnValue([action]);
        createResource().resource.viewInApi();

        expect(action.invoke).not.toHaveBeenCalled();
      });

      it('should do nothing, and not open a window, when no extension provides the action', () => {
        const other = { id: 'other', invoke: jest.fn() };

        applicable.mockReturnValue([other]);
        createResource().resource.viewInApi();

        expect(other.invoke).not.toHaveBeenCalled();
        expect(open).not.toHaveBeenCalled();
      });
    });
  });

  describe('method: showConfiguration', () => {
    function createResource() {
      const commit = jest.fn();
      const resource = new Resource({ type: 'test-type' }, {
        commit,
        getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
        dispatch:    jest.fn(),
        rootGetters: { 'i18n/t': (key: string) => key },
      });

      return { resource, commit };
    }

    it('should open the resource detail drawer in the slide-in and leave closing to it', () => {
      const commit = jest.fn();
      const resource = new Resource({ type: 'test' }, {
        commit, getters: { schemaFor: jest.fn() }, rootGetters: { 'i18n/t': jest.fn() }
      });

      resource.showConfiguration('.trigger', 'yaml-tab');

      expect(commit).toHaveBeenCalledWith('slideInPanel/open', {
        component:      expect.anything(),
        componentProps: {
          resource,
          width:               'wide',
          height:              'full',
          closeOnRouteChange:  ['name', 'params', 'query'],
          triggerFocusTrap:    true,
          returnFocusSelector: '.trigger',
          defaultTab:          'yaml-tab',
        }
      }, { root: true });
    });

    it('should load the drawer on demand rather than bundling it up front', () => {
      const { resource, commit } = createResource();

      resource.showConfiguration('#return-here', 'yaml');

      const { component } = commit.mock.calls[0][1];

      // An async wrapper that has not resolved: the drawer - and the editor, diff viewer and
      // highlighter behind it - is only fetched once the panel renders it
      expect(typeof component.__asyncLoader).toBe('function');
      expect(component.__asyncResolved).toBeUndefined();
    });

    it('should reuse one component definition across opens, so re-opening does not remount', () => {
      const first = createResource();
      const second = createResource();

      first.resource.showConfiguration('#first', 'yaml');
      second.resource.showConfiguration('#second', 'config');

      expect(first.commit.mock.calls[0][1].component).toBe(second.commit.mock.calls[0][1].component);
    });
  });

  describe('method: dryRunCreate', () => {
    const collectionUrl = '/v1/test.resources';

    it('should dispatch a request with dryRun=All query param', async() => {
      const dispatch = jest.fn().mockResolvedValue({});
      const resource = new Resource({
        type:     'test.resource',
        metadata: {
          name:      'my-resource',
          namespace: 'my-ns',
        },
      }, {
        getters: {
          schemaFor: () => ({
            linkFor:    (link: string) => (link === 'collection' ? collectionUrl : ''),
            attributes: { namespaced: true },
          })
        },
        dispatch,
        rootGetters: { 'i18n/t': jest.fn() },
      });

      await resource.dryRunCreate();

      expect(dispatch).toHaveBeenCalledWith('request', {
        opt: expect.objectContaining({
          method: 'post',
          url:    `${ collectionUrl }/my-ns?dryRun=All`,
        }),
        type: 'test.resource'
      });
    });

    it('should use provided data instead of resource state when given', async() => {
      const dispatch = jest.fn().mockResolvedValue({});
      const resource = new Resource({
        type:     'test.resource',
        metadata: { name: 'original', namespace: 'ns' },
      }, {
        getters: {
          schemaFor: () => ({
            linkFor:    () => collectionUrl,
            attributes: { namespaced: true },
          })
        },
        dispatch,
        rootGetters: { 'i18n/t': jest.fn() },
      });

      const customData = {
        type:     'test.resource',
        metadata: { name: 'custom' },
        spec:     {}
      };

      await resource.dryRunCreate(customData);

      expect(dispatch).toHaveBeenCalledWith('request', {
        opt:  expect.objectContaining({ data: customData }),
        type: 'test.resource'
      });
    });

    it('should propagate API errors', async() => {
      const apiError = { _status: 409, message: 'already exists' };
      const dispatch = jest.fn().mockRejectedValue(apiError);
      const resource = new Resource({
        type:     'test.resource',
        metadata: { name: 'dup', namespace: 'ns' },
      }, {
        getters: {
          schemaFor: () => ({
            linkFor:    () => collectionUrl,
            attributes: { namespaced: true },
          })
        },
        dispatch,
        rootGetters: { 'i18n/t': jest.fn() },
      });

      await expect(resource.dryRunCreate()).rejects.toStrictEqual(apiError);
    });
  });

  describe('getter: canSaveYaml', () => {
    it.each([
      [['GET', 'PUT'], true],
      [['GET', 'blocked-PUT'], false],
    ])('given schema resource methods %p should return %p', (resourceMethods, expected) => {
      const resource = new Resource({ type: 'test-type' }, { getters: { schemaFor: () => ({ resourceMethods }) } });

      expect(resource.canSaveYaml).toBe(expected);
    });
  });

  describe('getter: canEditYaml', () => {
    it.each([
      [true, true, true],
      [true, false, false],
      [false, true, false],
    ])('given canSaveYaml %p and canUpdate %p should return %p', (canSaveYaml, canUpdate, expected) => {
      const resource = new Resource({ type: 'test-type' }, {});

      jest.spyOn(resource, 'canSaveYaml', 'get').mockReturnValue(canSaveYaml);
      jest.spyOn(resource, 'canUpdate', 'get').mockReturnValue(canUpdate);

      expect(resource.canEditYaml).toBe(expected);
    });
  });

  describe('getter: modelValidationRules', () => {
    it('should pass translationKey to formRulesGenerator as "key" option', () => {
      const mockT = (key: string, args?: any) => {
        if (args) {
          return JSON.stringify({ message: key, ...args });
        }

        return key;
      };
      const resource = new Resource({ type: 'test.resource' }, {
        getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
        dispatch:    jest.fn(),
        rootGetters: { 'i18n/t': mockT, 'i18n/exists': () => true },
      });

      jest.spyOn(resource, 'customValidationRules', 'get').mockReturnValue([{
        path:           'metadata.name',
        required:       true,
        translationKey: 'generic.name',
      }] as unknown as never[]);

      const rules = resource.modelValidationRules;

      expect(rules).toHaveLength(1);
      expect(rules[0].path).toStrictEqual('metadata.name');

      // The 'required' rule should use the translated key, not "Value"
      const requiredRule = rules[0].rules[0];
      const result = requiredRule(null);

      expect(result).toStrictEqual(JSON.stringify({ message: 'validation.required', key: 'generic.name' }));
    });

    it('should default to "Value" when translationKey is not provided', () => {
      const mockT = (key: string, args?: any) => {
        if (args) {
          return JSON.stringify({ message: key, ...args });
        }

        return key;
      };
      const resource = new Resource({ type: 'test.resource' }, {
        getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
        dispatch:    jest.fn(),
        rootGetters: { 'i18n/t': mockT, 'i18n/exists': () => true },
      });

      jest.spyOn(resource, 'customValidationRules', 'get').mockReturnValue([{
        path:     'metadata.name',
        required: true,
      }] as unknown as never[]);

      const rules = resource.modelValidationRules;
      const requiredRule = rules[0].rules[0];
      const result = requiredRule(null);

      expect(result).toStrictEqual(JSON.stringify({ message: 'validation.required', key: 'Value' }));
    });
  });

  describe('getters: $plugin and $extension', () => {
    const makeResource = (rootState: any) => new Resource({ type: 'test.resource' }, {
      getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
      dispatch:    jest.fn(),
      rootState,
      rootGetters: { 'i18n/t': jest.fn() },
    });

    it('should resolve the extension manager from rootState.$extension', () => {
      const manager = { getPlugins: () => ({}) };
      const resource = makeResource({ $extension: manager });

      expect(resource.$extension).toBe(manager);
      expect(resource.$plugin).toBe(manager);
    });

    it('should fall back to rootState.$plugin, which is all older Rancher versions set', () => {
      const manager = { getPlugins: () => ({}) };
      const resource = makeResource({ $plugin: manager });

      expect(resource.$extension).toBe(manager);
      expect(resource.$plugin).toBe(manager);
    });

    it('should prefer rootState.$extension when both are set', () => {
      const manager = { getPlugins: () => ({}) };
      const legacyManager = { getPlugins: () => ({}) };
      const resource = makeResource({ $extension: manager, $plugin: legacyManager });

      expect(resource.$extension).toBe(manager);
      expect(resource.$plugin).toBe(manager);
    });

    it('should be undefined when neither is set', () => {
      const resource = makeResource({});

      expect(resource.$extension).toBeUndefined();
      expect(resource.$plugin).toBeUndefined();
    });
  });

  describe('getter: isProdRegistrationV2TopLevelProductResoure', () => {
    const makeResource = (rootState: any) => new Resource({ type: 'test.resource' }, {
      getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
      dispatch:    jest.fn(),
      rootState,
      rootGetters: {
        'i18n/t':  jest.fn(),
        productId: 'some-product',
      },
    });

    it('should not throw on an older Rancher that only sets rootState.$plugin', () => {
      const resource = makeResource({ $plugin: { getPlugins: () => ({ somePlugin: { productNames: [] } }) } });

      expect(resource.isProdRegistrationV2TopLevelProductResoure).toBe(false);
    });

    it('should be true when the matching plugin is registered as a top level product', () => {
      const resource = makeResource({ $extension: { getPlugins: () => ({ somePlugin: { productNames: ['some-product'], topLevelProduct: true } }) } });

      expect(resource.isProdRegistrationV2TopLevelProductResoure).toBe(true);
    });
  });
});
