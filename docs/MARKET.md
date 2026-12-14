# Distribution channels

DSH plugins are npm-compatible packages. There is currently no single official DSH plugin store; DSH's Discover tab reads **custom plugin indexes** that a user adds.

## 1. npm (primary)

```sh
dsh plugin --profile desktop add dsh-remote-cockpit
```

## 2. GitHub

- Repository: https://github.com/yang-yizhe/dsh-remote-cockpit
- Releases: https://github.com/yang-yizhe/dsh-remote-cockpit/releases
- Topic for discovery: https://github.com/topics/dsh-plugin
- Install from source: `dsh plugin --profile desktop add git+https://github.com/yang-yizhe/dsh-remote-cockpit.git`

## 3. Custom DSH plugin index (Discover)

The index lives at:

```text
https://raw.githubusercontent.com/yang-yizhe/dsh-remote-cockpit/main/market/index.json
```

To use it:

1. Open **Plugins** in DSH.
2. Enable **Experimental plugins → Custom plugin indexes**.
3. Open **Discover** and add the index URL above.
4. Install `dsh-remote-cockpit` from the entry.

The index follows DSH plugin-market format 1 and installs the npm version.

## 4. Git mirrors

GitLab, Gitee, or an internal Git server can mirror the repository. Install with a `git+https://...` spec, or add a git-backed index to Discover. A git market version must pin a 40-character commit SHA.

## 5. Hugging Face

Hugging Face is not a DSH plugin registry. A Space or repo can host documentation, screenshots, a demo, or a downloadable tarball, but DSH will not discover/install it as a plugin from Hugging Face. Use npm or a custom index for installation, and Hugging Face only for promotion/demo material.

## 6. npm mirrors/CDNs

npmmirror, jsDelivr, and unpkg mirror or serve npm packages; they are not separate publishing destinations. Publishing to npm is enough. GitHub Packages is an npm-compatible registry but requires users to configure a scoped registry and auth; it is not the default DSH path.
