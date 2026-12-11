import { execFileSync } from 'child_process';
import { test, expect } from '@playwright/test';
import { checkErrors } from '../support';

const PLUGIN_NAME = 'console-demos-ocp-virtualization';
// Defined in openshift/release ci-operator config as CYPRESS_PLUGIN_TEMPLATE_PULL_SPEC
const PLUGIN_TEMPLATE_PULL_SPEC =
  process.env.PLUGIN_TEMPLATE_PULL_SPEC ?? process.env.CYPRESS_PLUGIN_TEMPLATE_PULL_SPEC;

const isLocalDevEnvironment = (process.env.BRIDGE_BASE_ADDRESS ?? 'http://localhost:9000').includes(
  'localhost',
);
let chartInstalled = false;

function runCommand(command: string, args: string[] = []) {
  return execFileSync(command, args, { timeout: 360000, encoding: 'utf-8' });
}

function installHelmChart(helmPath: string) {
  if (!PLUGIN_TEMPLATE_PULL_SPEC) {
    throw new Error('Set PLUGIN_TEMPLATE_PULL_SPEC to the plugin image before running E2E tests.');
  }

  const result = runCommand(helmPath, [
    'upgrade',
    '-i',
    PLUGIN_NAME,
    'charts/console-demos-ocp-virtualization',
    '-n',
    PLUGIN_NAME,
    '--create-namespace',
    '--set',
    `plugin.image=${PLUGIN_TEMPLATE_PULL_SPEC}`,
  ]);
  chartInstalled = true;
  console.log('Helm install:', result);

  runCommand('oc', [
    'rollout',
    'status',
    '-n',
    PLUGIN_NAME,
    `deploy/${PLUGIN_NAME}`,
    '-w',
    '--timeout=300s',
  ]);
  runCommand('oc', [
    'rollout',
    'status',
    '-w',
    'deploy/console',
    '-n',
    'openshift-console',
    '--timeout=300s',
  ]);
}

function deleteHelmChart(helmPath: string) {
  const result = runCommand(helmPath, ['uninstall', PLUGIN_NAME, '-n', PLUGIN_NAME]);
  console.log('Helm uninstall:', result);
  runCommand('oc', ['delete', 'namespaces', PLUGIN_NAME]);
}

test.describe('Console plugin cards', () => {
  test.beforeAll(() => {
    test.setTimeout(360_000);
    if (!isLocalDevEnvironment) {
      console.log('this is not a local env, installing helm');
      runCommand('./install_helm.sh');
      installHelmChart('/tmp/helm');
    } else {
      console.log('this is a local env, not installing helm');
      installHelmChart('helm');
    }
  });

  test.afterEach(async ({ page }) => {
    await checkErrors(page);
  });

  test.afterAll(() => {
    test.setTimeout(360_000);
    if (!chartInstalled) {
      return;
    }
    if (!isLocalDevEnvironment) {
      deleteHelmChart('/tmp/helm');
    } else {
      deleteHelmChart('helm');
    }
  });

  test('shows the project selector on the demos page', async ({ page }) => {
    await page.goto('/console-demos-ocp-virtualization');
    await expect(page.locator('[data-test-id="namespace-bar-dropdown"]')).toBeVisible();
  });

  test('filters cards by topic', async ({ page }) => {
    await page.goto('/console-demos-ocp-virtualization');
    await page.getByTestId('topic-windows').click();
    await expect(page.getByTestId('card-windows-vm-virtio-drivers')).toBeVisible();
    await expect(page.getByTestId('card-windows-golden-images')).toBeVisible();
    await expect(page.getByTestId('card-ssh-access-windows-vms')).toBeVisible();
    await expect(page.getByTestId('card-virtctl-basics')).toHaveCount(0);
  });

  test('opens the VM creation quick start', async ({ page }) => {
    await page.goto('/console-demos-ocp-virtualization');
    await page.getByTestId('card-action-create-vm-web-console').click();
    await expect(
      page.getByRole('heading', { name: 'Create a VM from the web console', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Open VirtualMachines and select a project', { exact: true }),
    ).toBeVisible();
  });

  test('opens the OpenShift Virtualization installation quick start', async ({ page }) => {
    await page.goto('/console-demos-ocp-virtualization');
    await page.getByTestId('card-action-install-configure-ocpv-operator').click();
    await expect(
      page.getByRole('heading', {
        name: 'Install and configure OpenShift Virtualization',
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.getByText('Open OperatorHub', { exact: true })).toBeVisible();
  });

  test('opens the Windows golden images quick start', async ({ page }) => {
    await page.goto('/console-demos-ocp-virtualization');
    await page.getByTestId('card-action-windows-golden-images').click();
    await expect(
      page.getByRole('heading', { name: 'Create Windows golden images', exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Prepare a dedicated project', { exact: true })).toBeVisible();
  });

  test('opens the VM ingress routes quick start', async ({ page }) => {
    await page.goto('/console-demos-ocp-virtualization');
    await page.getByTestId('card-action-vm-ingress-routes').click();
    await expect(
      page.getByRole('heading', { name: 'Expose a VM with an HTTPS Route', exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Create a dedicated test project', { exact: true })).toBeVisible();
  });

  test('opens the VM lifecycle states quick start', async ({ page }) => {
    await page.goto('/console-demos-ocp-virtualization');
    await page.getByTestId('card-action-vm-lifecycle-states').click();
    await expect(
      page.getByRole('heading', { name: 'Understanding VM lifecycle states', exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Understand VM and VMI resources', { exact: true })).toBeVisible();
  });

  test('opens the live migration quick start', async ({ page }) => {
    await page.goto('/console-demos-ocp-virtualization');
    await page.getByTestId('card-action-live-migration').click();
    await expect(
      page.getByRole('heading', { name: 'Live-migrate a virtual machine', exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Prepare the migration project', { exact: true })).toBeVisible();
  });

  test('opens the Windows VirtIO drivers quick start', async ({ page }) => {
    await page.goto('/console-demos-ocp-virtualization');
    await page.getByTestId('card-action-windows-vm-virtio-drivers').click();
    await expect(
      page.getByRole('heading', { name: 'Install Windows with VirtIO drivers', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Prepare a project and installation media', { exact: true }),
    ).toBeVisible();
  });

  test('opens the Windows SSH access quick start', async ({ page }) => {
    await page.goto('/console-demos-ocp-virtualization');
    await page.getByTestId('card-action-ssh-access-windows-vms').click();
    await expect(
      page.getByRole('heading', { name: 'Connect to a Windows VM via SSH', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Declare port 22 on the VM interface', { exact: true }),
    ).toBeVisible();
  });

  test('opens the VM network policies quick start', async ({ page }) => {
    await page.goto('/console-demos-ocp-virtualization');
    await page.getByTestId('card-action-network-policies-vms').click();
    await expect(
      page.getByRole('heading', { name: 'Network Policies for VMs', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Create the demo project and clients', { exact: true }),
    ).toBeVisible();
  });

  test('opens the static IP configuration quick start', async ({ page }) => {
    await page.goto('/console-demos-ocp-virtualization');
    await page.getByTestId('card-action-static-ip-configuration').click();
    await expect(
      page.getByRole('heading', { name: 'Static IP Configuration', exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Create a dedicated test project', { exact: true })).toBeVisible();
  });

  test('opens the LVM Storage Operator quick start', async ({ page }) => {
    await page.goto('/console-demos-ocp-virtualization');
    await page.getByTestId('card-action-install-lvm-storage-operator').click();
    await expect(
      page.getByRole('heading', {
        name: 'Install the LVM Storage Operator',
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.getByText('Identify a spare disk', { exact: true })).toBeVisible();
  });

  test('opens the CLI YAML VM quick start', async ({ page }) => {
    await page.goto('/console-demos-ocp-virtualization');
    await page.getByTestId('card-action-create-vm-cli-yaml').click();
    await expect(
      page.getByRole('heading', { name: 'Create a VM with CLI YAML', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Create a project and verify the boot source', { exact: true }),
    ).toBeVisible();
  });

  test('opens the virtctl basics quick start', async ({ page }) => {
    await page.goto('/console-demos-ocp-virtualization');
    await page.getByTestId('card-action-virtctl-basics').click();
    await expect(
      page.getByRole('heading', { name: 'Using virtctl for VM management', exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Install virtctl', { exact: true })).toBeVisible();
  });

  test('opens the multi-disk configuration quick start', async ({ page }) => {
    await page.goto('/console-demos-ocp-virtualization');
    await page.getByTestId('card-action-multi-disk-configuration').click();
    await expect(
      page.getByRole('heading', { name: 'Configure multiple VM disks', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Choose the StorageClass and create a project', { exact: true }),
    ).toBeVisible();
  });

  test('opens the custom VM templates quick start', async ({ page }) => {
    await page.goto('/console-demos-ocp-virtualization');
    await page.getByTestId('card-action-vm-templates').click();
    await expect(
      page.getByRole('heading', { name: 'Create custom VM templates', exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Inspect a supplied VM template', { exact: true })).toBeVisible();
  });

  test('opens the Cloud-init Fundamentals quick start', async ({ page }) => {
    await page.goto('/console-demos-ocp-virtualization');
    await page.getByTestId('card-action-cloud-init-fundamentals').click();
    await expect(
      page.getByRole('heading', { name: 'Cloud-init Fundamentals', exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Check the Fedora boot source')).toBeVisible();
  });

  test('opens the VM monitoring and metrics quick start', async ({ page }) => {
    await page.goto('/console-demos-ocp-virtualization');
    await page.getByTestId('card-action-vm-monitoring-metrics').click();
    await expect(
      page.getByRole('heading', { name: 'Monitor VM performance and metrics', exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Create the monitoring VM', { exact: true })).toBeVisible();
  });

  test('opens the QEMU guest agent quick start', async ({ page }) => {
    await page.goto('/console-demos-ocp-virtualization');
    await page.getByTestId('card-action-install-qemu-guest-agent').click();
    await expect(
      page.getByRole('heading', { name: 'Install the QEMU Guest Agent', exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Create the project and Fedora VM', { exact: true })).toBeVisible();
  });

  test('opens the VM export and import demo', async ({ page }) => {
    await page.goto('/console-demos-ocp-virtualization');
    await page.getByTestId('card-action-vm-export-import').click();
    await expect(page).toHaveURL((url) => url.pathname === '/console-demos-ocp-virtualization');
    await expect(
      page.getByRole('heading', {
        name: 'Exporting and Importing VMs for Cross-Cluster Mobility',
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'OpenShift Virtualization cookbook', exact: true }),
    ).toHaveAttribute(
      'href',
      'https://redhatquickcourses.github.io/ocp-virt-cookbook/ocp-virt-cookbook/1/vm-lifecycle/vm-export-import.html',
    );
    await expect(
      page.getByText('Prepare the source and target projects', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Export the disk to a container registry', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Import the disk on the target cluster', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Download disks and manifests for offline use (optional CLI)', {
        exact: true,
      }),
    ).toBeVisible();
  });

  test('opens the node placement and affinity quick start', async ({ page }) => {
    await page.goto('/console-demos-ocp-virtualization');
    await page.getByTestId('card-action-node-placement-affinity').click();
    await expect(
      page.getByRole('heading', {
        name: 'Control VM node placement and affinity',
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.getByText('Prepare the placement project', { exact: true })).toBeVisible();
  });
});
