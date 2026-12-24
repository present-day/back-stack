# @present-day/back-stack

Back closes the top overlay instead of leaving the page. While a sheet, drawer, dialog or lightbox is open, Back, Android's back button and Safari's edge swipe close it.

**[Try the live demo](https://present-day.github.io/back-stack/)**, best on a phone.

```sh
bun add @present-day/back-stack
```

## Usage

```tsx
import { useBackClose } from '@present-day/back-stack'

function Sheet({ open, onOpenChange }) {
  useBackClose({ open, onClose: () => onOpenChange(false) })
  // …
}
```

Opening the overlay adds one history entry, a copy of the current URL. Back removes it and calls `onClose`. Closing the overlay any other way removes the entry itself, so the next Back is not swallowed. The router never sees these steps, so a tap that closes an overlay and navigates is not undone.

| Option                   | Type                        |                                                                                                                                     |
| ------------------------ | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `open`                   | `boolean`                   | Whether the overlay is open                                                                                                         |
| `onClose`                | `() => void`                | Called when Back closes the overlay                                                                                                 |
| `enabled`                | `boolean`                   | `false` leaves history alone, for overlays whose open state is already in the URL. Default `true`                                   |
| `isDirty`                | `() => boolean`             | When true, Back keeps the overlay open and calls `onDirtyBack` instead                                                              |
| `onDirtyBack`            | `() => void`                | Show your discard prompt here                                                                                                       |
| `suppressHistoryBackRef` | `MutableRefObject<boolean>` | Set to `true` before closing an overlay because the app is navigating, so its entry is not removed and the navigation is not undone |
| `ignoreNextPopstateRef`  | `MutableRefObject<boolean>` | Set to `true` before a nested overlay drops its own entry, so this overlay stays open                                               |

With unsaved changes, browsers that let a page cancel the user's Back (Chromium's Navigation API, once the user has interacted) cancel it before anything moves, so a back swipe doesn't slide the overlay away just for the prompt to bring it back. Elsewhere, Back steps off the entry, which is put back before `onDirtyBack` runs.

Overlays stack. Each entry records how many overlay entries sit below it (`backStackDepth(history.state)`), and Back closes the top overlay only.

An overlay that closes by its own button steps back off its entry, and that step is kept from the page's other `popstate` listeners, so a router doesn't act on it. Code that keeps its own history entries next to the overlays' can still hear them. The one step it doesn't hear is onto an entry no overlay owns any more, which the package steps past:

```ts
import { onHistoryStep } from '@present-day/back-stack'

const stopHearing = onHistoryStep((event) => {
  // each popstate, the overlays' own steps included
})
```

Entries an overlay leaves behind, such as when a link inside a drawer navigates without closing it, are skipped on the way back and forward. After a reload with an overlay open, the first Back leaves the page rather than landing on the page's own entry.

Load one copy of the package per app. Its history listener is kept on `window` under a shared key, and a second copy would replace it. Import it in code that runs when the app starts: Chromium calls `popstate` listeners in the order they were added, so a router that was listening before this package loaded still sees the steps it would otherwise hide.

## Development

```bash
bun run test
bun run build
bun run test:size   # gzipped size against its budget
bun run test:e2e    # Chromium, Firefox and WebKit, against the build
bun run demo        # the live demo page, from demo/
```

The browser tests need Playwright's browsers (`bunx playwright install`), or run in the `mcr.microsoft.com/playwright` image that CI uses.

## Publishing (maintainers)

Commits on `main` that start with `fix:` or `feat:` keep a release pull request open, with the next version and `CHANGELOG.md`. Merging it tags the release and publishes it from the same `publish-npm.yml` run, through npm trusted publishing (OIDC, no token). The release pull request is opened by GitHub Actions, so CI does not run on it; `main` has already passed. A `vX.Y.Z` tag pushed by hand still publishes.

## Made by Present Day

[Present Day](https://present.day) is a small New York studio that designs and builds apps that ship. See what else we've made, or hire us to build yours, at [present.day](https://present.day).

## License

[MIT](./LICENSE) © [Present Day](https://present.day)
