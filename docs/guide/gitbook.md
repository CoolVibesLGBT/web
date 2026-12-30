# Documentation publishing

The Vercel deployment of [CoolVibes Documentation](https://coolvibes.gay/docs) and the GitBook edition share this repository. Edit the source Markdown once and push to `main` to update both sites.

## Vercel

The [Vite plugin](../../scripts/documentation/index.tsx) builds the pages listed in [SUMMARY.md](../../SUMMARY.md), copies their public images and publishes the [page sitemap](https://coolvibes.gay/docs/sitemap.xml). The overview is at [`/docs`](https://coolvibes.gay/docs). Language variants use the matching language tag, such as [`/docs/tr`](https://coolvibes.gay/docs/tr). Guides use `/docs/guides/` and the source filename without the extension.

Each page has a Markdown version. [The index](https://coolvibes.gay/docs/llms.txt) links to the individual files. [The full reference](https://coolvibes.gay/docs/llms-full.txt) combines them in navigation order. Search runs locally in the reader’s browser using a public index.

## GitBook

[Download CoolVibes for VS Code](https://marketplace.visualstudio.com/items?itemName=CoolVibes.coolvibes-vscode-extension)

[CoolVibes Documentation](https://ersan-yakit.gitbook.io/coolvibes) is public. Git Sync reads the `main` branch of [CoolVibesLGBT/web](https://github.com/CoolVibesLGBT/web). One space contains the English overview, seven guides and 22 translated introductions.

## Public resources

- [Documentation sitemap](https://ersan-yakit.gitbook.io/coolvibes/sitemap.xml) lists the published pages.
- [GitBook index](https://ersan-yakit.gitbook.io/coolvibes/llms.txt) links to the Markdown pages. [Full documentation](https://ersan-yakit.gitbook.io/coolvibes/llms-full.txt) combines them for readers that prefer one file.
- [Documentation MCP](https://ersan-yakit.gitbook.io/coolvibes/~gitbook/mcp) provides access to published documentation. It is separate from the Core service.
- [Product reference](https://coolvibes.gay/llms.txt) explains feature availability, access rules and public group previews. [Product JSON](https://coolvibes.gay/product.json) includes regional links and machine-readable metadata.

## Configuration

The root `gitbook-docs.yaml` defines the site structure for **site-wide Git Sync**:

```yaml
$schema: https://api.gitbook.com/gitbook-docs.yaml

site:
  title: CoolVibes
  structure:
    - type: space
      key: coolvibes-documentation
      title: CoolVibes Documentation
      path: docs
      default: true
      content:
        directory: ./
        language: en
```

This maps **CoolVibes Documentation → `./`**. The space's primary language is English; all 23 localized overviews remain pages within it. Keep the space key stable across updates. The site structure follows [GitBook's official configuration schema](https://api.gitbook.com/gitbook-docs.yaml).

The separate root `.gitbook.yaml` declares the content entry points for that space:

```yaml
root: ./
structure:
  readme: README.md
  summary: SUMMARY.md
```

`SUMMARY.md` explicitly selects the pages to import, avoiding an automatically generated navigation tree containing internal audit JSON or unrelated source files. Images and links use repository-relative paths. Language hero images are JPEG exports for dependable documentation rendering; the app continues using AVIF.

This follows [GitBook's official Git Sync content configuration](https://gitbook.com/docs/docs-as-code/git-sync/content-configuration).

## Verify publication

1. Run `node scripts/check-documentation.mjs` before pushing documentation changes.
2. After the GitBook sync check on `main` completes, open the changed page in a browser without signing in.
3. Check the published navigation, language links and image paths. Compare the [page sitemap](https://ersan-yakit.gitbook.io/coolvibes/sitemap-pages.xml) with `SUMMARY.md`.
4. If the GitBook URL changes, update the mirror links in the project guides and `public/product.json`. The Vercel pages remain available under `/docs`.

## Updating content

Edit the source Markdown in Git, keep `SUMMARY.md` links current, and run `node scripts/check-documentation.mjs`. Edit `gitbook-docs.yaml` when changing site/space mapping; edit `.gitbook.yaml` when changing this space's entry files. Update screenshots using the reproducible fixture script. Use `docs/guide/localization.md` to keep locale IDs, hero mapping and translation resources aligned. Avoid absolute developer-machine paths and GitHub-only embedded scripts in documentation.
