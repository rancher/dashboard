# SystemApi

system API which providers information about the current system
* ![system Example](/img/system.png)

Usage example:
```ts
import { useShell } from '@shell/apis';

const shell = useShell();
const rancherVersion = shell.system.rancherVersion;
console.log('Rancher Version:', rancherVersion);
```

## Properties

### gitCommit

```ts
gitCommit: string;
```

Git Commit for Rancher system running

***

### isDevBuild

```ts
isDevBuild: boolean;
```

If Rancher system is a Dev build

***

### isPrereleaseVersion

```ts
isPrereleaseVersion: boolean;
```

If Rancher system is a Pre-Release build/version

***

### isRancherPrime

```ts
isRancherPrime: boolean;
```

If Rancher system running is Prime

***

### kubernetesVersion

```ts
kubernetesVersion: string;
```

Rancher Kubernetes version

***

### rancherVersion

```ts
rancherVersion: string;
```

Rancher version

***

### uiVersion

```ts
uiVersion: string;
```

Rancher UI version
