# Admin UI building blocks (U3, #38)

Look and behaviour follow the pilot `design/admin-pilot/`. Everything lives inside the admin
shell (`views/admin/AdminLayout.vue`), which provides the design tokens (`admin-tokens.css`),
the shared classes (`admin-base.css`), the save-status pill and the undo toast. Texts are in the
shell namespaces `adminShell.*` / `adminUi.*` (`views/admin/locales`), registered by the layout.
Pages bring their own namespace (`adminStack.*`, ...) via their folder's `registerLocales.ts`.

## Tokens and shared classes

Palette inputs on `.admin-root`: `--accent --work --school --life --bg --surface --ink --muted`.
Derived: `--accent-soft --accent-text --line --shadow --err --warn --warn-soft` and lane colours
`--c-work --c-school --c-life --c-mile --c-proj`. Set a palette at runtime with
`useAdminPalette().setPalette({...})` (the shell applies it; dark derives bg/surface/ink itself).
Theme: `useAdminTheme()` (`theme`, `isDark`, `toggle()`, `setTheme()`), attribute `data-admin-theme`.

Classes from `admin-base.css` (scoped to `.admin-root`): `.btn` (`.pri .ghost .danger .del`),
`.chips`, `.search`, `.field` (label, input, `.hint`, `.error`, `.req`, `.invalid`), `.row2 .row3`,
`.grid .two`, `.stat`, `.list` with `.row` (grid `handle | .main | .acts`, lane colour via
`style="--lane: var(--c-work)"`), `.handle`, `.badge` (`.warn .muted`), `.empty`, `.radio-hint`,
`.sr-only`. Touch targets are at least 44 px.

## Components (`@/components/admin/ui/`)

| Component        | Props                                                                      | Emits / slots                       |
| ---------------- | -------------------------------------------------------------------------- | ----------------------------------- |
| `AdminPage`      | `title`, `kicker?`                                                         | slots `default`, `actions`          |
| `AdminCard`      | `title?`                                                                   | slot `default`                      |
| `SegControl`     | `modelValue`, `options: {value,label,disabled?}[]`, `ariaLabel?`, `mini?`  | `update:modelValue`                 |
| `SwitchToggle`   | `modelValue: boolean`, `label?`, `disabled?`                               | `update:modelValue`                 |
| `ChipToggle`     | `modelValue: boolean`, `label?`, `color?`, `disabled?`                     | `update:modelValue`, slot `default` |
| `LaneDot`        | `lane: "work"\|"school"\|"life"\|"mile"\|"proj"`                           | exports `kindToLane(kind)`          |
| `NoticeItem`     | `title`, `text?`, `to?` (route), `actionLabel?`, `ok?`                     | -                                   |
| `LevelBars`      | `modelValue` (1-5), `label?`, `disabled?`                                  | `update:modelValue`                 |
| `BiTextField`    | `label`, `de`, `en`, `multiline?`, `rows?`, `limit?`, `required?`, `hint?` | `update:de`, `update:en`            |
| `SaveStatusPill` | `status`, `time?`, `conflict?`                                             | `reload`                            |
| `UndoToast`      | - (reads `useUndoToast`, already mounted in the shell)                     | -                                   |

- `SegControl` is a group of `aria-pressed` buttons, equal columns on mobile.
- `LevelBars`: five signal bars, click sets the level; hover or focus shows the level name and a
  preview. Roving tabindex, arrow keys change the level. Level names: `adminUi.levels.1..5`.
- `BiTextField`: DE and EN side by side on desktop, language switch on mobile; an empty language
  gets the "EN fehlt" marker; `limit` sets `maxlength` and shows a counter.
- Shell and pill are already in the layout; pages do not mount `SaveStatusPill`/`UndoToast`.

```vue
<AdminPage :title="t('adminStack.title')" :kicker="t('adminStack.kicker')">
  <template #actions><button class="btn pri" @click="add">{{ t("adminStack.add") }}</button></template>
  <AdminCard>
    <BiTextField v-model:de="form.title_de" v-model:en="form.title" :label="t('x.title')" :limit="120" />
    <LevelBars v-model="tech.level" :label="`Stufe ${tech.name}`" />
    <SwitchToggle v-model="tech.show_in_radio" :label="t('adminStack.inRadio')" />
  </AdminCard>
</AdminPage>
```

## Sorting: `components/admin/SortableList.vue`

`<SortableList :items="rows" class="list" @reorder="onReorder">`; `items` need an `id`. Class and
attributes go to the draggable container. Slot `item` gets `item`, `index`, `move(delta)` and
`onHandleKeydown`. Mark the handle with class `drag-handle` and bind the keydown for Alt + arrow
up/down (focus stays on the handle, a live region announces the position). `reorder` emits
the id order after every drag or keyboard move. Props: `handle?` (selector), `disabled?`.

```vue
<SortableList :items="techs" class="list" @reorder="saveOrder">
  <template #item="{ item, onHandleKeydown }">
    <div class="row">
      <button class="handle drag-handle" :aria-label="t('adminUi.dragHandle')" @keydown="onHandleKeydown">...</button>
      <div class="main"><b>{{ item.name }}</b></div>
    </div>
  </template>
</SortableList>
```

## Composables (`@/composables/`)

### `useAutosave<T>(save, { delay = 700, onReload })`

Returns `{ status, savedAt, error, conflict, schedule(value), flush(), cancel(), reset() }`.
`schedule(value)` saves the latest value after 700 ms of quiet (`save` must reject with the axios
error). Status `idle | saving | saved | error`; HTTP 409 and 412 set `conflict` and block further
saves until the user reloads (the pill's "Neu laden" calls `onReload`, then state resets). Pending
changes are flushed on route leave and on unmount. All autosaves of a page feed the shell's pill
(`useSaveStatus`, aggregated). Use one instance per record/form; send `updated_at` for the lock.

```ts
const autosave = useAutosave<TechWrite>((v) => api.patch(`/technologies/${id}/`, v), {
  onReload: load,
});
watch(form, (v) => autosave.schedule({ ...v, updated_at }), { deep: true });
```

`isConflictError(err)` is exported for pages that need the same classification.

### `useUndoToast()`

`show(label, undoFn)` shows the toast with "Rueckgaengig" for 6 s; `undoFn` restores the record
via the API (re-create or un-delete). `notify(label)` shows a message without undo for 3 s.
Also `undo()`, `dismiss()` and refs `label`, `visible`, `canUndo`. A new toast replaces the old
one. Deleting needs no confirmation dialog:

```ts
await api.delete(`/technologies/${t.id}/`);
undoToast.show(t("adminStack.deleted", { name: t.name }), () => api.post("/technologies/", t));
```

### Others

`useAdminTheme()`, `useAdminPalette()` (+ `applyAdminPalette`), `useSaveStatus()`.
