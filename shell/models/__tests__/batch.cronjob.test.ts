import Cronjob from '@shell/models/batch.cronjob';
describe('class Cronjob', () => {
  it('should have no ownerReferences by default', () => {
    const cronJobData = {
      id:         'any-id',
      type:       'batch.job',
      apiVersion: 'batch/v1',
      kind:       'Job',
      metadata:   {
        name:      'any-name',
        namespace: 'any-namespace',
        uid:       'any-uid'
      },
      spec: { jobTemplate: {} }
    };
    const expectation = {
      name: 'any-name', namespace: 'any-namespace', uid: 'any-uid'
    };
    const cronjob = new Cronjob(cronJobData);

    expect(cronjob.metadata).toStrictEqual(expectation);
  });

  describe('method runNow', () => {
    it('should populate job metadata', async() => {
      const jobData = {
        id:         'any-id',
        type:       'batch.job',
        apiVersion: 'batch/v1',
        kind:       'Job',
        metadata:   {
          name:      'any-name',
          namespace: 'any-namespace',
          uid:       'any-uid'
        },
        spec: { jobTemplate: {} }
      };
      const date = Date.now();
      const expected = {
        name:            `${ jobData.metadata.name }-${ date.toString(36) }`,
        namespace:       jobData.metadata.namespace,
        ownerReferences: [{
          apiVersion: 'batch/v1',
          controller: true,
          kind:       'Job',
          name:       jobData.metadata.name,
          uid:        jobData.metadata.uid
        }],
        uid: jobData.metadata.uid
      };
      const dispatcher = () => ({
        ...jobData,
        save:       jest.fn(),
        goToDetail: jest.fn()
      });
      const cronjob = new Cronjob(jobData, { dispatch: dispatcher });

      jest
        .useFakeTimers()
        .setSystemTime(date);
      jest.spyOn(cronjob, '$dispatch').mockImplementation(dispatcher);

      await cronjob.runNow();

      expect(cronjob.metadata).toStrictEqual(expected);
    });

    describe('name of the job', () => {
      const runNowAt = async(cronJobName: string, date: string) => {
        const metadata: { name?: string } = {};
        const job = {
          metadata,
          save:       jest.fn(),
          goToDetail: jest.fn()
        };
        const cronjob = new Cronjob({
          metadata: { name: cronJobName, namespace: 'any-namespace' },
          spec:     { jobTemplate: {} }
        }, { dispatch: () => job });

        jest
          .useFakeTimers()
          .setSystemTime(new Date(date));

        await cronjob.runNow();

        return metadata.name;
      };

      // Kubernetes allows 52 characters in the name of a CronJob, and 63 in a label
      const longestName = 'a'.repeat(52);

      it.each([
        '2026-12-22T10:00:00.000Z',
        '2059-12-31T23:59:59.999Z',
      ])('should fit in a label for the longest CronJob name, at %p', async(date) => {
        const name = await runNowAt(longestName, date);

        expect(name?.length).toBeLessThanOrEqual(63);
      });

      it('should start with the full name of the CronJob', async() => {
        const name = await runNowAt(longestName, '2026-12-22T10:00:00.000Z');

        expect(name?.startsWith(`${ longestName }-`)).toStrictEqual(true);
      });

      it('should be a valid Kubernetes name', async() => {
        const name = await runNowAt('any-name', '2026-12-22T10:00:00.000Z');

        expect(name).toMatch(/^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/);
      });

      it('should differ for two runs in the same second', async() => {
        const first = await runNowAt('any-name', '2026-12-22T10:00:00.000Z');
        const second = await runNowAt('any-name', '2026-12-22T10:00:00.001Z');

        expect(first).not.toStrictEqual(second);
      });
    });

    it('should redirect to another page', async() => {
      const jobData = {
        metadata: { name: 'any-name' },
        spec:     { jobTemplate: {} }
      };
      const callback = jest.fn();
      const dispatcher = () => ({
        ...jobData,
        save:       jest.fn(),
        goToDetail: callback
      });
      const cronjob = new Cronjob(jobData, { dispatch: dispatcher });

      jest.spyOn(cronjob, '$dispatch').mockImplementation(dispatcher);

      await cronjob.runNow();

      expect(callback).toHaveBeenCalledWith();
    });
  });
});
