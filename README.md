# @present-day/sheet-stack

Sheets and drawers that close on Back. While a sheet is open, Back, Android's back button and Safari's edge swipe close it instead of leaving the page.

```sh
bun add @present-day/sheet-stack
```

## `@present-day/sheet-stack/history`

```tsx
import { useBackClose } from '@present-day/sheet-stack/history'

function Sheet({ open, onOpenChange }) {
  useBackClose({ open, onClose: () => onOpenChange(false) })
  // …
}
```

Opening the sheet adds one history entry, a copy of the current URL. Back removes it and calls `onClose`. Closing the sheet any other way removes the entry itself, so the next Back is not swallowed. The router never sees these steps, so a tap that closes a sheet and navigates is not undone.

| Option | Type | |
|---|---|---|
| `open` | `boolean` | Whether the sheet is open |
| `onClose` | `() => void` | Called when Back closes the sheet |
| `enabled` | `boolean` | `false` leaves history alone, for sheets whose open state is already in the URL. Default `true` |
| `isDirty` | `() => boolean` | When true, Back keeps the sheet open and calls `onDirtyBack` instead |
| `onDirtyBack` | `() => void` | Show your discard prompt here |
| `suppressHistoryBackRef` | `MutableRefObject<boolean>` | Set to `true` before closing a sheet because the app is navigating, so its entry is not removed and the navigation is not undone |
| `ignoreNextPopstateRef` | `MutableRefObject<boolean>` | Set to `true` before a nested overlay drops its own entry, so this sheet stays open |

Sheets stack. Each entry records how many sheet entries sit below it (`sheetDepth(history.state)`), and Back closes the top sheet only.

Entries a sheet leaves behind, such as when a link inside a drawer navigates without closing it, are skipped on the way back and forward. After a reload with a sheet open, the first Back leaves the page rather than landing on the page's own entry.

Load one copy of the package per app. Its history listener is kept on `window` under a shared key, and a second copy would replace it.

## License

MIT
