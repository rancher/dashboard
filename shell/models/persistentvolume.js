import { PVC, LONGHORN_DRIVER } from '@shell/config/types';
import { VOLUME_PLUGINS } from '@shell/config/persistentVolume';
import SteveModel from '@shell/plugins/steve/steve-class';
import { FilterArgs, PaginationParamFilter } from '@shell/types/store/pagination.types';

export default class PV extends SteveModel {
  // plugin display value table
  get source() {
    const csiDriver = this.spec?.csi?.driver;
    const fallback = `${ csiDriver } ${ this.t('persistentVolume.csi.suffix') }`;

    if (csiDriver) {
      return this.$rootGetters['i18n/withFallback'](`persistentVolume.csi.drivers.${ csiDriver.replaceAll('.', '-') }`, null, fallback);
    }
    const pluginDef = VOLUME_PLUGINS.find((plugin) => this.spec[plugin.value]);

    if (pluginDef) {
      return this.t(pluginDef.labelKey);
    }

    // every source should be a csi driver or listed in VOLUME_PLUGIN but just in case..
    return this.t('generic.unknown');
  }

  get isLonghorn() {
    return this.spec.csi && this.spec.csi.driver === LONGHORN_DRIVER;
  }

  get claim() {
    if (!this.name) {
      return null;
    }

    return this.$getters['all'](PVC).find((claim) => claim.spec.volumeName === this.name);
  }

  get claimName() {
    return this.claim?.nameDisplay || this.t('generic.na');
  }

  get canDelete() {
    return this.state !== 'bound';
  }

  get fullDetailPageOverride() {
    return true;
  }

  get details() {
    const out = [
      {
        label:      this.t('persistentVolume.detail.source'),
        content:    this.source,
        dataTestid: 'pv-detail-source',
      },
      {
        label:      this.t('persistentVolume.capacity.label'),
        content:    this.spec?.capacity?.storage,
        dataTestid: 'pv-detail-capacity',
      },
      {
        label:      this.t('persistentVolume.detail.reclaimPolicy'),
        content:    this.spec?.persistentVolumeReclaimPolicy,
        dataTestid: 'pv-detail-reclaim-policy',
      },
      {
        label:      this.t('persistentVolume.detail.storageClass'),
        content:    this.spec?.storageClassName,
        dataTestid: 'pv-detail-storage-class',
      },
      {
        label:      this.t('persistentVolume.customize.accessModes.label'),
        content:    (this.spec?.accessModes || []).join(', '),
        dataTestid: 'pv-detail-access-modes',
      },
    ];

    return out;
  }

  /**
   * Fetch the PersistentVolumeClaim bound to this volume.
   *
   * The claim's name and namespace are known from spec.claimRef, so this filters server-side by
   * name (SSP) when available, falling back to a direct lookup otherwise.
   *
   * @returns the claim spec.claimRef identifies, matched on its uid where there is one, or null
   * when the volume has no claim or the claim found is a different object of the same name.
   */
  async fetchPersistentVolumeClaim() {
    const claimRef = this.spec?.claimRef;

    if (!claimRef?.name || !this.$getters['schemaFor'](PVC)) {
      return null;
    }

    const { name, namespace, uid } = claimRef;

    // A claim deleted from a Retain volume leaves claimRef behind, so a new claim created with the
    // same name and namespace matches the lookups below without being this volume's claim. The uid
    // is what tells them apart. It is unset while a volume is pre-bound to a claim that has not
    // bound yet, and the lookup is then by name alone, as before.
    const isBoundClaim = (claim) => !!claim && (!uid || claim.metadata?.uid === uid);

    if (this.$getters['paginationEnabled']?.(PVC)) {
      const opt = {
        pagination: new FilterArgs({
          filters: [
            PaginationParamFilter.createSingleField({ field: 'metadata.namespace', value: namespace }),
            PaginationParamFilter.createSingleField({ field: 'metadata.name', value: name }),
          ],
        }),
        transient: true,
      };

      const { data = [] } = await this.$dispatch('findPage', { type: PVC, opt });

      return isBoundClaim(data[0]) ? data[0] : null;
    }

    const claim = await this.$dispatch('find', { type: PVC, id: `${ namespace }/${ name }` }).catch(() => null);

    return isBoundClaim(claim) ? claim : null;
  }
}
