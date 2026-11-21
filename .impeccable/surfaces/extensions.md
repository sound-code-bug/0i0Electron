# Extension Center

Surface mode: Operate.

Primary target: `src/pages/extensions/index.tsx`
Related targets: `src/pages/extensions/installed.tsx`, `src/pages/extensions/create.tsx`

## Visitor

An existing 0i0 Studio user is scanning their workspace capabilities, checking what is already active, and deciding whether to install, remove, enable, or create an extension. The task is frequent, status-sensitive, and should remain understandable when the remote API is slow.

## Success

The user sees the catalog immediately, can narrow it by type and search, understands installation and enablement state from each card, and receives visible feedback for loading, errors, empty results, and in-flight actions.

## Constraints

Preserve the existing card-based browsing model, light/dark theme tokens, API behavior, extension labels, local skill synchronization, and responsive desktop/mobile navigation.

## Direction contract

THESIS: Treat extensions as modular capabilities on a working bench, not marketplace posters; replace the loose header-plus-pills arrangement with a directory whose controls and status stay attached to the task.

OWN-WORLD: Tinted graphite surfaces, one green capability accent, thin full borders, 14px card radii, compact Chinese workhorse typography, small line icons, and state colors used only for state.

STORY: The user immediately reads how many capabilities exist and how many are active, narrows the catalog, understands each card's type, category, version, installation state, and action, then installs or manages it without losing context.

FIRST VIEWPORT: A restrained title and direct description sit beside the two primary actions. A single full-width search/filter strip follows, then a three-column card grid starts above the fold on desktop and collapses to one column on narrow screens.

FORM: Local extension inside the established 0i0 Studio workbench; cards remain the requested primary browsing form.

seed: none (pinned) "依旧使用 卡片式布局"

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
