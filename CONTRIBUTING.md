# Contributing

This guide covers the change workflow for the OpenShift Partner Labs Console
Plugin. The [README](README.md) covers what the plugin does and how to run and
deploy it.

![Eight-step contribution workflow: claim an issue, branch and change, make check, open a pull request, GitHub Actions, review, merge to main, push a release tag.](docs/images/contribution-workflow.svg)

<details>
<summary>Diagram source</summary>

```mermaid
flowchart LR
    claim["Claim an issue<br/>Comment /assign on an open, unassigned issue<br/>/unassign releases it"]
    change["Branch and change<br/>Fork, or branch with push access<br/>make install"]
    check["make check<br/>Lint, tests, Quick Start validation, and the plugin build<br/>make lint applies fixes"]
    pr["Open a pull request<br/>Against main: what changed, why, and how it was verified<br/>git commit -s"]
    ci["GitHub Actions<br/>Validate virt-cookbook quickstarts<br/>Lint card-page.spec.ts<br/>Card preview comment<br/>no cluster credentials"]
    review["Review<br/>OWNERS reviewers and approvers<br/>make checkout-pr PR=#lt;n#gt;"]
    merge["Merge to main"]
    release["Push a release tag<br/>git tag -s vX.Y.Z after the version bump merges<br/>Release workflow pushes quay.io/rhopl/console-demos-ocp-virtualization"]
    claim --> change --> check --> pr --> ci --> review --> merge --> release
    %% make check runs make lint, make test, and make build-plugin; lint applies fixes, so review the diff before committing
    %% Translations: run yarn i18n after changing user-visible text and commit the locales/ changes
    %% CI checks: all run on every pull request without cluster credentials
    %% Release: the tag must equal the version in package.json and Chart.yaml; see the Release section
```

</details>

## Prerequisites

- Node.js 24. `nvm use` reads [`.nvmrc`](.nvmrc).
- Yarn 4.18.0 is checked in under `.yarn/releases`. `make install` uses it; no
  global Yarn install is needed.
- Helm 3.17 or newer. `yarn validate:quickstarts` renders the chart with it.
- Podman or Docker, `oc`, and the GitHub CLI (`gh`) for the image and pull
  request targets.

The [devcontainer](.devcontainer) definition provides this toolchain.

## Find work

Open issues are listed in the
[issue tracker](https://github.com/redhat-openshift-partner-labs/console-demos-ocp-virtualization/issues).
Comment `/assign` on an open, unassigned issue to claim it. Comment `/unassign`
to release it. The workflow in
[`.github/workflows/assign-issue.yml`](.github/workflows/assign-issue.yml)
handles both commands and replies on the issue when a claim is refused.

## Make a change

1. Fork the repository, or create a branch if you have push access.
2. Run `make install`.
3. Make the change. For a new or changed demo, follow the
   [Add a demo](README.md#add-a-demo) section of the README.
4. Run `make check`. It runs `make lint`, `make test`, and `make build-plugin`.
   `make lint` applies fixes, so review the diff after it runs.
5. Run `yarn i18n` after adding or changing user-visible text and commit the
   `locales/` changes.
6. Verify the change in a Console. Run `yarn start` and `yarn start-console`
   against a cluster you are logged in to, or deploy your own image with
   `make release IMAGE=<registry>/<name>:<tag>`.
   Quick Start run controls need the Web Terminal; the local Console does not
   execute embedded commands.

### Repository constraints

- Components are TypeScript functional components with hooks.
- Styling uses PatternFly components and PatternFly CSS variables. The
  stylelint configuration rejects hex colors, element selectors, and `.pf-` or
  `.co-` class names. Prefix custom classes with the plugin name.
- Translated strings use the `plugin__console-demos-ocp-virtualization` namespace.
- Every `$codeRef` in [`console-extensions.json`](console-extensions.json) must
  match a key in `consolePlugin.exposedModules` in [`package.json`](package.json).
- Changes to `console-extensions.json` require restarting `yarn start`.

## Commit

Use a Conventional Commits prefix in the subject: `feat`, `fix`, `refactor`,
`docs`, `test`, `ci`, or `chore`, with an optional scope such as `feat(demos):`
or `fix(quickstarts):`.

Sign off each commit with `git commit -s`, which adds a `Signed-off-by` line
with the name and email from your Git configuration. This certifies the
[Developer Certificate of Origin](https://developercertificate.org/).

Keep each commit to one coherent, verified change. Update documentation in the
same change when behavior, configuration, or workflow changes.

## Open a pull request

Open the pull request against `main`. State what changed, why, and how it was
verified, including the OpenShift release used for any Console verification.

Three GitHub Actions workflows run on every pull request:

| Workflow                           | Runs                                                                                             |
| ---------------------------------- | ------------------------------------------------------------------------------------------------ |
| Validate virt-cookbook quickstarts | Type-checks and lints `scripts/`, runs `yarn validate:quickstarts`, then runs the unit tests.    |
| Lint card-page.spec.ts             | Runs ESLint on the Playwright card page test.                                                    |
| Card preview                       | Draws an SVG of each card that the pull request adds or changes in `src/cards.yaml` (see below). |

All run without cluster credentials. Fix failures in the first two before
requesting review.

### Card preview comment

When a pull request adds or changes an entry in `src/cards.yaml`, the Card
preview workflow runs `yarn preview:cards` against the base branch's copy of the
registry and uploads one SVG per changed card. A second workflow, Card preview
comment, runs in the base repository after the first completes. It pushes the
SVG files to the `card-previews` branch under `pr-<number>/` and creates or
updates one comment on the pull request that embeds them, side by side in the
light and dark Console themes. A push that leaves no card changed removes the
comment. Fork pull requests get the comment too, because the second workflow
runs with the base repository's token.

The drawing is an approximation. Colors and spacing come from the PatternFly
token stylesheet that `@patternfly/react-core` ships; text wrapping is
estimated from average glyph widths. Check long titles and bodies in a real
Console before merging.

To draw every card locally:

```bash
yarn preview:cards --out docs/plans/card-preview
```

Pass `--base <file>` with another revision of `src/cards.yaml` to draw only the
cards that differ from it.

To screenshot the real PatternFly card for the same set, install the Playwright
Chromium once and run the screenshot script on the output directory:

```bash
yarn playwright install chromium
```

```bash
yarn screenshot:cards --dir docs/plans/card-preview
```

It writes `<id>-light.png` and `<id>-dark.png` next to each SVG. The
pull request comment does not use these yet.

A third workflow, Release, runs only when a tag `vX.Y.Z` is pushed. The
[Release](#release) section describes it.

## Review

Reviewers and approvers are listed in [OWNERS](OWNERS). A reviewer can check
out a pull request with `make checkout-pr PR=<number>` and deploy it to a test
cluster with `make deploy-pr PR=<number> IMAGE_REGISTRY=<registry>/<namespace>`.
Both targets require a clean working tree.

## Release

[`.github/workflows/release.yml`](.github/workflows/release.yml) runs when a
tag matching `vX.Y.Z` is pushed. The git tag and the image tag are the same
string.

1. Open a pull request that sets `version` and `consolePlugin.version` in
   [`package.json`](package.json) and `version` in
   [`Chart.yaml`](charts/console-demos-ocp-virtualization/Chart.yaml) to
   `X.Y.Z`. Merge it.
2. On `main` at the merged commit:

   ```sh
   git tag -s vX.Y.Z -m "vX.Y.Z"
   ```

   ```sh
   git push origin vX.Y.Z
   ```

The workflow runs three jobs in order:

| Job     | Runs                                                                                                                                                                                                                              |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| verify  | Fails unless the tag equals `v` plus the three version fields. Then runs ESLint, stylelint, `tsc` for `scripts/`, the unit tests, and `yarn validate:quickstarts`.                                                                |
| image   | Builds `linux/amd64` and `linux/arm64` and pushes `quay.io/rhopl/console-demos-ocp-virtualization` with tags `vX.Y.Z`, `vX.Y`, `vX`, and `latest`. Authenticates with the `QUAY_USERNAME` and `QUAY_PASSWORD` repository secrets. |
| release | Packages the chart and creates a GitHub Release for the tag with generated notes and the chart `.tgz` attached.                                                                                                                   |

A tag that fails `verify` builds nothing. Delete the tag, fix the versions,
and push the tag again.

`Run workflow` on the Actions page builds both platforms from a branch without
logging in or pushing, and skips the release job. Use it to test the image
build before tagging.

## Dependencies

Dependabot opens weekly grouped pull requests for npm packages and GitHub
Actions, prefixed `chore(deps)` and `ci(deps)`. The configuration is in
[`.github/dependabot.yml`](.github/dependabot.yml).
