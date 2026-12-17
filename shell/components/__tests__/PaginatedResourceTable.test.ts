import PaginatedResourceTable from '@shell/components/PaginatedResourceTable.vue';

describe('component: PaginatedResourceTable', () => {
  it('skips $fetchType if unmounted while fetchSecondaryResources is in flight', async() => {
    let resolveSecondary!: () => void;
    const fetchSecondaryResources = jest.fn(() => new Promise<void>((resolve) => {
      resolveSecondary = resolve;
    }));
    const $fetchType = jest.fn(() => Promise.resolve());

    const vm: any = {
      ...(PaginatedResourceTable as any).data.call({ schema: { id: 'service' } }),
      fetchSecondaryResources,
      canPaginate: true,
      inStore:     'cluster',
      $fetchType,
    };

    const pending = (PaginatedResourceTable as any).fetch.call(vm);

    (PaginatedResourceTable as any).beforeUnmount.call(vm);
    resolveSecondary();
    await pending;

    expect(fetchSecondaryResources).toHaveBeenCalledWith({ canPaginate: true });
    expect($fetchType).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.anything());
  });

  it('calls $fetchType after fetchSecondaryResources when still mounted', async() => {
    const fetchSecondaryResources = jest.fn(() => Promise.resolve());
    const $fetchType = jest.fn(() => Promise.resolve());

    const vm: any = {
      ...(PaginatedResourceTable as any).data.call({ schema: { id: 'service' } }),
      fetchSecondaryResources,
      canPaginate: true,
      inStore:     'cluster',
      $fetchType,
    };

    await (PaginatedResourceTable as any).fetch.call(vm);

    expect($fetchType).toHaveBeenCalledWith('service', [], 'cluster');
  });
});
