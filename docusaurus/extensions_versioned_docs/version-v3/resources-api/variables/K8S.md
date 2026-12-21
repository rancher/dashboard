# K8S

```ts
const K8S: object;
```

Kubernetes core and common resource types

## Type Declaration

### CLUSTER\_ROLE

```ts
readonly CLUSTER_ROLE: string = RBAC.CLUSTER_ROLE;
```

Kubernetes ClusterRole RBAC resource - `rbac.authorization.k8s.io.clusterrole`

### CLUSTER\_ROLE\_BINDING

```ts
readonly CLUSTER_ROLE_BINDING: string = RBAC.CLUSTER_ROLE_BINDING;
```

Kubernetes ClusterRoleBinding RBAC resource - `rbac.authorization.k8s.io.clusterrolebinding`

### CLUSTER\_ROLE\_TEMPLATE\_BINDING

```ts
readonly CLUSTER_ROLE_TEMPLATE_BINDING: string = MANAGEMENT.CLUSTER_ROLE_TEMPLATE_BINDING;
```

Rancher ClusterRoleTemplateBinding management resource - `management.cattle.io.clusterroletemplatebinding`

### CONFIG\_MAP

```ts
CONFIG_MAP: "configmap";
```

Kubernetes ConfigMap resource - `configmap`

### CRON\_JOB

```ts
readonly CRON_JOB: string = WORKLOAD_TYPES.CRON_JOB;
```

Kubernetes CronJob batch resource - `batch.cronjob`

### CSI\_DRIVER

```ts
CSI_DRIVER: "storage.k8s.io.csidriver";
```

Kubernetes CSIDriver storage resource - `storage.k8s.io.csidriver`

### DAEMON\_SET

```ts
readonly DAEMON_SET: string = WORKLOAD_TYPES.DAEMON_SET;
```

Kubernetes DaemonSet workload - `apps.daemonset`

### DEPLOYMENT

```ts
readonly DEPLOYMENT: string = WORKLOAD_TYPES.DEPLOYMENT;
```

Kubernetes Deployment workload - `apps.deployment`

### ENDPOINTS

```ts
ENDPOINTS: "endpoints";
```

Kubernetes Endpoints resource - `endpoints`

### EVENT

```ts
EVENT: "event";
```

Kubernetes Event resource - `event`

### GLOBAL\_ROLE

```ts
readonly GLOBAL_ROLE: string = MANAGEMENT.GLOBAL_ROLE;
```

Rancher GlobalRole management resource - `management.cattle.io.globalrole`

### GLOBAL\_ROLE\_BINDING

```ts
readonly GLOBAL_ROLE_BINDING: string = MANAGEMENT.GLOBAL_ROLE_BINDING;
```

Rancher GlobalRoleBinding management resource - `management.cattle.io.globalrolebinding`

### HPA

```ts
HPA: "autoscaling.horizontalpodautoscaler";
```

Kubernetes HorizontalPodAutoscaler resource - `autoscaling.horizontalpodautoscaler`

### INGRESS

```ts
INGRESS: "networking.k8s.io.ingress";
```

Kubernetes Ingress networking resource - `networking.k8s.io.ingress`

### INGRESS\_CLASS

```ts
INGRESS_CLASS: "networking.k8s.io.ingressclass";
```

Kubernetes IngressClass resource - `networking.k8s.io.ingressclass`

### JOB

```ts
readonly JOB: string = WORKLOAD_TYPES.JOB;
```

Kubernetes Job batch resource - `batch.job`

### LIMIT\_RANGE

```ts
LIMIT_RANGE: "limitrange";
```

Kubernetes LimitRange resource - `limitrange`

### NAMESPACE

```ts
NAMESPACE: "namespace";
```

Kubernetes Namespace resource - `namespace`

### NETWORK\_POLICY

```ts
NETWORK_POLICY: "networking.k8s.io.networkpolicy";
```

Kubernetes NetworkPolicy resource - `networking.k8s.io.networkpolicy`

### NODE

```ts
NODE: "node";
```

Kubernetes Node resource - `node`

### POD

```ts
POD: "pod";
```

Kubernetes Pod resource - `pod`

### POD\_DISRUPTION\_BUDGET

```ts
POD_DISRUPTION_BUDGET: "policy.poddisruptionbudget";
```

Kubernetes PodDisruptionBudget policy resource - `policy.poddisruptionbudget`

### PROJECT

```ts
readonly PROJECT: string = MANAGEMENT.PROJECT;
```

Rancher Project management resource - `management.cattle.io.project`

### PROJECT\_ROLE\_TEMPLATE\_BINDING

```ts
readonly PROJECT_ROLE_TEMPLATE_BINDING: string = MANAGEMENT.PROJECT_ROLE_TEMPLATE_BINDING;
```

Rancher ProjectRoleTemplateBinding management resource - `management.cattle.io.projectroletemplatebinding`

### PV

```ts
PV: "persistentvolume";
```

Kubernetes PersistentVolume resource - `persistentvolume`

### PVC

```ts
PVC: "persistentvolumeclaim";
```

Kubernetes PersistentVolumeClaim resource - `persistentvolumeclaim`

### REPLICA\_SET

```ts
readonly REPLICA_SET: string = WORKLOAD_TYPES.REPLICA_SET;
```

Kubernetes ReplicaSet workload - `apps.replicaset`

### REPLICATION\_CONTROLLER

```ts
readonly REPLICATION_CONTROLLER: string = WORKLOAD_TYPES.REPLICATION_CONTROLLER;
```

Kubernetes ReplicationController workload - `replicationcontroller`

### RESOURCE\_QUOTA

```ts
RESOURCE_QUOTA: "resourcequota";
```

Kubernetes ResourceQuota resource - `resourcequota`

### ROLE

```ts
readonly ROLE: string = RBAC.ROLE;
```

Kubernetes Role RBAC resource - `rbac.authorization.k8s.io.role`

### ROLE\_BINDING

```ts
readonly ROLE_BINDING: string = RBAC.ROLE_BINDING;
```

Kubernetes RoleBinding RBAC resource - `rbac.authorization.k8s.io.rolebinding`

### ROLE\_TEMPLATE

```ts
readonly ROLE_TEMPLATE: string = MANAGEMENT.ROLE_TEMPLATE;
```

Rancher RoleTemplate management resource - `management.cattle.io.roletemplate`

### SECRET

```ts
SECRET: "secret";
```

Kubernetes Secret resource - `secret`

### SERVICE

```ts
SERVICE: "service";
```

Kubernetes Service resource - `service`

### SERVICE\_ACCOUNT

```ts
SERVICE_ACCOUNT: "serviceaccount";
```

Kubernetes ServiceAccount resource - `serviceaccount`

### STATEFUL\_SET

```ts
readonly STATEFUL_SET: string = WORKLOAD_TYPES.STATEFUL_SET;
```

Kubernetes StatefulSet workload - `apps.statefulset`

### STORAGE\_CLASS

```ts
STORAGE_CLASS: "storage.k8s.io.storageclass";
```

Kubernetes StorageClass storage resource - `storage.k8s.io.storageclass`

### USER

```ts
readonly USER: string = MANAGEMENT.USER;
```

Rancher User management resource - `management.cattle.io.user`
