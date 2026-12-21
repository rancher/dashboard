import PV from '@shell/models/persistentvolume.js';
import { PVC } from '@shell/config/types';

const rootGetters = {
  'i18n/t':            (key: string) => key,
  'i18n/withFallback': (key: string, args: any, fallback: string) => fallback,
};

describe('class: PV', () => {
  describe('details', () => {
    it('surfaces capacity, reclaim policy, storage class and access modes', () => {
      const pv = new PV({
        type:     PVC,
        metadata: { name: 'pv-1' },
        spec:     {
          capacity:                      { storage: '10Gi' },
          persistentVolumeReclaimPolicy: 'Retain',
          storageClassName:              'standard',
          accessModes:                   ['ReadWriteOnce', 'ReadOnlyMany'],
        },
      }, {
        getters: {}, dispatch: jest.fn(), rootGetters
      });

      const details = pv.details;
      const byLabel = (label: string) => details.find((d: any) => d.label === label)?.content;

      expect(byLabel('persistentVolume.capacity.label')).toBe('10Gi');
      expect(byLabel('persistentVolume.detail.reclaimPolicy')).toBe('Retain');
      expect(byLabel('persistentVolume.detail.storageClass')).toBe('standard');
      expect(byLabel('persistentVolume.customize.accessModes.label')).toBe('ReadWriteOnce, ReadOnlyMany');
    });

    it('gives each detail a data-testid', () => {
      const pv = new PV({
        type: PVC, metadata: { name: 'pv-1' }, spec: {}
      }, {
        getters: {}, dispatch: jest.fn(), rootGetters
      });

      expect(pv.details.map((d: any) => d.dataTestid)).toStrictEqual([
        'pv-detail-source',
        'pv-detail-capacity',
        'pv-detail-reclaim-policy',
        'pv-detail-storage-class',
        'pv-detail-access-modes',
      ]);
    });
  });

  describe('fetchPersistentVolumeClaim', () => {
    it('returns null without dispatching when there is no claimRef', async() => {
      const dispatch = jest.fn();
      const pv = new PV({
        type: PVC, metadata: { name: 'pv-1' }, spec: {}
      }, {
        getters: { schemaFor: () => ({}), paginationEnabled: () => false }, dispatch, rootGetters
      });

      await expect(pv.fetchPersistentVolumeClaim()).resolves.toBeNull();
      expect(dispatch).not.toHaveBeenCalled();
    });

    it('returns null without dispatching when the PVC schema is unavailable', async() => {
      const dispatch = jest.fn();
      const pv = new PV({
        type: PVC, metadata: { name: 'pv-1' }, spec: { claimRef: { name: 'c', namespace: 'default' } }
      }, {
        getters: { schemaFor: () => null, paginationEnabled: () => false }, dispatch, rootGetters
      });

      await expect(pv.fetchPersistentVolumeClaim()).resolves.toBeNull();
      expect(dispatch).not.toHaveBeenCalled();
    });

    it('fetches the claim server-side by name when pagination is enabled', async() => {
      const claim = { metadata: { name: 'c', namespace: 'default' } };
      const dispatch = jest.fn().mockResolvedValue({ data: [claim] });
      const pv = new PV({
        type: PVC, metadata: { name: 'pv-1' }, spec: { claimRef: { name: 'c', namespace: 'default' } }
      }, {
        getters: { schemaFor: () => ({}), paginationEnabled: () => true }, dispatch, rootGetters
      });

      await expect(pv.fetchPersistentVolumeClaim()).resolves.toStrictEqual(claim);
      expect(dispatch).toHaveBeenCalledWith('findPage', expect.objectContaining({
        type: PVC,
        opt:  expect.objectContaining({ transient: true }),
      }));
    });

    it('falls back to a direct lookup when pagination is disabled', async() => {
      const claim = { metadata: { name: 'c', namespace: 'default' } };
      const dispatch = jest.fn().mockResolvedValue(claim);
      const pv = new PV({
        type: PVC, metadata: { name: 'pv-1' }, spec: { claimRef: { name: 'c', namespace: 'default' } }
      }, {
        getters: { schemaFor: () => ({}), paginationEnabled: () => false }, dispatch, rootGetters
      });

      await expect(pv.fetchPersistentVolumeClaim()).resolves.toStrictEqual(claim);
      expect(dispatch).toHaveBeenCalledWith('find', { type: PVC, id: 'default/c' });
    });

    describe('claimRef uid', () => {
      const buildPv = (dispatch: jest.Mock, paginationEnabled: boolean, claimRef: Record<string, string>) => new PV({
        type: PVC, metadata: { name: 'pv-1' }, spec: { claimRef }
      }, {
        getters: { schemaFor: () => ({}), paginationEnabled: () => paginationEnabled }, dispatch, rootGetters
      });
      const claimRef = {
        name: 'c', namespace: 'default', uid: 'uid-1'
      };

      it('returns null when pagination is enabled and the fetched claim has a different uid', async() => {
        const dispatch = jest.fn().mockResolvedValue({ data: [{ metadata: { name: 'c', uid: 'uid-2' } }] });
        const pv = buildPv(dispatch, true, claimRef);

        await expect(pv.fetchPersistentVolumeClaim()).resolves.toBeNull();
        expect(dispatch).toHaveBeenCalledWith('findPage', expect.objectContaining({ type: PVC }));
      });

      it('returns null when pagination is disabled and the fetched claim has a different uid', async() => {
        const dispatch = jest.fn().mockResolvedValue({ metadata: { name: 'c', uid: 'uid-2' } });
        const pv = buildPv(dispatch, false, claimRef);

        await expect(pv.fetchPersistentVolumeClaim()).resolves.toBeNull();
        expect(dispatch).toHaveBeenCalledWith('find', { type: PVC, id: 'default/c' });
      });

      it('returns the claim when pagination is enabled and the uids match', async() => {
        const claim = { metadata: { name: 'c', uid: 'uid-1' } };
        const dispatch = jest.fn().mockResolvedValue({ data: [claim] });
        const pv = buildPv(dispatch, true, claimRef);

        await expect(pv.fetchPersistentVolumeClaim()).resolves.toStrictEqual(claim);
      });

      it('returns the claim when pagination is disabled and the uids match', async() => {
        const claim = { metadata: { name: 'c', uid: 'uid-1' } };
        const dispatch = jest.fn().mockResolvedValue(claim);
        const pv = buildPv(dispatch, false, claimRef);

        await expect(pv.fetchPersistentVolumeClaim()).resolves.toStrictEqual(claim);
      });

      it('returns the claim when claimRef has no uid', async() => {
        const claim = { metadata: { name: 'c', uid: 'uid-2' } };
        const dispatch = jest.fn().mockResolvedValue(claim);
        const pv = buildPv(dispatch, false, { name: 'c', namespace: 'default' });

        await expect(pv.fetchPersistentVolumeClaim()).resolves.toStrictEqual(claim);
      });

      it('returns null when claimRef has a uid but the fetched claim has none', async() => {
        const dispatch = jest.fn().mockResolvedValue({ data: [{ metadata: { name: 'c' } }] });
        const pv = buildPv(dispatch, true, claimRef);

        await expect(pv.fetchPersistentVolumeClaim()).resolves.toBeNull();
      });

      it('returns null when pagination is enabled and no claim is found', async() => {
        const dispatch = jest.fn().mockResolvedValue({ data: [] });
        const pv = buildPv(dispatch, true, claimRef);

        await expect(pv.fetchPersistentVolumeClaim()).resolves.toBeNull();
      });

      it('returns null when pagination is disabled and the claim lookup fails', async() => {
        const dispatch = jest.fn().mockRejectedValue(new Error('not found'));
        const pv = buildPv(dispatch, false, claimRef);

        await expect(pv.fetchPersistentVolumeClaim()).resolves.toBeNull();
      });
    });
  });
});
